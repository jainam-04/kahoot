const GameSession = require('../models/GameSession');
const { clearActiveQuestionTimer } = require('../controllers/gameController');
const subscriptionService = require('../services/subscriptionService');

module.exports = (io) => {

    io.on('connection', (socket) => {
        console.log(`User connected: ${socket.id}`);

        // ─── HOST JOINS GAME ROOM ─────────────────
        socket.on('host-join', ({ pin, rawPin }) => {
            const roomPin = rawPin || pin;
            socket.join(roomPin);
            socket.join(`room_${roomPin}`);
            socket.data = socket.data || {};
            socket.data.pin = roomPin;
            socket.data.role = 'host';
            console.log(`Host joined room: ${roomPin} (and room_${roomPin})`);
        });

        // ─── PLAYER JOINS GAME ROOM ───────────────
        socket.on('player-join', async ({ pin, rawPin, playerName }) => {
            const roomPin = String(rawPin || (pin ? pin.toString().replace(/^room_/, '') : '')).trim();
            const cleanPlayerName = String(playerName || '').trim();

            if (cleanPlayerName && cleanPlayerName.startsWith('__LEAVE__:')) {
                socket.join(roomPin);
                socket.join(`room_${roomPin}`);
                const username = cleanPlayerName.replace('__LEAVE__:', '').trim();
                try {
                    const escName = username.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
                    const nameRegex = new RegExp('^' + escName + '$', 'i');
                    const updatedGame = await GameSession.findOneAndUpdate(
                        { pin: roomPin, status: { $in: ['waiting', 'active'] } },
                        { 
                            $pull: { 
                                players: { 
                                    $or: [
                                        { name: nameRegex },
                                        { nickname: nameRegex },
                                        { fullName: nameRegex }
                                    ] 
                                } 
                            } 
                        },
                        { new: true }
                    );
                    if (updatedGame) {
                        const totalPlayers = updatedGame.players.length;
                        const currentQIndex = updatedGame.currentQuestionIndex || 0;
                        const answeredCount = updatedGame.players.filter(p =>
                            p.answers && p.answers.some(a => a.questionIndex === currentQIndex)
                        ).length;

                        const payload = {
                            pin: updatedGame.pin,
                            players: updatedGame.players.map(p => ({ username: p.name, avatar: p.avatar, score: p.totalScore })),
                            roomStatus: updatedGame.status,
                            totalPlayers,
                            answeredCount
                        };
                        io.to(`room_${roomPin}`).emit('player_list', payload);
                        io.to(roomPin).emit('player_list', payload);
                        io.to(`room_${roomPin}`).emit('player-joined', { playerName: `__LEAVE__:${username}` });
                        io.to(roomPin).emit('player-joined', { playerName: `__LEAVE__:${username}` });
                        io.to(`room_${roomPin}`).emit('player_left', { username, totalPlayers, answeredCount });
                        io.to(roomPin).emit('player_left', { username, totalPlayers, answeredCount });
                        io.to(`room_${roomPin}`).emit('player_disconnected', { username });
                        io.to(roomPin).emit('player_disconnected', { username });

                        if (updatedGame.status === 'active') {
                            const answeredPayload = {
                                username,
                                playerName: username,
                                answeredCount,
                                totalPlayers
                            };
                            io.to(`room_${roomPin}`).emit('player_answered', answeredPayload);
                            io.to(roomPin).emit('player_answered', answeredPayload);
                            io.to(`room_${roomPin}`).emit('player-answered', answeredPayload);
                            io.to(roomPin).emit('player-answered', answeredPayload);
                        }
                    }
                } catch (err) {
                    console.error('Error removing player on leave:', err.message);
                }
                return;
            }

            // Enforce host room capacity on Socket.IO joins to prevent bypassing HTTP /game/join
            if (cleanPlayerName && cleanPlayerName.toLowerCase() !== 'host') {
                try {
                    const session = await GameSession.findOne({ pin: roomPin })
                        .select('hostId status players.name players.nickname players.fullName')
                        .lean();

                    if (session) {
                        const target = cleanPlayerName.toLowerCase();
                        const isRegisteredPlayer = Array.isArray(session.players) && session.players.some((p) => {
                            const pName = (p.name || '').trim().toLowerCase();
                            const pNick = (p.nickname || '').trim().toLowerCase();
                            const pFull = (p.fullName || '').trim().toLowerCase();
                            return pName === target || (pNick && pNick === target) || (pFull && pFull === target);
                        });

                        if (!isRegisteredPlayer && session.hostId) {
                            const hostSub = await subscriptionService.getEffectiveUserSubscription(session.hostId, { persistExpiry: true });
                            const maxPlayers = hostSub.limits?.maxPlayersPerGame;
                            const currentCount = Array.isArray(session.players) ? session.players.length : 0;

                            if (typeof maxPlayers === 'number' && currentCount >= maxPlayers) {
                                const limitPayload = {
                                    code: 'PLAN_LIMIT_REACHED',
                                    feature: 'room_capacity',
                                    limit: maxPlayers,
                                    message: `Room capacity reached (${maxPlayers} players max on host's current plan).`
                                };
                                socket.emit('join_error', limitPayload);
                                socket.emit('room_full', limitPayload);
                                return;
                            }
                        }
                    }
                } catch (err) {
                    console.warn('[Socket] Could not verify room capacity on player-join:', err.message);
                }
            }

            socket.join(roomPin);
            socket.join(`room_${roomPin}`);
            socket.data = socket.data || {};
            socket.data.pin = roomPin;
            socket.data.role = 'player';
            socket.data.name = playerName;
            socket.pin = roomPin;
            socket.playerName = playerName;
            console.log(`${playerName} joined room: ${roomPin} (and room_${roomPin})`);

            if (cleanPlayerName && cleanPlayerName.toLowerCase() !== 'host') {
                // Notify everyone in room (host + other players) player connected/reconnected
                io.to(`room_${roomPin}`).emit('player_connected', {
                    username: playerName,
                    message: `${playerName} joined the game!`
                });
                io.to(roomPin).emit('player_connected', {
                    username: playerName,
                    message: `${playerName} joined the game!`
                });
            }
        });

        // ─── PLAYER LEAVES GAME ROOM (EXPLICIT) ────
        socket.on('player-leave', async ({ pin, rawPin, playerName }) => {
            const roomPin = rawPin || (pin ? pin.toString().replace(/^room_/, '') : '');
            const username = (playerName || socket.playerName || socket.data?.name || '').toString().trim();
            if (!roomPin || !username) return;

            try {
                const escName = username.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
                const nameRegex = new RegExp('^' + escName + '$', 'i');
                const updatedGame = await GameSession.findOneAndUpdate(
                    { pin: roomPin, status: { $in: ['waiting', 'active'] } },
                    { 
                        $pull: { 
                            players: { 
                                $or: [
                                    { name: nameRegex },
                                    { nickname: nameRegex },
                                    { fullName: nameRegex }
                                ] 
                            } 
                        } 
                    },
                    { new: true }
                );
                if (updatedGame) {
                    const totalPlayers = updatedGame.players.length;
                    const currentQIndex = updatedGame.currentQuestionIndex || 0;
                    const answeredCount = updatedGame.players.filter(p =>
                        p.answers && p.answers.some(a => a.questionIndex === currentQIndex)
                    ).length;

                    const payload = {
                        pin: updatedGame.pin,
                        players: updatedGame.players.map(p => ({ username: p.name, avatar: p.avatar, score: p.totalScore })),
                        roomStatus: updatedGame.status,
                        totalPlayers,
                        answeredCount
                    };
                    io.to(`room_${roomPin}`).emit('player_list', payload);
                    io.to(roomPin).emit('player_list', payload);
                    io.to(`room_${roomPin}`).emit('player-joined', { playerName: `__LEAVE__:${username}` });
                    io.to(roomPin).emit('player-joined', { playerName: `__LEAVE__:${username}` });
                    io.to(`room_${roomPin}`).emit('player_left', { username, totalPlayers, answeredCount });
                    io.to(roomPin).emit('player_left', { username, totalPlayers, answeredCount });
                    io.to(`room_${roomPin}`).emit('player_disconnected', { username });
                    io.to(roomPin).emit('player_disconnected', { username });

                    if (updatedGame.status === 'active') {
                        const answeredPayload = {
                            username,
                            playerName: username,
                            answeredCount,
                            totalPlayers
                        };
                        io.to(`room_${roomPin}`).emit('player_answered', answeredPayload);
                        io.to(roomPin).emit('player_answered', answeredPayload);
                        io.to(`room_${roomPin}`).emit('player-answered', answeredPayload);
                        io.to(roomPin).emit('player-answered', answeredPayload);
                    }
                }
            } catch (err) {
                console.error('Error on player-leave socket:', err.message);
            }
        });

        // ─── HOST STARTS QUESTION ─────────────────
        socket.on('question-started', ({ pin, question }) => {
            const roomName = `room_${pin}`;
            // Send question to ALL players in room
            io.to(roomName).emit('show-question', {
                questionNumber: question.questionNumber,
                totalQuestions: question.totalQuestions,
                questionText: question.questionText,
                options: question.options,
                timeLimit: question.timeLimit,
                timeLimitMs: question.timeLimitMs,
                startTime: question.startTime
            });

            console.log(`Question ${question.questionNumber} started in room: ${roomName}`);

            // Auto-end question after time limit (server-side safety net)
            setTimeout(async () => {
                try {
                    const game = await GameSession.findOne({ pin })
                        .populate('quizId');

                    if (!game || game.status !== 'active') return;

                    // Get leaderboard
                    const rankedPlayers = [...game.players]
                        .sort((a, b) => b.totalScore - a.totalScore)
                        .map((player, index) => ({
                            rank: index + 1,
                            name: player.name,
                            totalScore: player.totalScore,
                            correctAnswers: player.answers
                                .filter(a => a.isCorrect).length,
                            totalAnswers: player.answers.length
                        }));

                    io.to(roomName).emit('show-leaderboard', {
                        questionNumber: question.questionNumber,
                        totalQuestions: question.totalQuestions,
                        leaderboard: rankedPlayers,
                        isLastQuestion: question.questionNumber === question.totalQuestions
                    });

                    console.log(`Leaderboard sent for question ${question.questionNumber} in room: ${roomName}`);

                } catch (error) {
                    console.log('Timer error:', error.message);
                }

            }, question.timeLimitMs);
        });

        // ─── PLAYER SUBMITTED ANSWER ──────────────
        socket.on('answer-submitted', async ({ pin, playerName, isCorrect, score }) => {
            try {
                const roomName = `room_${pin}`;
                const game = await GameSession.findOne({ pin });
                if (!game) return;

                const allPlayers = game.players || [];
                const totalPlayers = allPlayers.length;
                const currentQIndex = game.currentQuestionIndex;

                // Count how many answered this question
                const answeredCount = allPlayers.filter(player =>
                    player.answers && player.answers.some(a => a.questionIndex === currentQIndex)
                ).length;

                // Tell everyone someone answered
                io.to(roomName).emit('player-answered', {
                    playerName,
                    answeredCount,
                    totalPlayers,
                    message: `${playerName} answered!`
                });

                // If ALL players answered → show leaderboard immediately
                if (totalPlayers > 0 && answeredCount >= totalPlayers) {
                    const rankedPlayers = [...allPlayers]
                        .sort((a, b) => b.totalScore - a.totalScore)
                        .map((player, index) => ({
                            rank: index + 1,
                            name: player.name,
                            totalScore: player.totalScore,
                            correctAnswers: (player.answers || [])
                                .filter(a => a.isCorrect).length,
                            totalAnswers: (player.answers || []).length
                        }));

                    io.to(roomName).emit('show-leaderboard', {
                        leaderboard: rankedPlayers,
                        allAnswered: true
                    });
                }

            } catch (error) {
                console.log('Answer submitted error:', error.message);
            }
        });

        // ─── HOST MOVES TO NEXT QUESTION ─────────
        socket.on('next-question', ({ pin }) => {
            const roomName = `room_${pin}`;
            io.to(roomName).emit('prepare-next-question', {
                message: 'Next question coming...'
            });

            console.log(`Next question triggered in room: ${roomName}`);
        });

        // ─── GAME ENDED ───────────────────────────
        socket.on('game-ended', ({ pin, winner, finalLeaderboard }) => {
            const roomName = `room_${pin}`;
            clearActiveQuestionTimer(pin);
            const payload = {
                winner,
                finalLeaderboard,
                message: 'Game Over!'
            };
            io.to(roomName).emit('show-final-result', payload);
            io.to(pin).emit('show-final-result', payload);
            io.to(roomName).emit('quiz_ended', payload);
            io.to(pin).emit('quiz_ended', payload);
            io.to(roomName).emit('show_final_result', payload);
            io.to(pin).emit('show_final_result', payload);

            console.log(`Game ended in room: ${roomName}`);
        });

        // ─── HOST ENDS QUIZ EXPLICITLY ───────────
        socket.on('host-end-quiz', async ({ pin, rawPin }) => {
            const roomPin = rawPin || pin;
            clearActiveQuestionTimer(roomPin);
            console.log(`⚡ Host explicitly ended quiz for room: ${roomPin}`);

            try {
                await GameSession.findOneAndUpdate(
                    { pin: roomPin },
                    { status: 'finished' }
                );
            } catch (err) {
                console.error('Error updating game status on host end quiz:', err.message);
            }

            const payload = {
                message: 'Host has ended the quiz',
                reason: 'host_left'
            };
            io.to(`room_${roomPin}`).emit('room_closed', payload);
            io.to(roomPin).emit('room_closed', payload);
            io.to(`room_${roomPin}`).emit('host_left', payload);
            io.to(roomPin).emit('host_left', payload);
        });

        socket.on('disconnect', async () => {
            console.log(`User disconnected: ${socket.id}`);
            const pin = socket.pin || socket.data?.pin;
            const username = socket.playerName || socket.data?.name;
            const role = socket.data?.role;

            if (pin) {
                const roomName = `room_${pin}`;

                if (role === 'host') {
                    console.log(`⚡ Host socket disconnected from room: ${pin} (game preserved for reconnect)`);
                    // IMPORTANT: Do NOT terminate the game session on transient host socket disconnects!
                    // Hosts regularly navigate pages (LiveQuiz -> AnswerResult -> Leaderboard) or experience
                    // brief Wi-Fi/screen-lock drops. The game is only finished when the host explicitly
                    // triggers 'host-end-quiz' or the quiz reaches the final results screen.
                } else if (username) {
                    io.to(roomName).emit('player_disconnected', { username });
                    io.to(pin).emit('player_disconnected', { username });
                    // Do NOT pull player from MongoDB on temporary socket disconnects
                    // Players on mobile networks or switching tabs need their session preserved
                }
            }
        });
    });
};