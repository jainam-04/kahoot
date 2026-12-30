const dotenv = require('dotenv');
const mongoose = require('mongoose');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const User = require('../models/User');
const Plan = require('../models/Plan');
const { CANONICAL_PLANS, normalizePlanSlug } = require('../config/planConfig');

async function migrateUsersAndPlans() {
    if (!process.env.MONGO_URI) {
        throw new Error('MONGO_URI is required');
    }

    await mongoose.connect(process.env.MONGO_URI);

    // 1. Idempotently ensure canonical plans have slug, monthlyPrice, yearlyPrice, and limits
    const existingPlans = await Plan.find({});
    if (existingPlans.length === 0) {
        await Plan.insertMany(CANONICAL_PLANS);
        console.log('✅ Seeded canonical Free, Pro, and Enterprise plans.');
    } else {
        for (const plan of existingPlans) {
            const slug = normalizePlanSlug(plan);
            const canonical = CANONICAL_PLANS.find(p => p.slug === slug);
            if (!canonical) continue;

            const updates = {};
            if (!plan.slug) updates.slug = canonical.slug;
            if (plan.monthlyPrice === undefined || plan.monthlyPrice === null) {
                updates.monthlyPrice = slug === 'enterprise' ? null : (typeof plan.price === 'number' ? plan.price : canonical.monthlyPrice);
            }
            if (plan.yearlyPrice === undefined || plan.yearlyPrice === null) {
                updates.yearlyPrice = canonical.yearlyPrice;
            }
            if (!plan.limits || plan.limits.maxQuizzes === undefined) {
                updates.limits = canonical.limits;
            }
            if (Object.keys(updates).length > 0) {
                await Plan.updateOne({ _id: plan._id }, { $set: updates });
            }
        }
    }

    const freePlan = await Plan.findOne({ slug: 'free' });

    // 2. Idempotently initialize any legacy users missing planTier/subscriptionStatus
    const result = await User.updateMany(
        {
            $or: [
                { planTier: { $exists: false } },
                { planTier: null },
                { subscriptionStatus: { $exists: false } },
                { subscriptionStatus: null }
            ]
        },
        {
            $set: {
                planTier: 'free',
                subscriptionStatus: 'free',
                planId: freePlan ? freePlan._id : null,
                cancelAtPeriodEnd: false
            }
        }
    );

    console.log(`✅ Migrated ${result.modifiedCount || 0} existing user(s) to Free plan without modifying existing quizzes or results.`);
    await mongoose.disconnect();
}

if (require.main === module) {
    migrateUsersAndPlans().catch((err) => {
        console.error('❌ Migration failed:', err);
        process.exit(1);
    });
}

module.exports = { migrateUsersAndPlans };
