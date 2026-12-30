const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const http = require('http');
const dns = require('dns');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const connectDB = require('./config/db');
const { validatePaymentConfig, getAppRuntimeConfig, isCashfreeConfigured } = require('./config/cashfreeConfig');
const { cashfreeRawBodyParser, verifyCashfreeWebhookSignature } = require('./middleware/cashfreeWebhookMiddleware');
const paymentController = require('./controllers/paymentController');
const SystemMetadata = require('./models/SystemMetadata');
const subscriptionService = require('./services/subscriptionService');
const { startSubscriptionExpiryScheduler } = require('./services/subscriptionExpiryService');
const { startPaymentReconciliationScheduler } = require('./services/subscriptionReconciliationService');

// Use public DNS servers to fix querySrv ECONNREFUSED / ETIMEOUT errors with MongoDB Atlas
try {
    dns.setServers(['1.1.1.1', '8.8.8.8']);
} catch (err) {
    console.warn('⚠️ Could not configure DNS servers:', err.message);
}

dotenv.config();

// ─── Validate Environment Variables ──────────
const requiredEnvVars = ['MONGO_URI', 'JWT_SECRET', 'JWT_EXPIRE'];
requiredEnvVars.forEach(envVar => {
    if (!process.env[envVar]) {
        console.error(`❌ Missing required environment variable: ${envVar}`);
        process.exit(1);
    }
});
console.log('✅ All environment variables validated');

try {
    const cfConfig = validatePaymentConfig({ requireCredentials: false });
    if (!isCashfreeConfigured()) {
        console.warn(`⚠️ Cashfree credentials not yet set in .env (${cfConfig.mode} mode). Checkout will remain unavailable until CASHFREE_APP_ID and CASHFREE_SECRET_KEY are provided.`);
    } else {
        console.log(`✅ Cashfree payment config validated (${cfConfig.appEnv} / ${cfConfig.mode} / ${cfConfig.apiVersion})`);
    }
} catch (cfgErr) {
    console.error(`❌ FATAL: ${cfgErr.message}`);
    process.exit(1);
}

const verifyDatabaseEnvironmentIdentity = async () => {
    const runtime = getAppRuntimeConfig();
    const requireMarker = String(process.env.REQUIRE_DB_ENV_MARKER || '').toLowerCase() === 'true' || runtime.isProduction;

    try {
        const marker = await SystemMetadata.findById('environment_identity').lean();
        if (!marker) {
            if (requireMarker) {
                console.error(`❌ FATAL: Missing database environment_identity marker for APP_ENV=${runtime.appEnv}. Run scripts/provisionDbEnvMarker.js --env ${runtime.appEnv} --confirm.`);
                process.exit(1);
            }
            await SystemMetadata.findOneAndUpdate(
                { _id: 'environment_identity' },
                { $setOnInsert: { environmentIdentity: runtime.appEnv, notes: 'Auto-initialized in non-production runtime' } },
                { upsert: true }
            );
            return;
        }

        if (marker.environmentIdentity !== runtime.appEnv) {
            if (marker.environmentIdentity === 'production' || runtime.isProduction || requireMarker) {
                console.error(`❌ FATAL: Database environment mismatch! DB marker="${marker.environmentIdentity}" but APP_ENV="${runtime.appEnv}".`);
                process.exit(1);
            }
            console.warn(`⚠️ Database environment marker is "${marker.environmentIdentity}" while APP_ENV is "${runtime.appEnv}".`);
        }
    } catch (err) {
        console.warn('⚠️ Could not verify database environment identity:', err.message);
    }
};

connectDB().then(async () => {
    if (mongoose.connection.readyState === 1) {
        await verifyDatabaseEnvironmentIdentity();
        await subscriptionService.ensureCanonicalPlans();
        if (process.env.NODE_ENV !== 'test') {
            startSubscriptionExpiryScheduler();
            startPaymentReconciliationScheduler();
        }
    }
});

const app = express();

// Create HTTP server
const server = http.createServer(app);

// Create Socket.IO server
const io = new Server(server, {
    cors: {
        origin: '*',
        methods: ['GET', 'POST']
    }
});

// ─── CORS Configuration ───────────────────────
// Allowed dynamically from any origin to make the API universally accessible
app.use(cors({
    origin: function (origin, callback) {
        // Allow requests with no origin (like mobile apps or curl requests)
        // and allow all other origins dynamically.
        callback(null, true);
    },
    credentials: true
}));

// ─── Cashfree Signed Webhook (MUST be mounted BEFORE express.json()) ───
app.post('/api/payments/webhook', cashfreeRawBodyParser, verifyCashfreeWebhookSignature, paymentController.handleWebhook);
app.post('/payments/webhook', cashfreeRawBodyParser, verifyCashfreeWebhookSignature, paymentController.handleWebhook);

app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Make io accessible in controllers
app.set('io', io);

// Socket.IO events
require('./socket/index')(io);

// Routes
const authRoutes = require('./routes/authRoutes');
const quizRoutes = require('./routes/quizRoutes');
const gameRoutes = require('./routes/gameRoutes');
const resultRoutes = require('./routes/resultRoutes');
const imageRoutes = require('./routes/imageRoutes');
const infoRoutes = require('./routes/infoRoutes');
const adminRoutes = require('./routes/adminRoutes');
const paymentRoutes = require('./routes/paymentRoutes');

app.use('/auth', authRoutes);
app.use('/quiz', quizRoutes);
app.use('/game', gameRoutes);
app.use('/result', resultRoutes);
app.use('/images', imageRoutes);
app.use('/info', infoRoutes);
app.use('/admin', adminRoutes);
app.use('/payments', paymentRoutes);

// Dual-mount /api/* paths for universal API compatibility
app.use('/api/auth', authRoutes);
app.use('/api/quiz', quizRoutes);
app.use('/api/game', gameRoutes);
app.use('/api/result', resultRoutes);
app.use('/api/results', resultRoutes);
app.use('/api/images', imageRoutes);
app.use('/api/info', infoRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api', infoRoutes);

app.get('/', (req, res) => {
    res.send('Quiz API is running...');
});

// Catch-all 404 handler to return clean JSON and prevent Express 5 default CSP injection
app.use((req, res) => {
    res.status(404).json({ error: 'Endpoint not found', path: req.originalUrl });
});

const PORT = Number(process.env.PORT) || 5000;
const HOST = process.env.HOST || '0.0.0.0';

const startServer = (port = PORT, host = HOST) => {
    server.listen(port, host, () => {
        console.log(`✅ Gubbi server listening on http://${host}:${port}`);
    });

    server.once('error', (error) => {
        if (error.code === 'EADDRINUSE') {
            const nextPort = port + 1;
            console.warn(`⚠️ Port ${port} is busy. Trying ${nextPort} instead...`);
            // When listen fails, the server is not bound, so we don't need to close it.
            startServer(nextPort, host);
        } else {
            console.error('❌ Server failed to start', error);
            process.exit(1);
        }
    });
};

startServer();
