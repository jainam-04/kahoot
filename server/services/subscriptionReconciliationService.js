const crypto = require('crypto');
const Payment = require('../models/Payment');
const CheckoutClaim = require('../models/CheckoutClaim');
const { getCashfreeConfig, isCashfreeConfigured } = require('../config/cashfreeConfig');
const cashfreeService = require('./cashfreeService');
const paymentService = require('./paymentService');
const subscriptionService = require('./subscriptionService');

const RECONCILE_INTERVAL_MS = 2 * 60 * 1000;
const RECONCILE_LEASE_MS = 60 * 1000;
const UNCERTAIN_CREATION_GRACE_MS = 90 * 1000;

let reconcileTimer = null;
let initialTimer = null;

function computeNextReconcileAt(attempts) {
    const exp = Math.min(Number(attempts) || 0, 6);
    const delaySec = Math.min(3600, Math.pow(2, exp) * 30);
    return new Date(Date.now() + delaySec * 1000);
}

async function runReconciliationSweep(cashfreeClientOverride = null) {
    const cfg = getCashfreeConfig();
    if (!cashfreeClientOverride && !isCashfreeConfigured()) {
        return { skipped: true, reason: 'Cashfree credentials not configured' };
    }

    const now = new Date();
    const lockOwner = `reconcile:${process.pid}:${crypto.randomBytes(4).toString('hex')}`;
    const lockUntil = new Date(now.getTime() + RECONCILE_LEASE_MS);

    let pendingVerified = 0;
    let fulfillmentRetried = 0;
    let claimsCleaned = 0;

    // 1. Re-verify unresolved PENDING Cashfree payments due for reconciliation
    const pendingOrders = await Payment.find({
        paymentGateway: 'CASHFREE',
        gatewayEnvironment: cfg.gatewayEnvironment,
        status: 'PENDING',
        $or: [
            { nextReconcileAt: null },
            { nextReconcileAt: { $lte: now } }
        ]
    }).sort({ createdAt: 1 }).limit(20);

    for (const order of pendingOrders) {
        const locked = await Payment.findOneAndUpdate(
            {
                _id: order._id,
                status: 'PENDING',
                $or: [
                    { reconcileLockUntil: null },
                    { reconcileLockUntil: { $lte: now } }
                ]
            },
            {
                $set: {
                    reconcileLockOwner: lockOwner,
                    reconcileLockUntil: lockUntil
                },
                $inc: { reconcileAttempts: 1 }
            },
            { new: true }
        );

        if (!locked) continue;

        try {
            const ageMs = now.getTime() - new Date(locked.createdAt).getTime();

            // If gateway order creation never produced a cfOrderId and grace period passed, mark FAILED
            if (!locked.cfOrderId && !locked.paymentSessionId && ageMs > UNCERTAIN_CREATION_GRACE_MS) {
                await Payment.updateOne(
                    { _id: locked._id, status: 'PENDING' },
                    {
                        $set: {
                            status: 'FAILED',
                            isActivePayable: false,
                            reconcileStatus: 'RESOLVED',
                            failureReason: 'Uncertain order creation expired without gateway session.',
                            reconcileLockOwner: null,
                            reconcileLockUntil: null
                        }
                    }
                );
                await CheckoutClaim.updateMany({ orderId: locked.orderId, isActive: true }, { $set: { isActive: false } });
                pendingVerified++;
                continue;
            }

            const result = await paymentService.verifyAndSyncPaymentOrder(
                { orderId: locked.orderId, isSystemCall: true },
                cashfreeClientOverride
            );

            // Terminate expired ACTIVE gateway orders cleanly
            if (
                result.payment?.status === 'PENDING' &&
                locked.orderExpiresAt &&
                new Date(locked.orderExpiresAt).getTime() <= now.getTime()
            ) {
                try {
                    await cashfreeService.terminateOrder(locked.orderId, cashfreeClientOverride);
                    await paymentService.verifyAndSyncPaymentOrder(
                        { orderId: locked.orderId, isSystemCall: true },
                        cashfreeClientOverride
                    );
                } catch {
                    // Schedule backoff retry
                }
            }

            await Payment.updateOne(
                { _id: locked._id },
                {
                    $set: {
                        nextReconcileAt: computeNextReconcileAt(locked.reconcileAttempts),
                        reconcileLockOwner: null,
                        reconcileLockUntil: null
                    }
                }
            );
            pendingVerified++;
        } catch (err) {
            await Payment.updateOne(
                { _id: locked._id },
                {
                    $set: {
                        nextReconcileAt: computeNextReconcileAt(locked.reconcileAttempts),
                        reconcileLockOwner: null,
                        reconcileLockUntil: null,
                        reconcileStatus: locked.reconcileAttempts >= 8 ? 'MANUAL_REVIEW' : 'PENDING'
                    }
                }
            );
            console.warn(`[Reconcile] Order ${locked.orderId} check failed:`, err.message);
        }
    }

    // 2. Retry incomplete fulfillment on COMPLETED captures
    const incompleteCaptures = await Payment.find({
        status: 'COMPLETED',
        fulfillmentStatus: { $in: ['PENDING', 'FAILED', 'PROCESSING'] },
        $or: [
            { fulfillmentStatus: { $in: ['PENDING', 'FAILED'] } },
            { fulfillmentLockUntil: { $lte: now } }
        ]
    }).limit(20);

    for (const captured of incompleteCaptures) {
        try {
            await subscriptionService.fulfillVerifiedPayment(captured._id);
            fulfillmentRetried++;
        } catch (err) {
            console.error(`[Reconcile] Fulfillment retry failed for ${captured.orderId}:`, err.message);
        }
    }

    // 3. Sweep orphaned CheckoutClaims
    const expiredClaims = await CheckoutClaim.updateMany(
        { isActive: true, expiresAt: { $lte: now } },
        { $set: { isActive: false } }
    );
    claimsCleaned = expiredClaims.modifiedCount || 0;

    return {
        skipped: false,
        pendingVerified,
        fulfillmentRetried,
        claimsCleaned
    };
}

function startPaymentReconciliationScheduler() {
    if (initialTimer || reconcileTimer) return;
    initialTimer = setTimeout(() => {
        runReconciliationSweep().catch((err) => console.error('[Reconcile] Initial sweep error:', err.message));
        reconcileTimer = setInterval(() => {
            runReconciliationSweep().catch((err) => console.error('[Reconcile] Sweep error:', err.message));
        }, RECONCILE_INTERVAL_MS);
        if (typeof reconcileTimer.unref === 'function') {
            reconcileTimer.unref();
        }
    }, 15 * 1000);
    if (typeof initialTimer.unref === 'function') {
        initialTimer.unref();
    }
}

function stopPaymentReconciliationScheduler() {
    if (initialTimer) {
        clearTimeout(initialTimer);
        initialTimer = null;
    }
    if (reconcileTimer) {
        clearInterval(reconcileTimer);
        reconcileTimer = null;
    }
}

module.exports = {
    computeNextReconcileAt,
    runReconciliationSweep,
    startPaymentReconciliationScheduler,
    stopPaymentReconciliationScheduler
};
