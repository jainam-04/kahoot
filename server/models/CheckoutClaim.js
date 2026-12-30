const mongoose = require('mongoose');

const isProductionRuntime = () =>
    process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production';

const checkoutClaimSchema = new mongoose.Schema({
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    appEnvironment: {
        type: String,
        required: true,
        default: 'local'
    },
    planTier: {
        type: String,
        required: true
    },
    billingCycle: {
        type: String,
        required: true
    },
    orderId: {
        type: String,
        default: ''
    },
    isActive: {
        type: Boolean,
        default: true
    },
    expiresAt: {
        type: Date,
        required: true
    }
}, {
    timestamps: true,
    autoIndex: !isProductionRuntime()
});

checkoutClaimSchema.index(
    { userId: 1, appEnvironment: 1 },
    {
        unique: true,
        name: 'uniq_active_user_checkout_claim',
        partialFilterExpression: { isActive: true }
    }
);
checkoutClaimSchema.index({ expiresAt: 1 }, { name: 'idx_checkout_claim_expiry' });

module.exports = mongoose.model('CheckoutClaim', checkoutClaimSchema);
