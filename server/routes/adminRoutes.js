const express = require('express');
const router = express.Router();
const {
    getAdminOverviewStats,
    getHostsList,
    getQuizzesList,
    getSessionsList,
    getResultsList,
    getPlans,
    createPlan,
    updatePlan,
    deletePlan,
    getFaqs,
    createFaq,
    updateFaq,
    deleteFaq,
    getPaymentsList,
    reconcileAdminPayment,
    manageUserSubscription,
    getUserSubscriptionAudit,
    getCompanyAccounts,
    addCompanyAccount,
    removeCompanyAccount
} = require('../controllers/adminController');
const { protect, superAdminOnly } = require('../middleware/authMiddleware');

// Super Admin endpoints require valid authentication and superadmin role
router.use(protect, superAdminOnly);

// Super Admin Overview
router.get('/stats', getAdminOverviewStats);

// Company Unlimited Internal Accounts
router.get('/company-accounts', getCompanyAccounts);
router.post('/company-accounts', addCompanyAccount);
router.delete('/company-accounts/:userId', removeCompanyAccount);

// Database collections read routes
router.get('/hosts', getHostsList);
router.get('/quizzes', getQuizzesList);
router.get('/sessions', getSessionsList);
router.get('/results', getResultsList);

// Payments & Subscription Management
router.get('/payments', getPaymentsList);
router.post('/payments/:orderId/reconcile', reconcileAdminPayment);
router.post('/subscriptions/:userId', manageUserSubscription);
router.get('/subscriptions/:userId/audit', getUserSubscriptionAudit);

// Subscription Plans CRUD
router.get('/plans', getPlans);
router.post('/plans', createPlan);
router.put('/plans/:id', updatePlan);
router.delete('/plans/:id', deletePlan);

// FAQs CRUD
router.get('/faqs', getFaqs);
router.post('/faqs', createFaq);
router.put('/faqs/:id', updateFaq);
router.delete('/faqs/:id', deleteFaq);

module.exports = router;
