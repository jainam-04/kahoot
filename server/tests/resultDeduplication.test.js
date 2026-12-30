const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

const User = require('../models/User');
const Quiz = require('../models/Quiz');
const GameSession = require('../models/GameSession');
const Result = require('../models/Result');
const resultController = require('../controllers/resultController');
const { deduplicateStoredResults } = require('../scripts/deduplicateResults');

function createMockRes() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        }
    };
}

test('Result creation concurrency, getMyResults dedup, and cleanup script', async (t) => {
    const dbPath = path.join(__dirname, '..', '.mms-tmp', `results-${process.pid}-${Date.now()}`);
    fs.mkdirSync(dbPath, { recursive: true });
    const mongod = await MongoMemoryServer.create({
        instance: {
            launchTimeout: 60000,
            dbPath
        }
    });
    await mongoose.connect(mongod.getUri());
    await Result.syncIndexes();

    t.after(async () => {
        await mongoose.disconnect();
        await mongod.stop();
        fs.rmSync(dbPath, { recursive: true, force: true });
    });

    const host = await User.create({
        name: 'Host User',
        email: 'result-host@test.com',
        password: 'password123'
    });

    const quiz = await Quiz.create({
        title: 'AIML_Easy',
        createdBy: host._id,
        questions: [{ questionText: 'Q1?', options: ['A', 'B', 'C', 'D'], correctAnswer: 0 }]
    });

    await t.test('Concurrent createResultDocFromGameSession calls create only 1 Result document', async () => {
        const session = await GameSession.create({
            pin: '112233',
            quizId: quiz._id,
            hostId: host._id,
            status: 'finished',
            players: [
                {
                    name: 'Atharva',
                    fullName: 'Atharva Pawar',
                    totalScore: 23709,
                    answers: [{ questionIndex: 0, answerIndex: 0, isCorrect: true, timeTaken: 1.2, score: 1000 }]
                }
            ]
        });

        const results = await Promise.all(
            Array.from({ length: 6 }, () => resultController.createResultDocFromGameSession(session))
        );

        assert.equal(results.length, 6);
        const ids = new Set(results.map((r) => String(r._id)));
        assert.equal(ids.size, 1);

        const countInDb = await Result.countDocuments({ sessionId: session._id });
        assert.equal(countInDb, 1);
    });

    await t.test('getMyResults skips active in-progress sessions and auto-saves finished sessions once', async () => {
        const activeSession = await GameSession.create({
            pin: '445566',
            quizId: quiz._id,
            hostId: host._id,
            status: 'active',
            players: [
                {
                    name: 'InProgressPlayer',
                    totalScore: 900,
                    answers: [{ questionIndex: 0, answerIndex: 0, isCorrect: true, timeTaken: 2.0, score: 900 }]
                }
            ]
        });

        const finishedSession = await GameSession.create({
            pin: '778899',
            quizId: quiz._id,
            hostId: host._id,
            status: 'finished',
            players: [
                {
                    name: 'FinishedPlayer',
                    totalScore: 1500,
                    answers: [{ questionIndex: 0, answerIndex: 0, isCorrect: true, timeTaken: 1.0, score: 1500 }]
                }
            ]
        });

        const res1 = createMockRes();
        const res2 = createMockRes();
        await Promise.all([
            resultController.getMyResults({ user: { id: String(host._id) } }, res1),
            resultController.getMyResults({ user: { id: String(host._id) } }, res2)
        ]);

        assert.equal(res1.statusCode, 200);
        assert.equal(res2.statusCode, 200);

        const activeCount = await Result.countDocuments({ sessionId: activeSession._id });
        assert.equal(activeCount, 0);

        const finishedCount = await Result.countDocuments({ sessionId: finishedSession._id });
        assert.equal(finishedCount, 1);
    });

    await t.test('deduplicateStoredResults merges mobile numbers, deletes legacy dupes, and syncs unique index', async () => {
        const legacySessionId = new mongoose.Types.ObjectId();

        // Drop unique index temporarily to simulate legacy duplicate documents in production
        await Result.collection.dropIndex('uniq_result_session_id');

        await Result.collection.insertMany([
            {
                sessionId: legacySessionId,
                quizId: quiz._id,
                hostId: host._id,
                quizTitle: 'AIML_Easy',
                players: [{ name: 'Atharva', fullName: 'Atharva Pawar', totalScore: 23709, mobileNumber: '' }],
                winner: 'Atharva Pawar',
                totalQuestions: 1,
                playedAt: new Date()
            },
            {
                sessionId: legacySessionId,
                quizId: quiz._id,
                hostId: host._id,
                quizTitle: 'AIML_Easy',
                players: [{ name: 'Atharva', fullName: 'Atharva Pawar', totalScore: 23709, mobileNumber: '9876543210' }],
                winner: 'Atharva Pawar',
                totalQuestions: 1,
                playedAt: new Date()
            }
        ]);

        const mockReadRes = createMockRes();
        await resultController.getMyResults({ user: { id: String(host._id) } }, mockReadRes);
        const returnedForLegacy = mockReadRes.body.results.filter((r) => String(r.sessionId) === String(legacySessionId));
        assert.equal(returnedForLegacy.length, 1);

        const cleanupSummary = await deduplicateStoredResults({ apply: true });
        assert.equal(cleanupSummary.duplicateGroups, 1);
        assert.equal(cleanupSummary.duplicatesRemoved, 1);

        const remaining = await Result.find({ sessionId: legacySessionId });
        assert.equal(remaining.length, 1);
        assert.equal(remaining[0].players[0].mobileNumber, '9876543210');
    });
});
