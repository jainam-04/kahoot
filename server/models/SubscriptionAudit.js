const mongoose = require('mongoose');

const subscriptionAuditSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true,
        index: true
    },
    action: {
        type: String,
        enum: [
            'ACTIVATED',
            'RENEWED',
            'CANCELLED_AT_PERIOD_END',
            'EXPIRED',
            'ADMIN_GRANTED',
            'ADMIN_EXTENDED',
            'ADMIN_REVOKED'
        ],
        required: true
    },
    previousPlanTier: { type: String, default: 'free' },
    newPlanTier: { type: String, required: true },
    billingCycle: { type: String, default: null },
    periodStart: { type: Date, default: null },
    periodEnd: { type: Date, default: null },
    source: {
        type: String,
        enum: ['CASHFREE', 'ADMIN_GRANTED', 'SYSTEM_EXPIRY', 'USER_CANCEL'],
        required: true
    },
    paymentId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Payment',
        default: null
    },
    orderId: { type: String, default: '' },
    performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    reason: {
        type: String,
        default: '',
        trim: true
    }
}, {
    timestamps: true
});

subscriptionAuditSchema.index({ userId: 1, createdAt: -1 });

module.exports = mongoose.model('SubscriptionAudit', subscriptionAuditSchema);
