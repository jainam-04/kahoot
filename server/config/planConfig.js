/**
 * Canonical Plan Configuration & Entitlement Helpers
 *
 * All pricing and limits are stored in MongoDB `Plan` documents and editable
 * via SuperAdmin Panel (/api/admin/plans). These defaults act as the initial
 * seed and safe fallback when the DB has not yet been seeded or migrated.
 *
 * Note: `null` for numeric quotas (maxQuizzes, maxPlayersPerGame) explicitly means Unlimited.
 */

const parseNullableInt = (val, fallback) => {
    if (val === undefined || val === null || val === '') return fallback;
    if (String(val).toLowerCase() === 'unlimited' || String(val).toLowerCase() === 'null') return null;
    const parsed = Number(val);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback;
};

const parseNonNegNumber = (val, fallback) => {
    if (val === undefined || val === null || val === '') return fallback;
    const parsed = Number(val);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
};

const FREE_MAX_QUIZZES = parseNullableInt(process.env.PLAN_FREE_MAX_QUIZZES, 5);
const FREE_MAX_PLAYERS = parseNullableInt(process.env.PLAN_FREE_MAX_PLAYERS, 20);
const PRO_MONTHLY_PRICE = parseNonNegNumber(process.env.PLAN_PRO_MONTHLY_PRICE, 499);
const PRO_YEARLY_PRICE = parseNonNegNumber(process.env.PLAN_PRO_YEARLY_PRICE, 4790);
const PRO_MAX_QUIZZES = parseNullableInt(process.env.PLAN_PRO_MAX_QUIZZES, null);
const PRO_MAX_PLAYERS = parseNullableInt(process.env.PLAN_PRO_MAX_PLAYERS, null);

const CANONICAL_PLANS = [
    {
        slug: 'free',
        name: 'Free',
        subtitle: 'Starter',
        price: 0,
        monthlyPrice: 0,
        yearlyPrice: 0,
        billingCycle: 'monthly',
        description: 'Essential tools for casual quiz hosting, students, and small trivia sessions.',
        limits: {
            maxQuizzes: FREE_MAX_QUIZZES,
            maxPlayersPerGame: FREE_MAX_PLAYERS,
            aiGenerationEnabled: false,
            advancedExportsEnabled: false,
            customBrandingEnabled: false,
            questionBankEnabled: false,
            apiAccessEnabled: false
        },
        features: [
            `Up to ${FREE_MAX_QUIZZES ?? 'Unlimited'} active quizzes`,
            `Up to ${FREE_MAX_PLAYERS ?? 'Unlimited'} live participants`,
            'Real-time leaderboard',
            'Basic accuracy summary'
        ],
        highlighted: false,
        buttonText: 'Get Started Free',
        buttonColor: 'secondary',
        displayOrder: 1,
        isActive: true
    },
    {
        slug: 'pro',
        name: 'Gubbi Pro',
        subtitle: 'Educator & Host',
        price: PRO_MONTHLY_PRICE,
        monthlyPrice: PRO_MONTHLY_PRICE,
        yearlyPrice: PRO_YEARLY_PRICE,
        billingCycle: 'monthly',
        description: 'Ideal for teachers, coaching institutes, trainers, and high-frequency quizmasters.',
        limits: {
            maxQuizzes: PRO_MAX_QUIZZES,
            maxPlayersPerGame: PRO_MAX_PLAYERS,
            aiGenerationEnabled: true,
            advancedExportsEnabled: true,
            customBrandingEnabled: true,
            questionBankEnabled: true,
            apiAccessEnabled: false
        },
        features: [
            PRO_MAX_QUIZZES === null ? 'Unlimited quiz creation' : `Up to ${PRO_MAX_QUIZZES} quizzes`,
            PRO_MAX_PLAYERS === null ? 'Unlimited live participants' : `Up to ${PRO_MAX_PLAYERS} live participants`,
            'Advanced PDF, Excel, Word & CSV exports',
            'AI Quiz Generator & Question Bank',
            'Custom branding & quiz backgrounds',
            'Priority email support'
        ],
        highlighted: true,
        buttonText: 'Upgrade to Pro',
        buttonColor: 'primary',
        displayOrder: 2,
        isActive: true
    },
    {
        slug: 'enterprise',
        name: 'Enterprise',
        subtitle: 'Organization',
        price: 0,
        monthlyPrice: null,
        yearlyPrice: null,
        billingCycle: 'custom',
        description: 'Tailored infrastructure for universities, institutions, and large-scale organizations.',
        limits: {
            maxQuizzes: null,
            maxPlayersPerGame: null,
            aiGenerationEnabled: true,
            advancedExportsEnabled: true,
            customBrandingEnabled: true,
            questionBankEnabled: true,
            apiAccessEnabled: true
        },
        features: [
            'Everything in Pro Plan',
            'Multi-teacher account management',
            'REST API access & custom webhooks',
            'Dedicated success manager & SLA'
        ],
        highlighted: false,
        buttonText: 'Contact Sales',
        buttonColor: 'accent',
        displayOrder: 3,
        isActive: true
    }
];

function getDefaultPlanBySlug(slug = 'free') {
    const normalized = String(slug || 'free').toLowerCase();
    return CANONICAL_PLANS.find(p => p.slug === normalized) || CANONICAL_PLANS[0];
}

function normalizePlanSlug(planOrSlug) {
    if (!planOrSlug) return 'free';
    if (typeof planOrSlug === 'string') {
        const lower = planOrSlug.toLowerCase();
        if (lower.includes('enterprise')) return 'enterprise';
        if (lower.includes('pro')) return 'pro';
        return 'free';
    }
    if (planOrSlug.slug) return String(planOrSlug.slug).toLowerCase();
    return normalizePlanSlug(planOrSlug.name);
}

function resolvePlanLimits(planDoc, fallbackTier = 'free') {
    const fallback = getDefaultPlanBySlug(fallbackTier);
    const rawLimits = planDoc?.limits || {};
    return {
        maxQuizzes: rawLimits.maxQuizzes !== undefined ? rawLimits.maxQuizzes : fallback.limits.maxQuizzes,
        maxPlayersPerGame: rawLimits.maxPlayersPerGame !== undefined ? rawLimits.maxPlayersPerGame : fallback.limits.maxPlayersPerGame,
        aiGenerationEnabled: rawLimits.aiGenerationEnabled !== undefined ? Boolean(rawLimits.aiGenerationEnabled) : fallback.limits.aiGenerationEnabled,
        advancedExportsEnabled: rawLimits.advancedExportsEnabled !== undefined ? Boolean(rawLimits.advancedExportsEnabled) : fallback.limits.advancedExportsEnabled,
        customBrandingEnabled: rawLimits.customBrandingEnabled !== undefined ? Boolean(rawLimits.customBrandingEnabled) : fallback.limits.customBrandingEnabled,
        questionBankEnabled: rawLimits.questionBankEnabled !== undefined ? Boolean(rawLimits.questionBankEnabled) : fallback.limits.questionBankEnabled,
        apiAccessEnabled: rawLimits.apiAccessEnabled !== undefined ? Boolean(rawLimits.apiAccessEnabled) : fallback.limits.apiAccessEnabled
    };
}

function getPlanPriceRupees(planDoc, billingCycle = 'monthly') {
    if (!planDoc) return null;
    if (billingCycle === 'yearly') {
        if (typeof planDoc.yearlyPrice === 'number' && Number.isFinite(planDoc.yearlyPrice)) {
            return planDoc.yearlyPrice;
        }
        return null;
    }
    if (typeof planDoc.monthlyPrice === 'number' && Number.isFinite(planDoc.monthlyPrice)) {
        return planDoc.monthlyPrice;
    }
    if (typeof planDoc.price === 'number' && Number.isFinite(planDoc.price) && normalizePlanSlug(planDoc) !== 'enterprise') {
        return planDoc.price;
    }
    return null;
}

module.exports = {
    CANONICAL_PLANS,
    getDefaultPlanBySlug,
    normalizePlanSlug,
    resolvePlanLimits,
    getPlanPriceRupees
};
