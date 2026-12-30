const dotenv = require('dotenv');
const mongoose = require('mongoose');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Payment = require('../models/Payment');
const CheckoutClaim = require('../models/CheckoutClaim');
const Plan = require('../models/Plan');
const User = require('../models/User');

async function ensureIndexes() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is required');
    }

    await mongoose.connect(process.env.MONGO_URI);
    await Promise.all([
        Payment.syncIndexes(),
        CheckoutClaim.syncIndexes(),
        Plan.syncIndexes(),
        User.syncIndexes()
    ]);

    console.log('✅ Payment, CheckoutClaim, Plan, and User indexes synchronized.');
    await mongoose.disconnect();
}

if (require.main === module) {
    ensureIndexes().catch((err) => {
        console.error('❌ Failed to synchronize indexes:', err);
        process.exit(1);
    });
}

module.exports = { ensureIndexes };
