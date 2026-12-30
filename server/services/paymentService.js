const crypto = require('crypto');
const mongoose = require('mongoose');
const Payment = require('../models/Payment');
const CheckoutClaim = require('../models/CheckoutClaim');
const Plan = require('../models/Plan');
const User = require('../models/User');
const {
    validatePaymentConfig,
    getCashfreeConfig,
    CashfreeUncertainOrderError
} = require('../config/cashfreeConfig');
const {
    normalizePlanSlug,
    getPlanPriceRupees
} = require('../config/planConfig');
const cashfreeService = require('./cashfreeService');
const subscriptionService = require('./subscriptionService');

const ORDER_TTL_MS = 20 * 60 * 1000;
const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/;

function normalizeIndianPhone(phone) {
    const digits = String(phone || '').replace(/\D/g, '');
    const last10 = digits.length > 10 && (digits.startsWith('91') || digits.startsWith('0'))
        ? digits.slice(-10)
        : digits;
    return INDIAN_MOBILE_REGEX.test(last10) ? last10 : '';
}

function buildPurchaseFingerprint({ userId, planTier, billingCycle, appEnvironment }) {
    return `${appEnvironment}:${userId}:${planTier}:${billingCycle}`;
}

function generateMerchantOrderId() {
    return `GUBBI_${Date.now()}_${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

async function releaseCheckoutClaim(claimId) {
    if (!claimId) return;
    await CheckoutClaim.updateOne(
        { _id: claimId, isActive: true },
        { $set: { isActive: false } }
    );
}

async function resolveSelectedPlan({ planId, planSlug }) {
    await subscriptionService.ensureCanonicalPlans();

    let planDoc = null;
    if (planId && mongoose.Types.ObjectId.isValid(planId)) {
        planDoc = await Plan.findById(planId);
    }
    if (!planDoc && planSlug) {
        planDoc = await Plan.findOne({ slug: String(planSlug).toLowerCase() });
    }
    if (!planDoc && !planId && !planSlug) {
        planDoc = await Plan.findOne({ slug: 'pro' });
    }
    return planDoc;
}

async function initiateSubscriptionOrder(
    { user, planId, planSlug, billingCycle = 'monthly', phone = '', checkoutRequestId = '' },
    cashfreeClientOverride = null
) {
    const cfg = validatePaymentConfig({ requireCredentials: !cashfreeClientOverride });

    if (!cfg.paymentsEnabled) {
        const err = new Error('Payments are temporarily paused for maintenance. Please try again shortly.');
        err.statusCode = 503;
        err.code = 'PAYMENTS_MAINTENANCE';
        throw err;
    }

    if (!user || !user._id) {
        const err = new Error('Authenticated user is required');
        err.statusCode = 401;
        throw err;
    }

    const normalizedCycle = String(billingCycle || 'monthly').toLowerCase();
    if (!['monthly', 'yearly'].includes(normalizedCycle)) {
        const err = new Error('Invalid billingCycle. Must be "monthly" or "yearly".');
        err.statusCode = 400;
        err.code = 'INVALID_BILLING_CYCLE';
        throw err;
    }

    const planDoc = await resolveSelectedPlan({ planId, planSlug });
    if (!planDoc || !planDoc.isActive) {
        const err = new Error('Selected subscription plan was not found or is inactive.');
        err.statusCode = 404;
        err.code = 'INVALID_PLAN';
        throw err;
    }

    const planTier = normalizePlanSlug(planDoc);
    if (planTier === 'free') {
        const err = new Error('The Free plan does not require a payment checkout.');
        err.statusCode = 400;
        err.code = 'FREE_PLAN_NO_PAYMENT';
        throw err;
    }
    if (planTier === 'enterprise') {
        const err = new Error('Enterprise plans use custom institutional billing. Please contact info@fouriseindia.com.');
        err.statusCode = 400;
        err.code = 'ENTERPRISE_CONTACT_SALES';
        throw err;
    }

    const priceRupees = getPlanPriceRupees(planDoc, normalizedCycle);
    if (priceRupees === null || !Number.isFinite(priceRupees) || priceRupees <= 0) {
        const err = new Error(`Pricing for ${planDoc.name} (${normalizedCycle}) is not configured for online checkout.`);
        err.statusCode = 400;
        err.code = 'PLAN_PRICE_UNCONFIGURED';
        throw err;
    }

    const amountInPaise = cashfreeService.rupeesToPaise(priceRupees);
    if (amountInPaise < cashfreeService.CASHFREE_MIN_ORDER_PAISE) {
        const err = new Error('Payable amount must be at least INR 1.00.');
        err.statusCode = 400;
        err.code = 'AMOUNT_BELOW_MINIMUM';
        throw err;
    }

    const validPhone = normalizeIndianPhone(phone || user.phone);
    if (!validPhone) {
        const err = new Error('Please provide a valid 10-digit Indian mobile number to proceed with Cashfree checkout.');
        err.statusCode = 422;
        err.code = 'PROFILE_INCOMPLETE_PHONE';
        throw err;
    }

    if (validPhone !== user.phone) {
        await User.updateOne({ _id: user._id }, { $set: { phone: validPhone } });
    }

    const cleanRequestId = String(checkoutRequestId || '').trim().slice(0, 128);
    const purchaseFingerprint = buildPurchaseFingerprint({
        userId: user._id.toString(),
        planTier,
        billingCycle: normalizedCycle,
        appEnvironment: cfg.appEnv
    });

    // 1. Deduplicate identical checkoutRequestId retries
    if (cleanRequestId) {
        const existingByReq = await Payment.findOne({
            userId: user._id,
            checkoutRequestId: cleanRequestId
        });
        if (existingByReq) {
            if (existingByReq.purchaseFingerprint !== purchaseFingerprint) {
                const err = new Error('Checkout request ID conflicts with a different plan or billing cycle.');
                err.statusCode = 409;
                err.code = 'CHECKOUT_REQUEST_MISMATCH';
                throw err;
            }
            if (existingByReq.status === 'PENDING' && existingByReq.paymentSessionId) {
                return {
                    orderId: existingByReq.orderId,
                    paymentSessionId: existingByReq.paymentSessionId,
                    amount: existingByReq.amount,
                    currency: existingByReq.currency,
                    mode: cfg.mode,
                    reused: true
                };
            }
        }
    }

    // 2. Clean up expired checkout claims & check active PENDING order
    const now = new Date();
    await CheckoutClaim.updateMany(
        { userId: user._id, appEnvironment: cfg.appEnv, isActive: true, expiresAt: { $lte: now } },
        { $set: { isActive: false } }
    );

    const existingPending = await Payment.findOne({
        userId: user._id,
        appEnvironment: cfg.appEnv,
        status: 'PENDING',
        isActivePayable: true
    }).sort({ createdAt: -1 });

    if (existingPending) {
        const isExpired = existingPending.orderExpiresAt && existingPending.orderExpiresAt.getTime() <= now.getTime();
        if (!isExpired && existingPending.purchaseFingerprint === purchaseFingerprint && existingPending.paymentSessionId) {
            return {
                orderId: existingPending.orderId,
                paymentSessionId: existingPending.paymentSessionId,
                amount: existingPending.amount,
                currency: existingPending.currency,
                mode: cfg.mode,
                reused: true
            };
        }

        if (!isExpired) {
            const err = new Error('You already have a pending checkout in progress. Verify or complete it before starting a new one.');
            err.statusCode = 409;
            err.code = 'OVERLAPPING_PENDING_PAYMENT';
            err.existingOrderId = existingPending.orderId;
            throw err;
        }
    }

    // 3. Acquire atomic CheckoutClaim to prevent concurrent multi-tab duplicate orders
    const orderExpiresAt = new Date(now.getTime() + ORDER_TTL_MS);
    let claimDoc = null;
    try {
        claimDoc = await CheckoutClaim.create({
            userId: user._id,
            appEnvironment: cfg.appEnv,
            planTier,
            billingCycle: normalizedCycle,
            isActive: true,
            expiresAt: orderExpiresAt
        });
    } catch (claimErr) {
        if (claimErr?.code === 11000) {
            const err = new Error('Another checkout session is already being initialized. Please wait a moment.');
            err.statusCode = 409;
            err.code = 'OVERLAPPING_PENDING_PAYMENT';
            throw err;
        }
        throw claimErr;
    }

    const orderId = generateMerchantOrderId();
    const idempotencyKey = crypto.randomUUID();
    const returnUrl = `${cfg.frontendUrl}/payment/status?order_id={order_id}`;
    const notifyUrl = `${cfg.backendUrl}/api/payments/webhook`;

    let paymentDoc = null;
    try {
        paymentDoc = await Payment.create({
            userId: user._id,
            planId: planDoc._id,
            planTier,
            planName: planDoc.name,
            billingCycle: normalizedCycle,
            amount: cashfreeService.paiseToRupees(amountInPaise),
            amountInPaise,
            currency: 'INR',
            paymentGateway: 'CASHFREE',
            gatewayEnvironment: cfg.gatewayEnvironment,
            appEnvironment: cfg.appEnv,
            orderId,
            cashfreeOrderId: orderId,
            status: 'PENDING',
            fulfillmentStatus: 'PENDING',
            orderExpiresAt,
            idempotencyKey,
            checkoutRequestId: cleanRequestId,
            purchaseFingerprint,
            isActivePayable: true,
            customerName: user.name || 'Gubbi Host',
            customerEmail: user.email,
            customerPhone: validPhone
        });

        await CheckoutClaim.updateOne({ _id: claimDoc._id }, { $set: { orderId } });

        const cfOrder = await cashfreeService.createOrder(
            {
                orderId,
                amountInPaise,
                currency: 'INR',
                customer: {
                    id: user._id.toString(),
                    name: user.name,
                    email: user.email,
                    phone: validPhone
                },
                returnUrl,
                notifyUrl,
                orderNote: `Gubbi ${planDoc.name} (${normalizedCycle})`,
                orderTags: {
                    appEnv: cfg.appEnv,
                    planTier,
                    billingCycle: normalizedCycle
                },
                orderExpiryTime: orderExpiresAt,
                idempotencyKey
            },
            cashfreeClientOverride
        );

        await Payment.updateOne(
            { _id: paymentDoc._id },
            {
                $set: {
                    cfOrderId: cfOrder.cfOrderId,
                    paymentSessionId: cfOrder.paymentSessionId,
                    gatewayOrderStatus: cfOrder.orderStatus,
                    orderExpiresAt: cfOrder.orderExpiryTime || orderExpiresAt
                }
            }
        );

        return {
            orderId,
            paymentSessionId: cfOrder.paymentSessionId,
            amount: paymentDoc.amount,
            currency: 'INR',
            mode: cfg.mode,
            reused: false
        };
    } catch (err) {
        if (err instanceof CashfreeUncertainOrderError && paymentDoc) {
            // Attempt immediate authoritative lookup recovery before failing
            try {
                const recovered = await verifyAndSyncPaymentOrder(
                    { orderId, requesterUser: user, isSystemCall: true },
                    cashfreeClientOverride
                );
                if (recovered.payment?.paymentSessionId && recovered.payment.status === 'PENDING') {
                    return {
                        orderId: recovered.payment.orderId,
                        paymentSessionId: recovered.payment.paymentSessionId,
                        amount: recovered.payment.amount,
                        currency: 'INR',
                        mode: cfg.mode,
                        reused: true
                    };
                }
            } catch {
                // Fall through and leave PENDING for reconciliation
            }

            await Payment.updateOne(
                { _id: paymentDoc._id },
                { $set: { reconcileStatus: 'PENDING', nextReconcileAt: new Date(Date.now() + 30 * 1000) } }
            );
            const uncertainErr = new Error('Gateway response delayed while creating order. Please check status in a moment.');
            uncertainErr.statusCode = 503;
            uncertainErr.code = 'GATEWAY_CREATION_UNCERTAIN';
            uncertainErr.orderId = orderId;
            throw uncertainErr;
        }

        // Pre-create or validation error -> mark FAILED and release claim
        if (paymentDoc) {
            await Payment.updateOne(
                { _id: paymentDoc._id, status: 'PENDING' },
                {
                    $set: {
                        status: 'FAILED',
                        isActivePayable: false,
                        failureReason: err.message || 'Order creation failed'
                    }
                }
            );
        }
        await releaseCheckoutClaim(claimDoc?._id);
        throw err;
    }
}

function mapGatewayAttempts(attempts = []) {
    return attempts.map((a) => ({
        cfPaymentId: String(a.cf_payment_id || ''),
        paymentStatus: String(a.payment_status || '').toUpperCase(),
        paymentMethod: cashfreeService.extractPaymentMethodFromAttempt(a),
        paymentGroup: String(a.payment_group || ''),
        paymentAmount: Number(a.payment_amount || 0),
        bankReference: String(a.bank_reference || ''),
        paymentMessage: String(a.payment_message || ''),
        paymentTime: a.payment_completion_time || a.payment_time ? new Date(a.payment_completion_time || a.payment_time) : null
    }));
}

async function verifyAndSyncPaymentOrder(
    { orderId, requesterUser = null, isSystemCall = false, webhookVerified = false, dedupKey = null },
    cashfreeClientOverride = null
) {
    const payment = await Payment.findOne({ orderId: String(orderId).trim() });
    if (!payment) {
        const err = new Error('Payment order not found.');
        err.statusCode = 404;
        err.code = 'ORDER_NOT_FOUND';
        throw err;
    }

    if (!isSystemCall && requesterUser) {
        const isOwner = payment.userId.toString() === requesterUser._id.toString();
        const isAdmin = requesterUser.role === 'superadmin';
        if (!isOwner && !isAdmin) {
            const err = new Error('You are not authorized to access this payment order.');
            err.statusCode = 403;
            err.code = 'FORBIDDEN_PAYMENT_ACCESS';
            throw err;
        }
    }

    const cfg = getCashfreeConfig();
    if (
        payment.paymentGateway === 'CASHFREE' &&
        payment.gatewayEnvironment !== cfg.gatewayEnvironment
    ) {
        const err = new Error(
            `Cross-environment payment access rejected (order: ${payment.gatewayEnvironment}, server: ${cfg.gatewayEnvironment}).`
        );
        err.statusCode = 409;
        err.code = 'GATEWAY_ENVIRONMENT_MISMATCH';
        throw err;
    }

    // If already COMPLETED + fulfilled, return cleanly (unless recording webhook metadata)
    if (payment.status === 'COMPLETED' && payment.fulfillmentStatus === 'COMPLETED') {
        if (dedupKey) {
            await Payment.updateOne(
                { _id: payment._id },
                { $addToSet: { processedWebhookKeys: dedupKey }, ...(webhookVerified ? { $set: { webhookVerified: true } } : {}) }
            );
        }
        return { payment, verified: true, deduplicated: Boolean(dedupKey) };
    }

    // If COMPLETED capture but fulfillment incomplete, retry fulfillment without re-querying Cashfree
    if (payment.status === 'COMPLETED' && payment.fulfillmentStatus !== 'COMPLETED') {
        const fulfillRes = await subscriptionService.fulfillVerifiedPayment(payment._id);
        return { payment: fulfillRes.payment || payment, verified: true };
    }

    if (payment.paymentGateway !== 'CASHFREE') {
        return { payment, verified: true };
    }

    // Query Cashfree authoritatively
    const verification = await cashfreeService.verifyOrderAndPayments(
        {
            orderId: payment.orderId,
            expectedAmountInPaise: payment.amountInPaise,
            expectedCurrency: payment.currency || 'INR'
        },
        cashfreeClientOverride
    );

    const mappedAttempts = mapGatewayAttempts(verification.attempts);
    const updateBase = {
        cfOrderId: verification.cfOrderId || payment.cfOrderId,
        gatewayOrderStatus: verification.orderStatus,
        lastVerifiedAt: new Date(),
        ...(mappedAttempts.length > 0 ? { paymentAttempts: mappedAttempts } : {})
    };

    if (verification.amountOrCurrencyMismatch) {
        const updated = await Payment.findOneAndUpdate(
            { _id: payment._id, status: { $ne: 'COMPLETED' } },
            {
                $set: {
                    ...updateBase,
                    status: 'FAILED',
                    isActivePayable: false,
                    reconcileStatus: 'MANUAL_REVIEW',
                    failureReason: 'Order amount or currency mismatch during Cashfree verification.'
                }
            },
            { new: true }
        );
        await CheckoutClaim.updateMany({ orderId: payment.orderId, isActive: true }, { $set: { isActive: false } });
        return { payment: updated || payment, verified: false, reason: 'AMOUNT_OR_CURRENCY_MISMATCH' };
    }

    if (verification.isPaid) {
        const setFields = {
            ...updateBase,
            status: 'COMPLETED',
            cfPaymentId: verification.cfPaymentId,
            paymentMethod: verification.paymentMethod || payment.paymentMethod,
            gatewayPaymentStatus: 'SUCCESS',
            paidAt: verification.paymentTime ? new Date(verification.paymentTime) : new Date(),
            isActivePayable: false,
            reconcileStatus: 'RESOLVED',
            failureReason: ''
        };
        if (webhookVerified) {
            setFields.webhookVerified = true;
        }

        const updateOp = {
            $set: setFields,
            ...(dedupKey ? { $addToSet: { processedWebhookKeys: dedupKey } } : {})
        };

        const capturedPayment = await Payment.findOneAndUpdate(
            { _id: payment._id, status: { $ne: 'COMPLETED' } },
            updateOp,
            { new: true }
        );

        await CheckoutClaim.updateMany({ orderId: payment.orderId, isActive: true }, { $set: { isActive: false } });

        const targetPayment = capturedPayment || await Payment.findById(payment._id);
        const fulfillRes = await subscriptionService.fulfillVerifiedPayment(targetPayment._id);
        return { payment: fulfillRes.payment || targetPayment, verified: true };
    }

    // Order is still ACTIVE on Cashfree -> keep PENDING so user can retry another instrument
    if (verification.orderStatus === 'ACTIVE') {
        const updated = await Payment.findOneAndUpdate(
            { _id: payment._id, status: { $ne: 'COMPLETED' } },
            {
                $set: {
                    ...updateBase,
                    status: 'PENDING',
                    ...(webhookVerified ? { webhookVerified: true } : {})
                },
                ...(dedupKey ? { $addToSet: { processedWebhookKeys: dedupKey } } : {})
            },
            { new: true }
        );
        return { payment: updated || payment, verified: true };
    }

    // Terminal unpaid states (EXPIRED or TERMINATED) — out-of-order guard: never downgrade COMPLETED
    const terminalStatus = verification.orderStatus === 'EXPIRED' ? 'EXPIRED' : 'CANCELLED';
    const updated = await Payment.findOneAndUpdate(
        { _id: payment._id, status: { $ne: 'COMPLETED' } },
        {
            $set: {
                ...updateBase,
                status: terminalStatus,
                isActivePayable: false,
                reconcileStatus: 'RESOLVED',
                failureReason: `Gateway order status: ${verification.orderStatus}`
            },
            ...(dedupKey ? { $addToSet: { processedWebhookKeys: dedupKey } } : {})
        },
        { new: true }
    );
    await CheckoutClaim.updateMany({ orderId: payment.orderId, isActive: true }, { $set: { isActive: false } });
    return { payment: updated || payment, verified: true };
}

async function processCashfreeWebhook({ payload }, cashfreeClientOverride = null) {
    const eventType = String(payload?.type || '').toUpperCase();
    const orderData = payload?.data?.order || {};
    const paymentData = payload?.data?.payment || {};
    const orderId = String(orderData.order_id || '').trim();

    if (!orderId) {
        const err = new Error('Webhook payload missing data.order.order_id.');
        err.statusCode = 400;
        err.code = 'INVALID_WEBHOOK_ORDER';
        throw err;
    }

    const payment = await Payment.findOne({ orderId });
    if (!payment) {
        const err = new Error(`Order ${orderId} not found.`);
        err.statusCode = 404;
        err.code = 'ORDER_NOT_FOUND';
        throw err;
    }

    const cfg = getCashfreeConfig();
    if (payment.gatewayEnvironment !== cfg.gatewayEnvironment) {
        const err = new Error('Webhook cross-environment mismatch.');
        err.statusCode = 409;
        err.code = 'GATEWAY_ENVIRONMENT_MISMATCH';
        throw err;
    }

    const cfPaymentId = String(paymentData.cf_payment_id || 'NONE');
    const paymentStatus = String(paymentData.payment_status || orderData.order_status || 'UNKNOWN').toUpperCase();
    const dedupKey = `${eventType}:${cfPaymentId}:${paymentStatus}`;

    if (
        Array.isArray(payment.processedWebhookKeys) &&
        payment.processedWebhookKeys.includes(dedupKey) &&
        payment.fulfillmentStatus === 'COMPLETED'
    ) {
        return { payment, deduplicated: true };
    }

    const result = await verifyAndSyncPaymentOrder(
        {
            orderId,
            isSystemCall: true,
            webhookVerified: true,
            dedupKey
        },
        cashfreeClientOverride
    );

    return { payment: result.payment, deduplicated: Boolean(result.deduplicated) };
}

module.exports = {
    ORDER_TTL_MS,
    normalizeIndianPhone,
    initiateSubscriptionOrder,
    verifyAndSyncPaymentOrder,
    processCashfreeWebhook
};
