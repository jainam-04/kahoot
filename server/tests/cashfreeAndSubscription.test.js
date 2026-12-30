const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Plan = require('../models/Plan');
const Payment = require('../models/Payment');
const Quiz = require('../models/Quiz');
const GameSession = require('../models/GameSession');
const SubscriptionAudit = require('../models/SubscriptionAudit');

const { validatePaymentConfig } = require('../config/cashfreeConfig');
const { verifyCashfreeWebhookSignature } = require('../middleware/cashfreeWebhookMiddleware');
const {
    enforceQuizCreationLimit,
    enforceAiGenerationAccess,
    enforceCustomBrandingOnQuiz,
    enforceAdvancedExportsAccess
} = require('../middleware/planLimits');
const paymentService = require('../services/paymentService');
const subscriptionService = require('../services/subscriptionService');
const { runReconciliationSweep } = require('../services/subscriptionReconciliationService');
const gameController = require('../controllers/gameController');

function createMockRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
}

function createMockCashfreeClient(overrides = {}) {
    return {
        async post(url, body, config) {
            if (overrides.post) return overrides.post(url, body, config);
            return {
                data: {
                    cf_order_id: 'CF_SANDBOX_9001',
                    order_id: body.order_id,
                    order_status: 'ACTIVE',
                    payment_session_id: 'session_sandbox_test_123',
                    order_expiry_time: body.order_expiry_time
                }
            };
        },
        async get(url) {
            if (overrides.get) return overrides.get(url);
            if (url.endsWith('/payments')) {
                return {
                    data: [
                        {
                            cf_payment_id: 'CF_PAY_9001',
                            payment_status: 'SUCCESS',
                            payment_currency: 'INR',
                            payment_amount: 499,
                            payment_group: 'upi',
                            payment_completion_time: new Date().toISOString()
                        }
                    ]
                };
            }
            return {
                data: {
                    cf_order_id: 'CF_SANDBOX_9001',
                    order_id: url.split('/orders/')[1],
                    order_status: 'PAID',
                    order_amount: 499,
                    order_currency: 'INR'
                }
            };
        },
        async patch(url, body) {
            if (overrides.patch) return overrides.patch(url, body);
            return { data: { order_status: 'TERMINATED' } };
        }
    };
}

test('Cashfree Payment & Subscription Lifecycle Integration Suite', async (t) => {
    const dbPath = path.join(__dirname, '..', '.mms-tmp', `cashfree-${process.pid}-${Date.now()}`);
    fs.mkdirSync(dbPath, { recursive: true });
    const mongod = await MongoMemoryServer.create({
        instance: {
            launchTimeout: 60000,
            dbPath
        }
    });
    await mongoose.connect(mongod.getUri());

    // Ensure clean sandbox env for tests
    const prevEnv = { ...process.env };
    process.env.APP_ENV = 'local';
    process.env.NODE_ENV = 'test';
    process.env.CASHFREE_MODE = 'sandbox';
    process.env.CASHFREE_BASE_URL = 'https://sandbox.cashfree.com/pg';
    process.env.CASHFREE_API_VERSION = '2026-01-01';
    process.env.CASHFREE_APP_ID = 'TEST_APP_ID_123';
    process.env.CASHFREE_SECRET_KEY = 'cfsk_ma_test_mock_secret_key_for_unit_tests';
    process.env.FRONTEND_URL = 'http://localhost:5173';
    process.env.BACKEND_URL = 'http://localhost:5000';
    process.env.PAYMENTS_ENABLED = 'true';

    await subscriptionService.ensureCanonicalPlans();
    await Promise.all([Payment.syncIndexes()]);

    t.after(async () => {
        process.env = prevEnv;
        await mongoose.disconnect();
        await mongod.stop();
        fs.rmSync(dbPath, { recursive: true, force: true });
    });

    await t.test('validatePaymentConfig enforces strict sandbox vs production isolation', () => {
        const valid = validatePaymentConfig({ requireCredentials: true });
        assert.equal(valid.mode, 'sandbox');

        process.env.CASHFREE_SECRET_KEY = 'cfsk_ma_prod_leak_key';
        assert.throws(() => validatePaymentConfig({ requireCredentials: true }), /cannot use a production secret key/i);

        process.env.CASHFREE_SECRET_KEY = 'cfsk_ma_test_mock_secret_key_for_unit_tests';
        process.env.CASHFREE_MODE = 'production';
        assert.throws(() => validatePaymentConfig({ requireCredentials: true }), /cannot use CASHFREE_MODE=production/i);
        process.env.CASHFREE_MODE = 'sandbox';
    });

    await t.test('verifyCashfreeWebhookSignature verifies raw Buffer HMAC-SHA256 and rejects invalid/missing headers', () => {
        const rawJson = JSON.stringify({ type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: 'ORD_1' } } });
        const rawBuf = Buffer.from(rawJson, 'utf8');
        const ts = String(Date.now());
        const validSig = crypto
            .createHmac('sha256', process.env.CASHFREE_SECRET_KEY)
            .update(ts, 'utf8')
            .update(rawBuf)
            .digest('base64');

        // Valid
        const reqOk = { headers: { 'x-webhook-signature': validSig, 'x-webhook-timestamp': ts }, body: rawBuf };
        const resOk = createMockRes();
        let nextOk = false;
        verifyCashfreeWebhookSignature(reqOk, resOk, () => { nextOk = true; });
        assert.equal(nextOk, true);
        assert.equal(reqOk.body.data.order.order_id, 'ORD_1');

        // Missing headers -> 401
        const resMissing = createMockRes();
        verifyCashfreeWebhookSignature({ headers: {}, body: rawBuf }, resMissing, () => {});
        assert.equal(resMissing.statusCode, 401);

        // Tampered payload -> 401
        const resTampered = createMockRes();
        verifyCashfreeWebhookSignature(
            { headers: { 'x-webhook-signature': validSig, 'x-webhook-timestamp': ts }, body: Buffer.from('{"tampered":true}') },
            resTampered,
            () => {}
        );
        assert.equal(resTampered.statusCode, 401);

        // Malformed JSON with valid signature -> 400
        const badBuf = Buffer.from('{bad json', 'utf8');
        const badSig = crypto.createHmac('sha256', process.env.CASHFREE_SECRET_KEY).update(ts, 'utf8').update(badBuf).digest('base64');
        const resBadJson = createMockRes();
        verifyCashfreeWebhookSignature(
            { headers: { 'x-webhook-signature': badSig, 'x-webhook-timestamp': ts }, body: badBuf },
            resBadJson,
            () => {}
        );
        assert.equal(resBadJson.statusCode, 400);
    });

    await t.test('Free user checkout -> Cashfree order -> authoritative verification -> immediate Pro activation + idempotent duplicate webhooks', async () => {
        const user = await User.create({
            name: 'Free Host',
            email: 'freehost@test.com',
            password: 'password123',
            phone: '9876543210'
        });
        const proPlan = await Plan.findOne({ slug: 'pro' });
        const mockCf = createMockCashfreeClient({
            get: async (url) => {
                if (url.endsWith('/payments')) {
                    return {
                        data: [{
                            cf_payment_id: 'CF_PAY_SUCCESS_1',
                            payment_status: 'SUCCESS',
                            payment_currency: 'INR',
                            payment_amount: proPlan.monthlyPrice,
                            payment_group: 'upi',
                            payment_completion_time: new Date().toISOString()
                        }]
                    };
                }
                return {
                    data: {
                        cf_order_id: 'CF_ORDER_1',
                        order_id: url.split('/orders/')[1],
                        order_status: 'PAID',
                        order_amount: proPlan.monthlyPrice,
                        order_currency: 'INR'
                    }
                };
            }
        });

        const orderRes = await paymentService.initiateSubscriptionOrder(
            { user, planId: proPlan._id, billingCycle: 'monthly', checkoutRequestId: 'req-uuid-1' },
            mockCf
        );
        assert.ok(orderRes.orderId.startsWith('GUBBI_'));
        assert.equal(orderRes.amount, proPlan.monthlyPrice);
        assert.equal(orderRes.mode, 'sandbox');

        // Retrying same checkoutRequestId reuses same session cleanly
        const retryRes = await paymentService.initiateSubscriptionOrder(
            { user, planId: proPlan._id, billingCycle: 'monthly', checkoutRequestId: 'req-uuid-1' },
            mockCf
        );
        assert.equal(retryRes.orderId, orderRes.orderId);
        assert.equal(retryRes.reused, true);

        // Concurrent/duplicate webhook + callback verification
        const [wh1, wh2, cb] = await Promise.all([
            paymentService.processCashfreeWebhook({
                payload: {
                    type: 'PAYMENT_SUCCESS_WEBHOOK',
                    data: {
                        order: { order_id: orderRes.orderId, order_status: 'PAID' },
                        payment: { cf_payment_id: 'CF_PAY_SUCCESS_1', payment_status: 'SUCCESS' }
                    }
                }
            }, mockCf),
            paymentService.processCashfreeWebhook({
                payload: {
                    type: 'PAYMENT_SUCCESS_WEBHOOK',
                    data: {
                        order: { order_id: orderRes.orderId, order_status: 'PAID' },
                        payment: { cf_payment_id: 'CF_PAY_SUCCESS_1', payment_status: 'SUCCESS' }
                    }
                }
            }, mockCf),
            paymentService.verifyAndSyncPaymentOrder({ orderId: orderRes.orderId, requesterUser: user }, mockCf)
        ]);

        assert.equal(cb.payment.status, 'COMPLETED');
        assert.equal(cb.payment.fulfillmentStatus, 'COMPLETED');
        assert.ok(wh1.payment.orderId === orderRes.orderId);
        assert.ok(wh2.payment.orderId === orderRes.orderId);

        const refreshedUser = await User.findById(user._id);
        assert.equal(refreshedUser.planTier, 'pro');
        assert.equal(refreshedUser.subscriptionStatus, 'active');
        assert.ok(refreshedUser.subscriptionEndDate > new Date());

        // Only 1 activation audit record created despite concurrent webhook/callback
        const audits = await SubscriptionAudit.find({ userId: user._id, action: 'ACTIVATED' });
        assert.equal(audits.length, 1);
    });

    await t.test('Failed payment attempt keeps order PENDING while ACTIVE, and amount mismatch rejects activation', async () => {
        const user = await User.create({
            name: 'Retry Host',
            email: 'retryhost@test.com',
            password: 'password123',
            phone: '9876543211'
        });
        const proPlan = await Plan.findOne({ slug: 'pro' });

        const mockActiveFailedCf = createMockCashfreeClient({
            get: async (url) => {
                if (url.endsWith('/payments')) {
                    return { data: [{ cf_payment_id: 'CF_FAIL_1', payment_status: 'FAILED', payment_currency: 'INR', payment_amount: proPlan.monthlyPrice }] };
                }
                return { data: { cf_order_id: 'CF_ORD_2', order_id: url.split('/orders/')[1], order_status: 'ACTIVE', order_amount: proPlan.monthlyPrice, order_currency: 'INR' } };
            }
        });

        const orderRes = await paymentService.initiateSubscriptionOrder(
            { user, planId: proPlan._id, billingCycle: 'monthly', checkoutRequestId: 'req-retry-1' },
            mockActiveFailedCf
        );
        const verifyFailed = await paymentService.verifyAndSyncPaymentOrder({ orderId: orderRes.orderId, requesterUser: user }, mockActiveFailedCf);
        assert.equal(verifyFailed.payment.status, 'PENDING');
        assert.equal((await User.findById(user._id)).planTier, 'free');

        // Tampered / mismatched gateway amount must NOT activate Pro
        const mockMismatchCf = createMockCashfreeClient({
            get: async (url) => {
                if (url.endsWith('/payments')) {
                    return { data: [{ cf_payment_id: 'CF_TAMPER_1', payment_status: 'SUCCESS', payment_currency: 'INR', payment_amount: 1 }] };
                }
                return { data: { cf_order_id: 'CF_ORD_2', order_id: url.split('/orders/')[1], order_status: 'PAID', order_amount: 1, order_currency: 'INR' } };
            }
        });
        const verifyMismatch = await paymentService.verifyAndSyncPaymentOrder({ orderId: orderRes.orderId, requesterUser: user }, mockMismatchCf);
        assert.equal(verifyMismatch.verified, false);
        assert.equal(verifyMismatch.payment.status, 'FAILED');
        assert.equal((await User.findById(user._id)).planTier, 'free');
    });

    await t.test('Early renewal extends existing subscriptionEndDate, cancellation preserves access until expiry, and expiry reverts to Free', async () => {
        const futureEnd = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
        const user = await User.create({
            name: 'Renew Host',
            email: 'renewhost@test.com',
            password: 'password123',
            phone: '9876543212',
            planTier: 'pro',
            subscriptionStatus: 'active',
            billingCycle: 'monthly',
            subscriptionStartDate: new Date(),
            subscriptionEndDate: futureEnd
        });
        const proPlan = await Plan.findOne({ slug: 'pro' });
        const payment = await Payment.create({
            userId: user._id,
            planId: proPlan._id,
            planTier: 'pro',
            planName: proPlan.name,
            billingCycle: 'monthly',
            amount: proPlan.monthlyPrice,
            amountInPaise: proPlan.monthlyPrice * 100,
            currency: 'INR',
            gatewayEnvironment: 'SANDBOX',
            appEnvironment: 'local',
            orderId: 'GUBBI_RENEW_1',
            cashfreeOrderId: 'GUBBI_RENEW_1',
            status: 'COMPLETED',
            fulfillmentStatus: 'PENDING',
            idempotencyKey: 'idem-renew-1'
        });

        await subscriptionService.fulfillVerifiedPayment(payment._id);
        const renewed = await User.findById(user._id);
        // Must extend beyond original futureEnd by ~1 month (preserving the remaining 15 days)
        assert.ok(renewed.subscriptionEndDate.getTime() > futureEnd.getTime() + 25 * 24 * 60 * 60 * 1000);

        // Cancel at period end preserves Pro until expiry
        const cancelledSub = await subscriptionService.cancelUserSubscriptionAtPeriodEnd(user._id, 'Testing cancel');
        assert.equal(cancelledSub.cancelAtPeriodEnd, true);
        assert.equal(cancelledSub.isPro, true);

        // Simulate past expiry -> lazy check reverts to Free and logs EXPIRED
        await User.updateOne({ _id: user._id }, { $set: { subscriptionEndDate: new Date(Date.now() - 60000) } });
        const expiredSub = await subscriptionService.getEffectiveUserSubscription(user._id, { persistExpiry: true });
        assert.equal(expiredSub.planTier, 'free');
        assert.equal(expiredSub.subscriptionStatus, 'expired');
        assert.equal(expiredSub.isPro, false);
    });

    await t.test('Backend planLimits enforce 5-quiz limit, AI/branding/export gates, and host player limit on HTTP + Socket', async () => {
        const freeUser = await User.create({
            name: 'Limit Host',
            email: 'limithost@test.com',
            password: 'password123'
        });

        // Create 5 quizzes for freeUser
        for (let i = 1; i <= 5; i++) {
            await Quiz.create({
                title: `Quiz ${i}`,
                createdBy: freeUser._id,
                questions: [{ questionText: 'Q?', options: ['A', 'B', 'C', 'D'], correctAnswer: 0 }]
            });
        }

        // 6th quiz creation blocked with 403 PLAN_LIMIT_REACHED
        const resQuiz = createMockRes();
        let quizNext = false;
        await enforceQuizCreationLimit({ user: freeUser }, resQuiz, () => { quizNext = true; });
        assert.equal(quizNext, false);
        assert.equal(resQuiz.statusCode, 403);
        assert.equal(resQuiz.body.code, 'PLAN_LIMIT_REACHED');

        // AI generation blocked for Free
        const resAi = createMockRes();
        let aiNext = false;
        await enforceAiGenerationAccess({ user: freeUser }, resAi, () => { aiNext = true; });
        assert.equal(aiNext, false);
        assert.equal(resAi.statusCode, 403);

        // Custom branding blocked for Free, basic quiz allowed
        const resBrandBlocked = createMockRes();
        await enforceCustomBrandingOnQuiz(
            { user: freeUser, method: 'POST', body: { organizationName: 'Acme Corp' } },
            resBrandBlocked,
            () => {}
        );
        assert.equal(resBrandBlocked.statusCode, 403);

        let basicAllowed = false;
        await enforceCustomBrandingOnQuiz(
            { user: freeUser, method: 'POST', body: { organizationName: '', backgroundImage: '' } },
            createMockRes(),
            () => { basicAllowed = true; }
        );
        assert.equal(basicAllowed, true);

        // Exports blocked for Free
        const resExport = createMockRes();
        await enforceAdvancedExportsAccess({ user: freeUser }, resExport, () => {});
        assert.equal(resExport.statusCode, 403);

        // Host live room player limit (20 players on Free)
        const quiz = await Quiz.findOne({ createdBy: freeUser._id });
        const fullPlayers = Array.from({ length: 20 }, (_, idx) => ({ name: `Player_${idx + 1}` }));
        await GameSession.create({
            pin: '654321',
            quizId: quiz._id,
            hostId: freeUser._id,
            status: 'waiting',
            players: fullPlayers
        });

        // 21st player rejected with 403 PLAN_LIMIT_REACHED
        const resJoin21 = createMockRes();
        await gameController.joinGame({
            body: { pin: '654321', playerName: 'Player_21' },
            app: { get: () => null }
        }, resJoin21);
        assert.equal(resJoin21.statusCode, 403);
        assert.equal(resJoin21.body.code, 'PLAN_LIMIT_REACHED');

        // Existing player reconnect still allowed
        const resReconnect = createMockRes();
        await gameController.joinGame({
            body: { pin: '654321', playerName: 'Player_1' },
            app: { get: () => null }
        }, resReconnect);
        assert.equal(resReconnect.statusCode, 200);

        // Grant Pro via SuperAdmin -> limits unlocked immediately
        const adminUser = await User.create({ name: 'Admin', email: 'admin@test.com', password: 'password123', role: 'superadmin' });
        await subscriptionService.adminManageUserSubscription({
            targetUserId: freeUser._id,
            adminUserId: adminUser._id,
            action: 'GRANT',
            planTier: 'pro',
            billingCycle: 'monthly',
            reason: 'Test grant'
        });

        let proQuizNext = false;
        await enforceQuizCreationLimit({ user: await User.findById(freeUser._id) }, createMockRes(), () => { proQuizNext = true; });
        assert.equal(proQuizNext, true);

        const resProJoin21 = createMockRes();
        await gameController.joinGame({
            body: { pin: '654321', playerName: 'Player_21' },
            app: { get: () => null }
        }, resProJoin21);
        assert.equal(resProJoin21.statusCode, 200);
    });

    await t.test('Reconciliation sweep recovers missed PENDING order and retries incomplete fulfillment', async () => {
        const user = await User.create({
            name: 'Reconcile Host',
            email: 'reconcile@test.com',
            password: 'password123',
            phone: '9876543213'
        });
        const proPlan = await Plan.findOne({ slug: 'pro' });

        await Payment.create({
            userId: user._id,
            planId: proPlan._id,
            planTier: 'pro',
            planName: proPlan.name,
            billingCycle: 'monthly',
            amount: proPlan.monthlyPrice,
            amountInPaise: proPlan.monthlyPrice * 100,
            currency: 'INR',
            gatewayEnvironment: 'SANDBOX',
            appEnvironment: 'local',
            orderId: 'GUBBI_RECON_1',
            cashfreeOrderId: 'GUBBI_RECON_1',
            cfOrderId: 'CF_REC_1',
            paymentSessionId: 'sess_rec_1',
            status: 'PENDING',
            fulfillmentStatus: 'PENDING',
            idempotencyKey: 'idem-recon-1'
        });

        const mockCf = createMockCashfreeClient({
            get: async (url) => {
                if (url.endsWith('/payments')) {
                    return { data: [{ cf_payment_id: 'CF_PAY_REC_1', payment_status: 'SUCCESS', payment_currency: 'INR', payment_amount: proPlan.monthlyPrice }] };
                }
                return { data: { cf_order_id: 'CF_REC_1', order_id: 'GUBBI_RECON_1', order_status: 'PAID', order_amount: proPlan.monthlyPrice, order_currency: 'INR' } };
            }
        });

        const sweepRes = await runReconciliationSweep(mockCf);
        assert.equal(sweepRes.skipped, false);
        assert.ok(sweepRes.pendingVerified >= 1);

        const updatedPayment = await Payment.findOne({ orderId: 'GUBBI_RECON_1' });
        assert.equal(updatedPayment.status, 'COMPLETED');
        assert.equal(updatedPayment.fulfillmentStatus, 'COMPLETED');
        assert.equal((await User.findById(user._id)).planTier, 'pro');
    });

    await t.test('SuperAdmin Company Unlimited Accounts: create, promote existing user, enforce unlimited quizzes, and revoke', async () => {
        const superAdmin = await User.findOne({ role: 'superadmin' })
            || await User.create({ name: 'SA', email: 'sa-company@test.com', password: 'password123', role: 'superadmin' });

        // 1. Create a brand new internal company account directly
        const createdRes = await subscriptionService.grantCompanyUnlimitedAccount({
            email: 'events@fouriseindia.com',
            name: 'Fourise Events',
            password: 'securePassword123',
            planTier: 'enterprise',
            companyNote: 'Fourise Internal Events',
            adminUserId: superAdmin._id
        });
        assert.equal(createdRes.created, true);
        assert.equal(createdRes.user.isCompanyAccount, true);
        assert.equal(createdRes.subscription.planTier, 'enterprise');
        assert.equal(createdRes.subscription.subscriptionEndDate, null);
        assert.equal(createdRes.subscription.limits.maxQuizzes, null);

        // 2. Promote an existing free user who already has 5 quizzes -> 6th quiz creation now passes
        const existingHost = await User.create({
            name: 'Team Host',
            email: 'teamhost@fouriseindia.com',
            password: 'password123'
        });
        for (let i = 1; i <= 5; i++) {
            await Quiz.create({
                title: `Company Quiz ${i}`,
                createdBy: existingHost._id,
                questions: [{ questionText: 'Q?', options: ['A', 'B', 'C', 'D'], correctAnswer: 0 }]
            });
        }

        const promotedRes = await subscriptionService.grantCompanyUnlimitedAccount({
            email: 'teamhost@fouriseindia.com',
            planTier: 'pro',
            companyNote: 'Engineering Team',
            adminUserId: superAdmin._id
        });
        assert.equal(promotedRes.created, false);
        assert.equal(promotedRes.user.isCompanyAccount, true);
        assert.equal(promotedRes.subscription.limits.maxQuizzes, null);

        let allow6th = false;
        await enforceQuizCreationLimit({ user: promotedRes.user }, createMockRes(), () => { allow6th = true; });
        assert.equal(allow6th, true);

        // 3. Revoke company access -> reverts to Free and restricts creating a 6th quiz while preserving existing 5
        const revokedSub = await subscriptionService.revokeCompanyUnlimitedAccount({
            targetUserId: existingHost._id,
            adminUserId: superAdmin._id
        });
        assert.equal(revokedSub.planTier, 'free');
        assert.equal(revokedSub.isCompanyAccount, false);

        const resBlockedAfterRevoke = createMockRes();
        await enforceQuizCreationLimit({ user: await User.findById(existingHost._id) }, resBlockedAfterRevoke, () => {});
        assert.equal(resBlockedAfterRevoke.statusCode, 403);
        assert.equal(await Quiz.countDocuments({ createdBy: existingHost._id }), 5);
    });
});
