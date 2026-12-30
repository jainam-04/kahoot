const mongoose = require('mongoose');

const isProductionRuntime = () =>
    process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';

const paymentAttemptSchema = new mongoose.Schema({
    cfPaymentId: { type: String, default: '' },
    paymentStatus: { type: String, default: '' },
    paymentMethod: { type: String, default: '' },
    paymentGroup: { type: String, default: '' },
    paymentAmount: { type: Number, default: 0 },
    bankReference: { type: String, default: '' },
    paymentMessage: { type: String, default: '' },
    paymentTime: { type: Date, default: null },
    recordedAt: { type: Date, default: Date.now }
}, { _id: false });

const paymentSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    planId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Plan',
        default: null
    },
    planTier: {
        type: String,
        enum: ['free', 'pro', 'enterprise'],
        required: true
    },
    planName: {
        type: String,
        default: ''
    },
    billingCycle: {
        type: String,
        enum: ['monthly', 'yearly', 'custom'],
        required: true
    },
    amount: {
        type: Number,
        required: true,
        min: 0
    },
    amountInPaise: {
        type: Number,
        required: true,
        min: 0
    },
    currency: {
        type: String,
        default: 'INR',
        uppercase: true
    },
    paymentGateway: {
        type: String,
        enum: ['CASHFREE', 'ADMIN_GRANTED', 'INTERNAL'],
        default: 'CASHFREE'
    },
    gatewayEnvironment: {
        type: String,
        enum: ['SANDBOX', 'PRODUCTION', 'INTERNAL'],
        required: true
    },
    appEnvironment: {
        type: String,
        default: 'local'
    },
    orderId: {
        type: String,
        required: true,
        trim: true
    },
    cashfreeOrderId: {
        type: String,
        required: true,
        trim: true
    },
    cfOrderId: {
        type: String,
        default: '',
        trim: true
    },
    cfPaymentId: {
        type: String,
        default: '',
        trim: true
    },
    paymentSessionId: {
        type: String,
        default: ''
    },
    paymentMethod: {
        type: String,
        default: ''
    },
    gatewayOrderStatus: {
        type: String,
        default: ''
    },
    gatewayPaymentStatus: {
        type: String,
        default: ''
    },
    status: {
        type: String,
        enum: ['PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED', 'REFUNDED'],
        default: 'PENDING'
    },
    fulfillmentStatus: {
        type: String,
        enum: ['PENDING', 'PROCESSING', 'COMPLETED', 'FAILED'],
        default: 'PENDING'
    },
    webhookVerified: {
        type: Boolean,
        default: false
    },
    processedWebhookKeys: {
        type: [String],
        default: []
    },
    paymentAttempts: {
        type: [paymentAttemptSchema],
        default: []
    },
    paidAt: {
        type: Date,
        default: null
    },
    fulfilledAt: {
        type: Date,
        default: null
    },
    periodStart: {
        type: Date,
        default: null
    },
    periodEnd: {
        type: Date,
        default: null
    },
    orderExpiresAt: {
        type: Date,
        default: null
    },
    idempotencyKey: {
        type: String,
        required: true,
        trim: true
    },
    checkoutRequestId: {
        type: String,
        default: '',
        trim: true
    },
    purchaseFingerprint: {
        type: String,
        default: ''
    },
    isActivePayable: {
        type: Boolean,
        default: false
    },
    customerName: { type: String, default: '' },
    customerEmail: { type: String, default: '' },
    customerPhone: { type: String, default: '' },
    failureReason: { type: String, default: '' },

    // Fenced lease fields for idempotent fulfillment
    fulfillmentLockOwner: { type: String, default: null },
    fulfillmentLockUntil: { type: Date, default: null },
    fulfillmentLockVersion: { type: Number, default: 0 },
    fulfillmentAttempts: { type: Number, default: 0 },
    fulfillmentError: { type: String, default: '' },

    // Reconciliation tracking fields
    reconcileStatus: {
        type: String,
        enum: ['NONE', 'PENDING', 'MANUAL_REVIEW', 'MANUAL_REVIEW_DUPLICATE_PAYMENT', 'RESOLVED'],
        default: 'NONE'
    },
    reconcileAttempts: { type: Number, default: 0 },
    nextReconcileAt: { type: Date, default: null },
    reconcileLockOwner: { type: String, default: null },
    reconcileLockUntil: { type: Date, default: null },
    lastVerifiedAt: { type: Date, default: null },

    metadata: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    }
}, {
    timestamps: true,
    autoIndex: !isProductionRuntime()
});

paymentSchema.index({ orderId: 1 }, { unique: true, name: 'uniq_payment_order_id' });
paymentSchema.index({ cashfreeOrderId: 1 }, { unique: true, name: 'uniq_payment_cashfree_order_id' });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true, name: 'uniq_payment_idempotency_key' });
paymentSchema.index(
    { userId: 1, purchaseFingerprint: 1 },
    {
        unique: true,
        name: 'uniq_active_payable_fingerprint',
        partialFilterExpression: { isActivePayable: true }
    }
);
paymentSchema.index(
    { userId: 1, checkoutRequestId: 1 },
    {
        unique: true,
        name: 'uniq_user_checkout_request_id',
        partialFilterExpression: { checkoutRequestId: { $gt: '' } }
    }
);
paymentSchema.index(
    { gatewayEnvironment: 1, cfPaymentId: 1 },
    {
        unique: true,
        name: 'uniq_gateway_env_cf_payment_id',
        partialFilterExpression: { cfPaymentId: { $gt: '' } }
    }
);
paymentSchema.index({ userId: 1, createdAt: -1 }, { name: 'idx_payment_user_created' });
paymentSchema.index({ status: 1, fulfillmentStatus: 1, nextReconcileAt: 1 }, { name: 'idx_payment_reconcile' });

module.exports = mongoose.model('Payment', paymentSchema);
