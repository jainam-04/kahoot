const User = require('../models/User');
const Quiz = require('../models/Quiz');
const GameSession = require('../models/GameSession');
const Result = require('../models/Result');
const Plan = require('../models/Plan');
const FAQ = require('../models/FAQ');
const Payment = require('../models/Payment');
const SubscriptionAudit = require('../models/SubscriptionAudit');
const subscriptionService = require('../services/subscriptionService');
const paymentService = require('../services/paymentService');
const { getCashfreeConfig } = require('../config/cashfreeConfig');

// @desc    Get complete Super Admin dashboard overview stats
// @route   GET /api/admin/stats
// @access  Public (or Admin protected)
exports.getAdminOverviewStats = async (req, res) => {
    try {
        const [
            usersCount,
            quizzesCount,
            sessionsCount,
            resultsCount,
            plansCount,
            faqsCount
        ] = await Promise.all([
            User.countDocuments(),
            Quiz.countDocuments(),
            GameSession.countDocuments(),
            Result.countDocuments(),
            Plan.countDocuments(),
            FAQ.countDocuments()
        ]);

        // Category breakdown from Quizzes
        const categoryStats = await Quiz.aggregate([
            { $group: { _id: '$category', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);

        // Game sessions breakdown by status
        const sessionStatusStats = await GameSession.aggregate([
            { $group: { _id: '$status', count: { $sum: 1 } } }
        ]);

        // Recent users/hosts
        const recentHosts = await User.find({}, '-password -securityAnswer')
            .sort({ createdAt: -1 })
            .limit(5);

        // Recent game sessions
        const recentSessions = await GameSession.find({})
            .populate('quizId', 'title category')
            .populate('hostId', 'name email')
            .sort({ createdAt: -1 })
            .limit(5);

        // Total participants across all results
        const totalParticipantsAgg = await Result.aggregate([
            { $project: { playerCount: { $size: { $ifNull: ["$players", []] } } } },
            { $group: { _id: null, total: { $sum: "$playerCount" } } }
        ]);
        const totalParticipants = totalParticipantsAgg[0]?.total || 0;

        res.status(200).json({
            success: true,
            data: {
                totalUsers: usersCount,
                totalQuizzes: quizzesCount,
                totalSessions: sessionsCount,
                totalResults: resultsCount,
                totalPlans: plansCount,
                totalFaqs: faqsCount,
                totalParticipants,
                categoryStats,
                sessionStatusStats,
                recentHosts,
                recentSessions
            }
        });
    } catch (error) {
        console.error('Error fetching admin overview stats:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch admin overview statistics',
            error: error.message
        });
    }
};

// @desc    Get list of hosts/users with search & pagination
// @route   GET /api/admin/hosts
// @access  Public (or Admin)
exports.getHostsList = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const search = req.query.search || '';
        const skip = (page - 1) * limit;

        const query = search ? {
            $or: [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ]
        } : {};

        const total = await User.countDocuments(query);
        const users = await User.find(query, '-password -securityAnswer')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        // Populate quiz and session counts for each user
        const usersWithStats = await Promise.all(users.map(async (u) => {
            const quizCount = await Quiz.countDocuments({ createdBy: u._id });
            const sessionCount = await GameSession.countDocuments({ hostId: u._id });
            return {
                ...u,
                quizCount,
                sessionCount
            };
        }));

        res.status(200).json({
            success: true,
            count: usersWithStats.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: usersWithStats
        });
    } catch (error) {
        console.error('Error fetching hosts list:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch hosts list',
            error: error.message
        });
    }
};

// @desc    Get list of quizzes with host info
// @route   GET /api/admin/quizzes
// @access  Public (or Admin)
exports.getQuizzesList = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const search = req.query.search || '';
        const category = req.query.category || '';
        const skip = (page - 1) * limit;

        const query = {};
        if (search) {
            query.title = { $regex: search, $options: 'i' };
        }
        if (category) {
            query.category = category.toLowerCase();
        }

        const total = await Quiz.countDocuments(query);
        const quizzes = await Quiz.find(query)
            .populate('createdBy', 'name email')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const formattedQuizzes = quizzes.map(q => ({
            _id: q._id,
            title: q.title,
            category: q.category,
            questionsCount: q.questions ? q.questions.length : 0,
            createdBy: q.createdBy ? {
                _id: q.createdBy._id,
                name: q.createdBy.name,
                email: q.createdBy.email
            } : null,
            isActive: q.isActive,
            createdAt: q.createdAt
        }));

        res.status(200).json({
            success: true,
            count: formattedQuizzes.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: formattedQuizzes
        });
    } catch (error) {
        console.error('Error fetching quizzes list:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch quizzes list',
            error: error.message
        });
    }
};

// @desc    Get list of game sessions
// @route   GET /api/admin/sessions
// @access  Public (or Admin)
exports.getSessionsList = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const status = req.query.status || '';
        const skip = (page - 1) * limit;

        const query = status ? { status } : {};

        const total = await GameSession.countDocuments(query);
        const sessions = await GameSession.find(query)
            .populate('quizId', 'title category')
            .populate('hostId', 'name email')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const formattedSessions = sessions.map(s => ({
            _id: s._id,
            pin: s.pin,
            status: s.status,
            quizTitle: s.quizId ? s.quizId.title : 'Unknown Quiz',
            quizCategory: s.quizId ? s.quizId.category : 'general',
            hostName: s.hostId ? s.hostId.name : 'Unknown Host',
            hostEmail: s.hostId ? s.hostId.email : '',
            playersCount: s.players ? s.players.length : 0,
            createdAt: s.createdAt
        }));

        res.status(200).json({
            success: true,
            count: formattedSessions.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: formattedSessions
        });
    } catch (error) {
        console.error('Error fetching game sessions list:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch game sessions list',
            error: error.message
        });
    }
};

// @desc    Get list of results
// @route   GET /api/admin/results
// @access  Public (or Admin)
exports.getResultsList = async (req, res) => {
    try {
        const page = parseInt(req.query.page) || 1;
        const limit = parseInt(req.query.limit) || 20;
        const skip = (page - 1) * limit;

        const total = await Result.countDocuments();
        const results = await Result.find({})
            .populate('quizId', 'title category')
            .populate('hostId', 'name email')
            .sort({ playedAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const formattedResults = results.map(r => ({
            _id: r._id,
            quizTitle: r.quizTitle || (r.quizId ? r.quizId.title : 'Quiz'),
            hostName: r.hostId ? r.hostId.name : 'Host',
            hostEmail: r.hostId ? r.hostId.email : '',
            winner: r.winner || 'N/A',
            playersCount: r.players ? r.players.length : 0,
            totalQuestions: r.totalQuestions || 0,
            playedAt: r.playedAt || r.createdAt
        }));

        res.status(200).json({
            success: true,
            count: formattedResults.length,
            total,
            page,
            pages: Math.ceil(total / limit),
            data: formattedResults
        });
    } catch (error) {
        console.error('Error fetching results list:', error);
        res.status(500).json({
            success: false,
            message: 'Failed to fetch game results list',
            error: error.message
        });
    }
};

// @desc    Manage Plans (CRUD)
// @route   GET, POST, PUT, DELETE /api/admin/plans
exports.getPlans = async (req, res) => {
    try {
        await subscriptionService.ensureCanonicalPlans();
        const plans = await Plan.find().sort({ displayOrder: 1, createdAt: -1 });
        res.status(200).json({ success: true, data: plans });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.createPlan = async (req, res) => {
    try {
        const plan = await Plan.create(req.body);
        res.status(201).json({ success: true, data: plan });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.updatePlan = async (req, res) => {
    try {
        const plan = await Plan.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });
        res.status(200).json({ success: true, data: plan });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.deletePlan = async (req, res) => {
    try {
        const plan = await Plan.findByIdAndDelete(req.params.id);
        if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });
        res.status(200).json({ success: true, message: 'Plan deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Manage FAQs (CRUD)
// @route   GET, POST, PUT, DELETE /api/admin/faqs
exports.getFaqs = async (req, res) => {
    try {
        const faqs = await FAQ.find().sort({ displayOrder: 1, createdAt: -1 });
        res.status(200).json({ success: true, data: faqs });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

exports.createFaq = async (req, res) => {
    try {
        const faq = await FAQ.create(req.body);
        res.status(201).json({ success: true, data: faq });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.updateFaq = async (req, res) => {
    try {
        const faq = await FAQ.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!faq) return res.status(404).json({ success: false, message: 'FAQ not found' });
        res.status(200).json({ success: true, data: faq });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

exports.deleteFaq = async (req, res) => {
    try {
        const faq = await FAQ.findByIdAndDelete(req.params.id);
        if (!faq) return res.status(404).json({ success: false, message: 'FAQ not found' });
        res.status(200).json({ success: true, message: 'FAQ deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Get payment transactions for SuperAdmin review
// @route   GET /api/admin/payments
exports.getPaymentsList = async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
        const skip = (page - 1) * limit;
        const status = String(req.query.status || '').trim().toUpperCase();
        const environment = String(req.query.environment || '').trim().toUpperCase();
        const search = String(req.query.search || '').trim();

        const cfg = getCashfreeConfig();
        const query = {};
        if (status) query.status = status;
        if (environment) {
            query.gatewayEnvironment = environment;
        } else {
            query.gatewayEnvironment = cfg.appEnv === 'production'
                ? { $in: ['PRODUCTION', 'INTERNAL'] }
                : { $in: ['SANDBOX', 'INTERNAL'] };
        }
        if (search) {
            query.$or = [
                { orderId: { $regex: search, $options: 'i' } },
                { cfOrderId: { $regex: search, $options: 'i' } },
                { cfPaymentId: { $regex: search, $options: 'i' } },
                { customerEmail: { $regex: search, $options: 'i' } },
                { customerName: { $regex: search, $options: 'i' } }
            ];
        }

        const [total, payments] = await Promise.all([
            Payment.countDocuments(query),
            Payment.find(query)
                .populate('userId', 'name email planTier subscriptionStatus subscriptionEndDate')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .lean()
        ]);

        res.status(200).json({
            success: true,
            count: payments.length,
            total,
            page,
            pages: Math.max(1, Math.ceil(total / limit)),
            gatewayEnvironment: cfg.gatewayEnvironment,
            data: payments
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Force reconcile a specific Cashfree payment order
// @route   POST /api/admin/payments/:orderId/reconcile
exports.reconcileAdminPayment = async (req, res) => {
    try {
        const result = await paymentService.verifyAndSyncPaymentOrder({
            orderId: req.params.orderId,
            requesterUser: req.user
        });
        res.status(200).json({
            success: true,
            message: 'Payment reconciled with Cashfree.',
            payment: result.payment
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'RECONCILE_FAILED',
            message: error.message
        });
    }
};

// @desc    Manually grant, extend, or revoke a user's subscription (no fake Cashfree records)
// @route   POST /api/admin/subscriptions/:userId
exports.manageUserSubscription = async (req, res) => {
    try {
        const { action, planTier, billingCycle, durationDays, reason } = req.body || {};
        if (!action) {
            return res.status(400).json({
                success: false,
                message: 'Action is required (GRANT, EXTEND, or REVOKE).'
            });
        }

        const subscription = await subscriptionService.adminManageUserSubscription({
            targetUserId: req.params.userId,
            adminUserId: req.user._id,
            action,
            planTier: planTier || 'pro',
            billingCycle: billingCycle || 'monthly',
            durationDays: durationDays ? Number(durationDays) : null,
            reason: String(reason || '').trim()
        });

        res.status(200).json({
            success: true,
            message: `Subscription ${String(action).toLowerCase()} completed successfully.`,
            subscription
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};

// @desc    Get subscription audit trail for a user
// @route   GET /api/admin/subscriptions/:userId/audit
exports.getUserSubscriptionAudit = async (req, res) => {
    try {
        const logs = await SubscriptionAudit.find({ userId: req.params.userId })
            .populate('performedBy', 'name email')
            .sort({ createdAt: -1 })
            .limit(50)
            .lean();

        res.status(200).json({
            success: true,
            data: logs
        });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
};

// @desc    Get all internal company accounts with unlimited quiz privileges
// @route   GET /api/admin/company-accounts
exports.getCompanyAccounts = async (req, res) => {
    try {
        const companyUsers = await User.find({ isCompanyAccount: true }, '-password -securityAnswer')
            .sort({ updatedAt: -1, createdAt: -1 })
            .lean();

        const data = await Promise.all(companyUsers.map(async (u) => {
            const [quizCount, sessionCount] = await Promise.all([
                Quiz.countDocuments({ createdBy: u._id }),
                GameSession.countDocuments({ hostId: u._id })
            ]);
            return {
                ...u,
                quizCount,
                sessionCount
            };
        }));

        res.status(200).json({
            success: true,
            count: data.length,
            data
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: error.message
        });
    }
};

// @desc    Create or promote an internal company account to unlimited quizzes (no expiry)
// @route   POST /api/admin/company-accounts
exports.addCompanyAccount = async (req, res) => {
    try {
        const { email, name, password, planTier, companyNote } = req.body || {};
        const result = await subscriptionService.grantCompanyUnlimitedAccount({
            email,
            name,
            password,
            planTier: planTier || 'enterprise',
            companyNote,
            adminUserId: req.user._id
        });

        res.status(result.created ? 201 : 200).json({
            success: true,
            created: result.created,
            message: result.created
                ? 'Company unlimited account created successfully.'
                : 'Existing account promoted to Company Unlimited successfully.',
            user: result.user,
            subscription: result.subscription
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            code: error.code || 'COMPANY_ACCOUNT_ERROR',
            message: error.message
        });
    }
};

// @desc    Revoke company unlimited privileges from an account (keeps quizzes & results)
// @route   DELETE /api/admin/company-accounts/:userId
exports.removeCompanyAccount = async (req, res) => {
    try {
        const reason = String(req.body?.reason || 'Company unlimited access revoked by SuperAdmin').trim();
        const subscription = await subscriptionService.revokeCompanyUnlimitedAccount({
            targetUserId: req.params.userId,
            adminUserId: req.user._id,
            reason
        });

        res.status(200).json({
            success: true,
            message: 'Company unlimited access revoked. Quizzes and match history preserved.',
            subscription
        });
    } catch (error) {
        res.status(error.statusCode || 500).json({
            success: false,
            message: error.message
        });
    }
};
