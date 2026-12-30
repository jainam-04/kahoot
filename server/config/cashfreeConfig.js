const axios = require('axios');

const ALLOWED_BASE_URLS = {
    sandbox: 'https://sandbox.cashfree.com/pg',
    production: 'https://api.cashfree.com/pg'
};

const SUPPORTED_API_VERSIONS = ['2025-01-01', '2026-01-01'];

function getAppRuntimeConfig() {
    const rawAppEnv = (process.env.APP_ENV || '').trim().toLowerCase();
    const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();

    let appEnv = rawAppEnv;
    if (!appEnv) {
        appEnv = nodeEnv === 'production' ? 'production' : (nodeEnv === 'test' ? 'test' : 'local');
    }

    const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').trim().replace(/\/$/, '');
    const backendUrl = (process.env.BACKEND_URL || `http://localhost:${process.env.PORT || 5000}`).trim().replace(/\/$/, '');
    const paymentsEnabled = String(process.env.PAYMENTS_ENABLED ?? 'true').trim().toLowerCase() !== 'false';

    return {
        appEnv,
        nodeEnv,
        isProduction: appEnv === 'production',
        frontendUrl,
        backendUrl,
        paymentsEnabled
    };
}

function getCashfreeConfig() {
    const runtime = getAppRuntimeConfig();
    const defaultMode = runtime.isProduction ? 'production' : 'sandbox';
    const mode = (process.env.CASHFREE_MODE || defaultMode).trim().toLowerCase();
    const baseUrl = (process.env.CASHFREE_BASE_URL || ALLOWED_BASE_URLS[mode] || '').trim().replace(/\/$/, '');
    const apiVersion = (process.env.CASHFREE_API_VERSION || '2026-01-01').trim();
    const appId = (process.env.CASHFREE_APP_ID || '').trim();
    const secretKey = (process.env.CASHFREE_SECRET_KEY || '').trim();
    const timeoutMs = Math.max(1000, Number(process.env.CASHFREE_TIMEOUT_MS) || 15000);
    const gatewayEnvironment = mode === 'production' ? 'PRODUCTION' : 'SANDBOX';

    return {
        mode,
        baseUrl,
        apiVersion,
        appId,
        secretKey,
        timeoutMs,
        gatewayEnvironment,
        appEnv: runtime.appEnv,
        frontendUrl: runtime.frontendUrl,
        backendUrl: runtime.backendUrl,
        paymentsEnabled: runtime.paymentsEnabled
    };
}

function isCashfreeConfigured() {
    const cfg = getCashfreeConfig();
    return Boolean(cfg.appId && cfg.secretKey);
}

function validatePaymentConfig({ requireCredentials = false } = {}) {
    const cfg = getCashfreeConfig();
    const errors = [];

    if (!ALLOWED_BASE_URLS[cfg.mode]) {
        errors.push(`Unsupported CASHFREE_MODE "${cfg.mode}". Allowed values: sandbox, production.`);
    }

    if (ALLOWED_BASE_URLS[cfg.mode] && cfg.baseUrl !== ALLOWED_BASE_URLS[cfg.mode]) {
        errors.push(`CASHFREE_BASE_URL "${cfg.baseUrl}" does not match CASHFREE_MODE "${cfg.mode}" (expected "${ALLOWED_BASE_URLS[cfg.mode]}").`);
    }

    if (!SUPPORTED_API_VERSIONS.includes(cfg.apiVersion)) {
        errors.push(`Unsupported CASHFREE_API_VERSION "${cfg.apiVersion}". Supported: ${SUPPORTED_API_VERSIONS.join(', ')}.`);
    }

    // Strict environment isolation (Sandbox vs Production)
    if (cfg.appEnv !== 'production') {
        if (cfg.mode === 'production') {
            errors.push(`APP_ENV=${cfg.appEnv} cannot use CASHFREE_MODE=production.`);
        }
        if (cfg.baseUrl === ALLOWED_BASE_URLS.production) {
            errors.push(`APP_ENV=${cfg.appEnv} cannot use production Cashfree URL.`);
        }
        if (cfg.secretKey && cfg.secretKey.startsWith('cfsk_ma_prod_')) {
            errors.push(`APP_ENV=${cfg.appEnv} cannot use a production secret key (cfsk_ma_prod_*).`);
        }
    } else {
        if (cfg.mode !== 'production') {
            errors.push('APP_ENV=production must use CASHFREE_MODE=production.');
        }
        if (cfg.secretKey && cfg.secretKey.startsWith('cfsk_ma_test_')) {
            errors.push('APP_ENV=production cannot use a sandbox secret key (cfsk_ma_test_*).');
        }
        if (cfg.paymentsEnabled) {
            if (!cfg.frontendUrl.startsWith('https://')) {
                errors.push('APP_ENV=production requires FRONTEND_URL to use https://.');
            }
            if (!cfg.backendUrl.startsWith('https://')) {
                errors.push('APP_ENV=production requires BACKEND_URL to use https://.');
            }
        }
    }

    if (requireCredentials) {
        if (!cfg.appId) errors.push('CASHFREE_APP_ID is required.');
        if (!cfg.secretKey) errors.push('CASHFREE_SECRET_KEY is required.');
    }

    if (errors.length > 0) {
        const err = new Error(`PAYMENT_CONFIG_ERROR: ${errors.join(' ')}`);
        err.code = 'PAYMENT_CONFIG_ERROR';
        throw err;
    }

    return cfg;
}

class CashfreeApiError extends Error {
    constructor(message, { statusCode = 502, code = 'CASHFREE_HTTP_ERROR', gatewayCode = null } = {}) {
        super(message);
        this.name = 'CashfreeApiError';
        this.statusCode = statusCode;
        this.code = code;
        this.gatewayCode = gatewayCode;
    }
}

class CashfreeUncertainOrderError extends CashfreeApiError {
    constructor(message, opts = {}) {
        super(message, { ...opts, code: 'CASHFREE_ORDER_UNCERTAIN' });
        this.name = 'CashfreeUncertainOrderError';
    }
}

function createCashfreeAxios(configOverride = null) {
    const cfg = configOverride || validatePaymentConfig({ requireCredentials: true });

    const client = axios.create({
        baseURL: cfg.baseUrl,
        timeout: cfg.timeoutMs,
        headers: {
            'Content-Type': 'application/json',
            'x-client-id': cfg.appId,
            'x-client-secret': cfg.secretKey,
            'x-api-version': cfg.apiVersion
        }
    });

    // Redact secret headers and normalize gateway errors
    client.interceptors.response.use(
        (res) => res,
        (err) => {
            const status = err.response?.status || 502;
            const gatewayData = err.response?.data || {};
            const gatewayCode = gatewayData.code || err.code || null;
            const safeMsg = gatewayData.message || err.message || 'Cashfree gateway request failed';

            const isTimeoutOrTransient =
                err.code === 'ECONNABORTED' ||
                err.code === 'ETIMEDOUT' ||
                status === 429 ||
                status >= 500;

            if (isTimeoutOrTransient) {
                return Promise.reject(
                    new CashfreeUncertainOrderError(safeMsg, { statusCode: status, gatewayCode })
                );
            }

            return Promise.reject(
                new CashfreeApiError(safeMsg, { statusCode: status, gatewayCode })
            );
        }
    );

    return client;
}

module.exports = {
    ALLOWED_BASE_URLS,
    SUPPORTED_API_VERSIONS,
    getAppRuntimeConfig,
    getCashfreeConfig,
    isCashfreeConfigured,
    validatePaymentConfig,
    createCashfreeAxios,
    CashfreeApiError,
    CashfreeUncertainOrderError
};
