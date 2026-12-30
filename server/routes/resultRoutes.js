const express = require('express');
const router = express.Router();
const {
    saveResult,
    getResultBySession,
    getMyResults,
    getResultLeaderboard,
    updatePlayerMobile,
    authorizeResultExport
} = require('../controllers/resultController');
const { protect } = require('../middleware/authMiddleware');
const { enforceAdvancedExportsAccess } = require('../middleware/planLimits');

router.post('/save', protect, saveResult);
router.get('/my', protect, getMyResults);
router.get('/export-check', protect, enforceAdvancedExportsAccess, authorizeResultExport);
router.get('/:sessionId/export-check', protect, enforceAdvancedExportsAccess, authorizeResultExport);
router.get('/:sessionId/leaderboard', getResultLeaderboard);
router.get('/:sessionId', getResultBySession);
router.patch('/:sessionId/player-mobile', protect, updatePlayerMobile);

module.exports = router;