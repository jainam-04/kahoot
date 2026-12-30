const express = require('express');
const router = express.Router();
const { protect } = require('../middleware/authMiddleware');
const {
    getConfigStatus,
    createOrder,
    verifyPayment,
    getMySubscription,
    getBillingHistory,
    cancelSubscription
} = require('../controllers/paymentController');

router.get('/config-status', getConfigStatus);
router.post('/create-order', protect, createOrder);
router.get('/verify/:orderId', protect, verifyPayment);
router.get('/my-subscription', protect, getMySubscription);
router.get('/history', protect, getBillingHistory);
router.post('/cancel', protect, cancelSubscription);

module.exports = router;
