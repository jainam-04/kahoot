const Payment = require('../models/Payment');
const Quiz = require('../models/Quiz');
const { getCashfreeConfig, isCashfreeConfigured } = require('../config/cashfreeConfig');
const paymentService = require('../services/paymentService');
const subscriptionService = require('../services/subscriptionService');

exports.getConfigStatus = async (req, res) => {
    const cfg = getCashfreeConfig();
    return res.status(200).json({
        success: true,
        gateway: 'CASHFREE',
        mode: cfg.mode,
        appEnv: cfg.appEnv,
        paymentsEnabled: cfg.paymentsEnabled,
        cashfreeConfigured: isCashfreeConfigured()
    });
};

exports.createOrder = async (req, res) => {
    try {
        const { planId, planSlug, billingCycle, phone, checkoutRequestId } = req.body || {};
        const headerRequestId = req.headers['x-checkout-request-id'];

        const result = await paymentService.initiateSubscriptionOrder({
            user: req.user,
            planId,
            planSlug,
            billingCycle: billingCycle || 'monthly',
            phone,
            checkoutRequestId: checkoutRequestId || headerRequestId || ''
        });

        return res.status(200).json({
            success: true,
            orderId: result.orderId,
            paymentSessionId: result.paymentSessionId,
            amount: result.amount,
            currency: result.currency,
            mode: result.mode,
            reused: Boolean(result.reused)
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            code: error.code || 'ORDER_CREATE_FAILED',
            message: error.message || 'Unable to create payment order.',
            ...(error.existingOrderId ? { existingOrderId: error.existingOrderId } : {}),
            ...(error.orderId ? { orderId: error.orderId } : {})
        });
    }
};

exports.verifyPayment = async (req, res) => {
    try {
        const { orderId } = req.params;
        if (!orderId) {
            return res.status(400).json({
                success: false,
                code: 'MISSING_ORDER_ID',
                message: 'Order ID is required.'
            });
        }

        const result = await paymentService.verifyAndSyncPaymentOrder({
            orderId,
            requesterUser: req.user
        });

        const subscription = await subscriptionService.getEffectiveUserSubscription(
            result.payment.userId,
            { persistExpiry: true }
        );

        return res.status(200).json({
            success: true,
            verified: Boolean(result.verified),
            payment: {
                orderId: result.payment.orderId,
                cfOrderId: result.payment.cfOrderId,
                cfPaymentId: result.payment.cfPaymentId,
                planTier: result.payment.planTier,
                planName: result.payment.planName,
                billingCycle: result.payment.billingCycle,
                amount: result.payment.amount,
                currency: result.payment.currency,
                status: result.payment.status,
                fulfillmentStatus: result.payment.fulfillmentStatus,
                paymentMethod: result.payment.paymentMethod,
                paidAt: result.payment.paidAt,
                periodStart: result.payment.periodStart,
                periodEnd: result.payment.periodEnd,
                gatewayEnvironment: result.payment.gatewayEnvironment,
                failureReason: result.payment.failureReason
            },
            subscription
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            code: error.code || 'PAYMENT_VERIFY_FAILED',
            message: error.message || 'Unable to verify payment status.'
        });
    }
};

exports.handleWebhook = async (req, res) => {
    try {
        const result = await paymentService.processCashfreeWebhook({
            payload: req.body
        });

        return res.status(200).json({
            success: true,
            received: true,
            deduplicated: Boolean(result.deduplicated),
            orderId: result.payment?.orderId,
            status: result.payment?.status,
            fulfillmentStatus: result.payment?.fulfillmentStatus
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        console.error('[Cashfree Webhook] Processing error:', error.message);
        return res.status(statusCode).json({
            success: false,
            code: error.code || 'WEBHOOK_PROCESSING_FAILED',
            message: error.message || 'Webhook processing error.'
        });
    }
};

exports.getMySubscription = async (req, res) => {
    try {
        const [subscription, quizCount] = await Promise.all([
            subscriptionService.getEffectiveUserSubscription(req.user, { persistExpiry: true }),
            Quiz.countDocuments({ createdBy: req.user._id, isActive: true })
        ]);

        return res.status(200).json({
            success: true,
            subscription: {
                ...subscription,
                usage: {
                    activeQuizzes: quizCount
                }
            }
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to fetch subscription details.'
        });
    }
};

exports.getBillingHistory = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
        const skip = (page - 1) * limit;

        const query = { userId: req.user._id };
        const [total, payments] = await Promise.all([
            Payment.countDocuments(query),
            Payment.find(query)
                .select('orderId cfOrderId cfPaymentId planTier planName billingCycle amount currency paymentGateway gatewayEnvironment paymentMethod status fulfillmentStatus paidAt periodStart periodEnd createdAt failureReason')
                .sort({ paidAt: -1, createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean()
        ]);

        return res.status(200).json({
            success: true,
            count: payments.length,
            total,
            page,
            pages: Math.max(1, Math.ceil(total / limit)),
            data: payments
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to load billing history.'
        });
    }
};

exports.cancelSubscription = async (req, res) => {
    try {
        const reason = String(req.body?.reason || '').trim().slice(0, 300);
        const subscription = await subscriptionService.cancelUserSubscriptionAtPeriodEnd(
            req.user._id,
            reason || 'User cancelled renewal at end of billing period'
        );

        return res.status(200).json({
            success: true,
            message: 'Your subscription has been set to cancel at the end of the current billing period. You will keep full Pro access until then.',
            subscription
        });
    } catch (error) {
        const statusCode = error.statusCode || 500;
        return res.status(statusCode).json({
            success: false,
            code: error.code || 'CANCEL_FAILED',
            message: error.message || 'Unable to cancel subscription.'
        });
    }
};
