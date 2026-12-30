const Quiz = require('../models/Quiz');
const subscriptionService = require('../services/subscriptionService');

async function attachEffectiveSubscription(req, res, next) {
    try {
        if (!req.user) {
            return res.status(401).json({ success: false, message: 'Not authorized.' });
        }
        req.subscription = await subscriptionService.getEffectiveUserSubscription(req.user, {
            persistExpiry: true
        });
        return next();
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
}

async function enforceQuizCreationLimit(req, res, next) {
    try {
        const sub = req.subscription || await subscriptionService.getEffectiveUserSubscription(req.user, {
            persistExpiry: true
        });
        req.subscription = sub;

        const maxQuizzes = sub.limits?.maxQuizzes;
        if (maxQuizzes === null || maxQuizzes === undefined) {
            return next();
        }

        const activeQuizCount = await Quiz.countDocuments({
            createdBy: req.user._id || req.user.id,
            isActive: true
        });

        if (activeQuizCount >= maxQuizzes) {
            return res.status(403).json({
                success: false,
                code: 'PLAN_LIMIT_REACHED',
                feature: 'quiz_creation',
                limit: maxQuizzes,
                currentCount: activeQuizCount,
                message: `You have reached your ${sub.planName} quiz limit (${maxQuizzes} quizzes). Upgrade to Pro to create unlimited quizzes.`
            });
        }

        return next();
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
}

async function enforceAiGenerationAccess(req, res, next) {
    try {
        const sub = req.subscription || await subscriptionService.getEffectiveUserSubscription(req.user, {
            persistExpiry: true
        });
        req.subscription = sub;

        if (!sub.limits?.aiGenerationEnabled) {
            return res.status(403).json({
                success: false,
                code: 'PLAN_FEATURE_RESTRICTED',
                feature: 'ai_generation',
                message: 'AI Quiz Generation is a Gubbi Pro feature. Upgrade to Pro to generate quizzes with AI.'
            });
        }

        return next();
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
}

function isNonEmptyBackground(bgValue) {
    const raw = String(bgValue || '').trim();
    if (!raw) return false;
    if (raw.startsWith('{')) {
        try {
            const parsed = JSON.parse(raw);
            const url = String(parsed?.url || parsed?.imageUrl || '').trim();
            const gradient = String(parsed?.gradient || parsed?.gradientOverlay || 'none').trim();
            return Boolean(url || (gradient && gradient !== 'none'));
        } catch {
            return true;
        }
    }
    return true;
}

function hasCustomBrandingPayload(body = {}) {
    const orgName = String(body.organizationName || '').trim();
    const quizBg = isNonEmptyBackground(body.backgroundImage);
    const hasQuestionBg = Array.isArray(body.questions) && body.questions.some(
        (q) => isNonEmptyBackground(q?.backgroundImage)
    );
    return Boolean(orgName || quizBg || hasQuestionBg);
}

async function enforceCustomBrandingOnQuiz(req, res, next) {
    try {
        if (!hasCustomBrandingPayload(req.body)) {
            return next();
        }

        const sub = req.subscription || await subscriptionService.getEffectiveUserSubscription(req.user, {
            persistExpiry: true
        });
        req.subscription = sub;

        if (sub.limits?.customBrandingEnabled) {
            return next();
        }

        // On quiz updates, allow preserving previously saved branding from before downgrade,
        // while blocking new or modified custom branding.
        if (req.method === 'PUT' && req.params?.id) {
            const existing = await Quiz.findById(req.params.id)
                .select('organizationName backgroundImage questions.backgroundImage')
                .lean();
            if (existing) {
                const sameOrg = String(req.body.organizationName || '').trim() === String(existing.organizationName || '').trim();
                const sameQuizBg = String(req.body.backgroundImage || '').trim() === String(existing.backgroundImage || '').trim();
                const existingQBgs = (existing.questions || []).map((q) => String(q?.backgroundImage || '').trim());
                const reqQBgs = Array.isArray(req.body.questions)
                    ? req.body.questions.map((q) => String(q?.backgroundImage || '').trim())
                    : [];
                const noNewQBgs = reqQBgs.every((bg, idx) => !bg || bg === (existingQBgs[idx] || ''));

                if (sameOrg && sameQuizBg && noNewQBgs) {
                    return next();
                }
            }
        }

        return res.status(403).json({
            success: false,
            code: 'PLAN_FEATURE_RESTRICTED',
            feature: 'custom_branding',
            message: 'Custom organization branding and quiz backgrounds require Gubbi Pro. Upgrade to unlock custom branding.'
        });
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
}

async function enforceAdvancedExportsAccess(req, res, next) {
    try {
        const sub = req.subscription || await subscriptionService.getEffectiveUserSubscription(req.user, {
            persistExpiry: true
        });
        req.subscription = sub;

        if (!sub.limits?.advancedExportsEnabled) {
            return res.status(403).json({
                success: false,
                code: 'PLAN_FEATURE_RESTRICTED',
                feature: 'advanced_exports',
                message: 'PDF, Excel, Word, and CSV report exports require Gubbi Pro. Upgrade to export detailed reports.'
            });
        }

        return next();
    } catch (err) {
        return res.status(500).json({ success: false, message: err.message });
    }
}

module.exports = {
    attachEffectiveSubscription,
    enforceQuizCreationLimit,
    enforceAiGenerationAccess,
    enforceCustomBrandingOnQuiz,
    enforceAdvancedExportsAccess,
    hasCustomBrandingPayload
};
