const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Plan = require('../models/Plan');
const Payment = require('../models/Payment');
const SubscriptionAudit = require('../models/SubscriptionAudit');
const {
    CANONICAL_PLANS,
    getDefaultPlanBySlug,
    normalizePlanSlug,
    resolvePlanLimits
} = require('../config/planConfig');

const FULFILLMENT_LEASE_MS = 60 * 1000;

function addBillingPeriod(baseDate, billingCycle = 'monthly') {
    const start = new Date(baseDate);
    const end = new Date(start.getTime());

    if (billingCycle === 'yearly') {
        const targetYear = end.getFullYear() + 1;
        const month = end.getMonth();
        const day = end.getDate();
        end.setFullYear(targetYear, month, 1);
        const daysInMonth = new Date(targetYear, month + 1, 0).getDate();
        end.setDate(Math.min(day, daysInMonth));
    } else {
        const targetMonth = end.getMonth() + 1;
        const day = end.getDate();
        end.setDate(1);
        end.setMonth(targetMonth);
        const daysInMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
        end.setDate(Math.min(day, daysInMonth));
    }

    return end;
}

async function ensureCanonicalPlans() {
    try {
        const existingPlans = await Plan.find({}).sort({ displayOrder: 1 });
        if (existingPlans.length === 0) {
            await Plan.insertMany(CANONICAL_PLANS);
            return await Plan.find({ isActive: true }).sort({ displayOrder: 1 });
        }

        // Non-destructively backfill missing slug / monthlyPrice / yearlyPrice / limits on existing docs
        for (const plan of existingPlans) {
            const slug = normalizePlanSlug(plan);
            const canonical = CANONICAL_PLANS.find((c) => c.slug === slug);
            if (!canonical) continue;

            const updates = {};
            if (!plan.slug) updates.slug = canonical.slug;
            if (!plan.subtitle && canonical.subtitle) updates.subtitle = canonical.subtitle;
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

        return await Plan.find({ isActive: true }).sort({ displayOrder: 1 });
    } catch (err) {
        console.warn('[Plans] Could not ensure canonical plans:', err.message);
        return [];
    }
}

async function getPlanDocumentByTier(tier = 'free', planId = null) {
    let planDoc = null;
    if (planId && mongoose.Types.ObjectId.isValid(planId)) {
        planDoc = await Plan.findById(planId).lean();
    }
    if (!planDoc && tier) {
        planDoc = await Plan.findOne({ slug: String(tier).toLowerCase() }).lean();
    }
    return planDoc || getDefaultPlanBySlug(tier);
}

const isBsonObjectId = (val) =>
    Boolean(val && typeof val === 'object' && (val instanceof mongoose.Types.ObjectId || val._bsontype === 'ObjectId'));

async function getEffectiveUserSubscription(userOrId, { persistExpiry = true } = {}) {
    let user = null;
    if (
        userOrId &&
        typeof userOrId === 'object' &&
        !isBsonObjectId(userOrId) &&
        userOrId._id &&
        ('planTier' in userOrId || 'email' in userOrId || 'role' in userOrId)
    ) {
        user = userOrId;
    } else if (userOrId) {
        const rawId = isBsonObjectId(userOrId) ? userOrId : (userOrId._id || userOrId.id || userOrId);
        if (rawId && mongoose.Types.ObjectId.isValid(rawId)) {
            user = await User.findById(rawId).select('-password -securityAnswer');
        }
    }

    if (!user) {
        const freePlan = getDefaultPlanBySlug('free');
        return {
            planTier: 'free',
            planId: null,
            planName: freePlan.name,
            subscriptionStatus: 'free',
            billingCycle: null,
            subscriptionStartDate: null,
            subscriptionEndDate: null,
            cancelAtPeriodEnd: false,
            limits: resolvePlanLimits(freePlan, 'free'),
            features: freePlan.features,
            isPro: false,
            isEnterprise: false
        };
    }

    const now = new Date();
    let planTier = user.planTier || 'free';
    let subscriptionStatus = user.subscriptionStatus || (planTier === 'free' ? 'free' : 'active');
    let billingCycle = user.billingCycle || null;
    let subscriptionStartDate = user.subscriptionStartDate || null;
    let subscriptionEndDate = user.subscriptionEndDate || null;
    let cancelAtPeriodEnd = Boolean(user.cancelAtPeriodEnd);
    let planId = user.planId || null;

    // Lazy automatic expiry when paid period has elapsed
    const hasExpired =
        planTier !== 'free' &&
        subscriptionEndDate &&
        new Date(subscriptionEndDate).getTime() <= now.getTime();

    if (hasExpired) {
        const previousTier = planTier;
        const previousEnd = subscriptionEndDate;
        const freePlanDoc = await Plan.findOne({ slug: 'free' }).lean();

        planTier = 'free';
        subscriptionStatus = 'expired';
        billingCycle = null;
        cancelAtPeriodEnd = false;
        planId = freePlanDoc ? freePlanDoc._id : null;

        if (persistExpiry && user._id) {
            const expiryUpdate = await User.updateOne(
                {
                    _id: user._id,
                    planTier: { $ne: 'free' },
                    subscriptionEndDate: { $lte: now }
                },
                {
                    $set: {
                        planTier: 'free',
                        planId,
                        subscriptionStatus: 'expired',
                        billingCycle: null,
                        cancelAtPeriodEnd: false
                    }
                }
            );

            if (expiryUpdate.modifiedCount > 0) {
                await SubscriptionAudit.create({
                    userId: user._id,
                    action: 'EXPIRED',
                    previousPlanTier: previousTier,
                    newPlanTier: 'free',
                    periodStart: subscriptionStartDate,
                    periodEnd: previousEnd,
                    source: 'SYSTEM_EXPIRY',
                    reason: 'Subscription billing period ended.'
                });
            }

            // Keep in-memory mongoose doc or plain object consistent
            user.planTier = 'free';
            user.planId = planId;
            user.subscriptionStatus = 'expired';
            user.billingCycle = null;
            user.cancelAtPeriodEnd = false;
        }
    }

    // Legacy user without planTier initialized
    if (!user.planTier && persistExpiry && user._id) {
        await User.updateOne(
            { _id: user._id, planTier: { $exists: false } },
            { $set: { planTier: 'free', subscriptionStatus: 'free', cancelAtPeriodEnd: false } }
        );
    }

    const planDoc = await getPlanDocumentByTier(planTier, planId);
    const limits = resolvePlanLimits(planDoc, planTier);
    const isCompanyAccount = Boolean(user.isCompanyAccount);

    const isPaidActive =
        planTier !== 'free' &&
        (subscriptionStatus === 'active' || subscriptionStatus === 'cancelled') &&
        (!subscriptionEndDate || new Date(subscriptionEndDate).getTime() > now.getTime());

    if (isCompanyAccount && isPaidActive) {
        limits.maxQuizzes = null;
    }

    return {
        planTier,
        planId: planDoc._id || planId || null,
        planName: planDoc.name || (planTier === 'pro' ? 'Gubbi Pro' : planTier === 'enterprise' ? 'Enterprise' : 'Free'),
        subscriptionStatus,
        billingCycle,
        subscriptionStartDate,
        subscriptionEndDate,
        cancelAtPeriodEnd,
        isCompanyAccount,
        companyNote: user.companyNote || '',
        limits,
        features: planDoc.features || [],
        isPro: isPaidActive && (planTier === 'pro' || planTier === 'enterprise'),
        isEnterprise: isPaidActive && planTier === 'enterprise'
    };
}

function buildAuthUserPayload(user, subscriptionInfo) {
    return {
        id: user._id,
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        role: user.role || 'user',
        createdAt: user.createdAt,
        planTier: subscriptionInfo.planTier,
        planId: subscriptionInfo.planId,
        planName: subscriptionInfo.planName,
        subscriptionStatus: subscriptionInfo.subscriptionStatus,
        billingCycle: subscriptionInfo.billingCycle,
        subscriptionStartDate: subscriptionInfo.subscriptionStartDate,
        subscriptionEndDate: subscriptionInfo.subscriptionEndDate,
        cancelAtPeriodEnd: subscriptionInfo.cancelAtPeriodEnd,
        isCompanyAccount: Boolean(subscriptionInfo.isCompanyAccount),
        companyNote: subscriptionInfo.companyNote || '',
        limits: subscriptionInfo.limits,
        features: subscriptionInfo.features
    };
}

async function assertFulfillmentLease(paymentId, lockOwner, lockVersion) {
    const renewedUntil = new Date(Date.now() + FULFILLMENT_LEASE_MS);
    const updated = await Payment.findOneAndUpdate(
        {
            _id: paymentId,
            status: 'COMPLETED',
            fulfillmentStatus: 'PROCESSING',
            fulfillmentLockOwner: lockOwner,
            fulfillmentLockVersion: lockVersion
        },
        { $set: { fulfillmentLockUntil: renewedUntil } },
        { new: true }
    );
    if (!updated) {
        const err = new Error('Fulfillment lease lost or already completed.');
        err.code = 'FULFILLMENT_LEASE_LOST';
        throw err;
    }
    return updated;
}

async function fulfillVerifiedPayment(paymentOrId) {
    const paymentId = paymentOrId?._id || paymentOrId;
    const now = new Date();
    const lockOwner = `fulfill:${process.pid}:${crypto.randomBytes(6).toString('hex')}`;
    const lockUntil = new Date(now.getTime() + FULFILLMENT_LEASE_MS);

    const lockedPayment = await Payment.findOneAndUpdate(
        {
            _id: paymentId,
            status: 'COMPLETED',
            fulfillmentStatus: { $in: ['PENDING', 'FAILED', 'PROCESSING'] },
            $or: [
                { fulfillmentStatus: { $in: ['PENDING', 'FAILED'] } },
                { fulfillmentLockUntil: null },
                { fulfillmentLockUntil: { $lte: now } }
            ]
        },
        {
            $set: {
                fulfillmentStatus: 'PROCESSING',
                fulfillmentLockOwner: lockOwner,
                fulfillmentLockUntil: lockUntil,
                fulfillmentError: ''
            },
            $inc: {
                fulfillmentLockVersion: 1,
                fulfillmentAttempts: 1
            }
        },
        { new: true }
    );

    if (!lockedPayment) {
        // If another worker holds the lease briefly (e.g. concurrent webhook + callback), wait briefly for completion
        for (let attempt = 0; attempt < 15; attempt++) {
            const current = await Payment.findById(paymentId);
            if (!current || current.fulfillmentStatus === 'COMPLETED') {
                return { fulfilled: Boolean(current), alreadyCompleted: true, payment: current };
            }
            if (current.fulfillmentStatus !== 'PROCESSING') {
                return { fulfilled: false, lockHeld: false, payment: current };
            }
            await new Promise((resolve) => setTimeout(resolve, 40));
        }
        const current = await Payment.findById(paymentId);
        if (current && current.fulfillmentStatus === 'COMPLETED') {
            return { fulfilled: true, alreadyCompleted: true, payment: current };
        }
        return { fulfilled: false, lockHeld: true, payment: current };
    }

    const lockVersion = lockedPayment.fulfillmentLockVersion;

    try {
        const user = await User.findById(lockedPayment.userId);
        if (!user) {
            throw new Error(`User ${lockedPayment.userId} not found for fulfillment`);
        }

        const planDoc = await getPlanDocumentByTier(lockedPayment.planTier, lockedPayment.planId);
        const previousTier = user.planTier || 'free';
        const existingEnd = user.subscriptionEndDate ? new Date(user.subscriptionEndDate) : null;
        const isActiveRenewal =
            previousTier !== 'free' &&
            (user.subscriptionStatus === 'active' || user.subscriptionStatus === 'cancelled') &&
            existingEnd &&
            existingEnd.getTime() > now.getTime();

        const periodStart = isActiveRenewal && user.subscriptionStartDate
            ? new Date(user.subscriptionStartDate)
            : now;
        const baseForExtension = isActiveRenewal ? existingEnd : now;
        const periodEnd = addBillingPeriod(baseForExtension, lockedPayment.billingCycle);

        await assertFulfillmentLease(lockedPayment._id, lockOwner, lockVersion);

        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    planTier: lockedPayment.planTier,
                    planId: planDoc._id || lockedPayment.planId || null,
                    subscriptionStatus: 'active',
                    billingCycle: lockedPayment.billingCycle,
                    subscriptionStartDate: periodStart,
                    subscriptionEndDate: periodEnd,
                    cancelAtPeriodEnd: false,
                    cancelledAt: null,
                    lastPaymentId: lockedPayment._id
                }
            }
        );

        await SubscriptionAudit.create({
            userId: user._id,
            action: isActiveRenewal ? 'RENEWED' : 'ACTIVATED',
            previousPlanTier: previousTier,
            newPlanTier: lockedPayment.planTier,
            billingCycle: lockedPayment.billingCycle,
            periodStart,
            periodEnd,
            source: lockedPayment.paymentGateway === 'ADMIN_GRANTED' ? 'ADMIN_GRANTED' : 'CASHFREE',
            paymentId: lockedPayment._id,
            orderId: lockedPayment.orderId,
            reason: isActiveRenewal ? 'Verified subscription renewal' : 'Verified subscription activation'
        });

        const finalizedPayment = await Payment.findOneAndUpdate(
            {
                _id: lockedPayment._id,
                status: 'COMPLETED',
                fulfillmentStatus: 'PROCESSING',
                fulfillmentLockOwner: lockOwner,
                fulfillmentLockVersion: lockVersion
            },
            {
                $set: {
                    fulfillmentStatus: 'COMPLETED',
                    fulfilledAt: new Date(),
                    periodStart,
                    periodEnd,
                    isActivePayable: false,
                    fulfillmentLockOwner: null,
                    fulfillmentLockUntil: null,
                    fulfillmentError: ''
                }
            },
            { new: true }
        );

        if (!finalizedPayment) {
            throw new Error('Failed to finalize payment fulfillment fence.');
        }

        return { fulfilled: true, alreadyCompleted: false, payment: finalizedPayment };
    } catch (err) {
        await Payment.updateOne(
            {
                _id: lockedPayment._id,
                fulfillmentLockOwner: lockOwner,
                fulfillmentLockVersion: lockVersion,
                fulfillmentStatus: 'PROCESSING'
            },
            {
                $set: {
                    fulfillmentStatus: 'FAILED',
                    fulfillmentLockOwner: null,
                    fulfillmentLockUntil: null,
                    fulfillmentError: err.message
                }
            }
        );
        throw err;
    }
}

async function cancelUserSubscriptionAtPeriodEnd(userId, reason = 'User requested end-of-period cancellation') {
    const effective = await getEffectiveUserSubscription(userId, { persistExpiry: true });
    if (effective.planTier === 'free' || !effective.isPro) {
        const err = new Error('You do not have an active paid subscription to cancel.');
        err.statusCode = 400;
        err.code = 'NO_ACTIVE_SUBSCRIPTION';
        throw err;
    }

    if (effective.cancelAtPeriodEnd) {
        return effective;
    }

    const now = new Date();
    await User.updateOne(
        { _id: userId },
        {
            $set: {
                cancelAtPeriodEnd: true,
                cancelledAt: now
            }
        }
    );

    await SubscriptionAudit.create({
        userId,
        action: 'CANCELLED_AT_PERIOD_END',
        previousPlanTier: effective.planTier,
        newPlanTier: effective.planTier,
        billingCycle: effective.billingCycle,
        periodStart: effective.subscriptionStartDate,
        periodEnd: effective.subscriptionEndDate,
        source: 'USER_CANCEL',
        performedBy: userId,
        reason
    });

    return getEffectiveUserSubscription(userId, { persistExpiry: false });
}

async function adminManageUserSubscription({
    targetUserId,
    adminUserId,
    action,
    planTier = 'pro',
    billingCycle = 'monthly',
    durationDays = null,
    reason = ''
}) {
    const targetUser = await User.findById(targetUserId);
    if (!targetUser) {
        const err = new Error('Target user not found');
        err.statusCode = 404;
        throw err;
    }

    const normalizedAction = String(action || '').toUpperCase();
    const now = new Date();
    const previousTier = targetUser.planTier || 'free';

    if (normalizedAction === 'REVOKE') {
        const freePlan = await Plan.findOne({ slug: 'free' }).lean();
        await User.updateOne(
            { _id: targetUser._id },
            {
                $set: {
                    planTier: 'free',
                    planId: freePlan ? freePlan._id : null,
                    subscriptionStatus: 'cancelled',
                    billingCycle: null,
                    subscriptionEndDate: now,
                    cancelAtPeriodEnd: false,
                    cancelledAt: now,
                    isCompanyAccount: false
                }
            }
        );

        await SubscriptionAudit.create({
            userId: targetUser._id,
            action: 'ADMIN_REVOKED',
            previousPlanTier: previousTier,
            newPlanTier: 'free',
            billingCycle: targetUser.billingCycle || null,
            periodStart: targetUser.subscriptionStartDate,
            periodEnd: now,
            source: 'ADMIN_GRANTED',
            performedBy: adminUserId,
            reason: reason || 'Revoked by SuperAdmin'
        });

        return getEffectiveUserSubscription(targetUser._id, { persistExpiry: false });
    }

    if (!['pro', 'enterprise'].includes(planTier)) {
        const err = new Error('planTier must be pro or enterprise for grant/extend');
        err.statusCode = 400;
        throw err;
    }

    const planDoc = await getPlanDocumentByTier(planTier);
    const currentEnd = targetUser.subscriptionEndDate ? new Date(targetUser.subscriptionEndDate) : null;
    const isCurrentlyActive =
        targetUser.planTier !== 'free' &&
        currentEnd &&
        currentEnd.getTime() > now.getTime();

    const baseDate = normalizedAction === 'EXTEND' && isCurrentlyActive ? currentEnd : now;
    let newEnd;
    if (durationDays && Number(durationDays) > 0) {
        newEnd = new Date(baseDate.getTime() + Number(durationDays) * 24 * 60 * 60 * 1000);
    } else {
        newEnd = addBillingPeriod(baseDate, billingCycle === 'yearly' ? 'yearly' : 'monthly');
    }

    const newStart = (normalizedAction === 'EXTEND' && isCurrentlyActive && targetUser.subscriptionStartDate)
        ? new Date(targetUser.subscriptionStartDate)
        : now;

    await User.updateOne(
        { _id: targetUser._id },
        {
            $set: {
                planTier,
                planId: planDoc._id || null,
                subscriptionStatus: 'active',
                billingCycle: billingCycle || 'monthly',
                subscriptionStartDate: newStart,
                subscriptionEndDate: newEnd,
                cancelAtPeriodEnd: false,
                cancelledAt: null
            }
        }
    );

    await SubscriptionAudit.create({
        userId: targetUser._id,
        action: normalizedAction === 'EXTEND' ? 'ADMIN_EXTENDED' : 'ADMIN_GRANTED',
        previousPlanTier: previousTier,
        newPlanTier: planTier,
        billingCycle: billingCycle || 'monthly',
        periodStart: newStart,
        periodEnd: newEnd,
        source: 'ADMIN_GRANTED',
        performedBy: adminUserId,
        reason: reason || `Manually ${normalizedAction.toLowerCase()} by SuperAdmin`
    });

    return getEffectiveUserSubscription(targetUser._id, { persistExpiry: false });
}

async function grantCompanyUnlimitedAccount({
    email,
    name = '',
    password = '',
    planTier = 'enterprise',
    companyNote = '',
    adminUserId = null
}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) {
        const err = new Error('Account email is required.');
        err.statusCode = 400;
        throw err;
    }

    const resolvedTier = ['pro', 'enterprise'].includes(String(planTier || '').toLowerCase())
        ? String(planTier).toLowerCase()
        : 'enterprise';
    const planDoc = await getPlanDocumentByTier(resolvedTier);
    const now = new Date();
    const note = String(companyNote || '').trim();

    let user = await User.findOne({ email: cleanEmail });
    let created = false;
    const previousTier = user?.planTier || 'free';

    if (!user) {
        const cleanName = String(name || '').trim();
        const rawPassword = String(password || '');
        if (!cleanName || rawPassword.length < 6) {
            const err = new Error(
                'No existing account found with this email. Provide Name and Password (min 6 characters) to create a new company account.'
            );
            err.statusCode = 404;
            err.code = 'COMPANY_USER_DETAILS_REQUIRED';
            throw err;
        }

        user = await User.create({
            name: cleanName,
            email: cleanEmail,
            password: rawPassword,
            role: 'user',
            planTier: resolvedTier,
            planId: planDoc._id || null,
            subscriptionStatus: 'active',
            billingCycle: 'custom',
            subscriptionStartDate: now,
            subscriptionEndDate: null,
            cancelAtPeriodEnd: false,
            isCompanyAccount: true,
            companyNote: note || 'Company Internal Account'
        });
        created = true;
    } else {
        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    planTier: resolvedTier,
                    planId: planDoc._id || null,
                    subscriptionStatus: 'active',
                    billingCycle: 'custom',
                    subscriptionStartDate: user.subscriptionStartDate || now,
                    subscriptionEndDate: null,
                    cancelAtPeriodEnd: false,
                    cancelledAt: null,
                    isCompanyAccount: true,
                    ...(note ? { companyNote: note } : {})
                }
            }
        );
    }

    await SubscriptionAudit.create({
        userId: user._id,
        action: 'ADMIN_GRANTED',
        previousPlanTier: created ? 'free' : previousTier,
        newPlanTier: resolvedTier,
        billingCycle: 'custom',
        periodStart: now,
        periodEnd: null,
        source: 'ADMIN_GRANTED',
        performedBy: adminUserId,
        reason: note
            ? `[Company Unlimited] ${note}`
            : '[Company Unlimited] Internal company account granted unlimited quizzes (no expiry)'
    });

    const refreshed = await User.findById(user._id).select('-password -securityAnswer').lean();
    const subscription = await getEffectiveUserSubscription(refreshed, { persistExpiry: false });
    return {
        created,
        user: refreshed,
        subscription
    };
}

async function revokeCompanyUnlimitedAccount({
    targetUserId,
    adminUserId = null,
    reason = 'Company unlimited access revoked by SuperAdmin'
}) {
    const subscription = await adminManageUserSubscription({
        targetUserId,
        adminUserId,
        action: 'REVOKE',
        reason
    });
    return subscription;
}

module.exports = {
    FULFILLMENT_LEASE_MS,
    addBillingPeriod,
    ensureCanonicalPlans,
    getPlanDocumentByTier,
    getEffectiveUserSubscription,
    buildAuthUserPayload,
    fulfillVerifiedPayment,
    cancelUserSubscriptionAtPeriodEnd,
    adminManageUserSubscription,
    grantCompanyUnlimitedAccount,
    revokeCompanyUnlimitedAccount
};
