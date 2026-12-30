const express = require('express');
const router = express.Router();
const {
    createQuiz,
    listQuizzes,
    getQuiz,
    deleteQuiz,
    getMyQuizzes,
    updateQuiz,
    toggleQuizStatus,
    generateAIQuestions
} = require('../controllers/quizController');
const { protect } = require('../middleware/authMiddleware');
const {
    enforceQuizCreationLimit,
    enforceAiGenerationAccess,
    enforceCustomBrandingOnQuiz
} = require('../middleware/planLimits');

router.get('/list', listQuizzes);
router.get('/user/myquizzes', protect, getMyQuizzes);
router.post('/generate-ai', protect, enforceAiGenerationAccess, generateAIQuestions);
router.get('/:id', getQuiz);
router.post('/create', protect, enforceQuizCreationLimit, enforceCustomBrandingOnQuiz, createQuiz);
router.put('/:id', protect, enforceCustomBrandingOnQuiz, updateQuiz);
router.patch('/:id/status', protect, toggleQuizStatus);
router.delete('/:id', protect, deleteQuiz);

module.exports = router;