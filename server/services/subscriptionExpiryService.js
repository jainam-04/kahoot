const User = require('../models/User');
const subscriptionService = require('./subscriptionService');

const EXPIRY_SWEEP_INTERVAL_MS = 10 * 60 * 1000;
let expiryTimer = null;

async function runSubscriptionExpirySweep() {
    const now = new Date();
    const expiredUsers = await User.find({
        planTier: { $ne: 'free' },
        subscriptionEndDate: { $lte: now }
    }).limit(100);

    let expiredCount = 0;
    for (const user of expiredUsers) {
        try {
            await subscriptionService.getEffectiveUserSubscription(user, { persistExpiry: true });
            expiredCount++;
        } catch (err) {
            console.error(`[ExpirySweep] Failed to expire user ${user._id}:`, err.message);
        }
    }

    return { checked: expiredUsers.length, expired: expiredCount };
}

function startSubscriptionExpiryScheduler() {
    if (expiryTimer) return;
    expiryTimer = setInterval(() => {
        runSubscriptionExpirySweep().catch((err) => {
            console.error('[ExpirySweep] Error:', err.message);
        });
    }, EXPIRY_SWEEP_INTERVAL_MS);
    if (typeof expiryTimer.unref === 'function') {
        expiryTimer.unref();
    }
}

function stopSubscriptionExpiryScheduler() {
    if (expiryTimer) {
        clearInterval(expiryTimer);
        expiryTimer = null;
    }
}

module.exports = {
    runSubscriptionExpirySweep,
    startSubscriptionExpiryScheduler,
    stopSubscriptionExpiryScheduler
};
