const crypto = require('crypto');
const express = require('express');
const { getCashfreeConfig, isCashfreeConfigured } = require('../config/cashfreeConfig');

const cashfreeRawBodyParser = express.raw({
    type: 'application/json',
    limit: '64kb'
});

function verifyCashfreeWebhookSignature(req, res, next) {
    try {
        if (!isCashfreeConfigured()) {
            return res.status(503).json({
                success: false,
                code: 'WEBHOOK_UNAVAILABLE',
                message: 'Cashfree webhook verification is unavailable: credentials not configured.'
            });
        }

        const cfg = getCashfreeConfig();
        const signature = req.headers['x-webhook-signature'];
        const timestamp = req.headers['x-webhook-timestamp'];

        if (!signature || !timestamp || typeof signature !== 'string' || typeof timestamp !== 'string') {
            return res.status(401).json({
                success: false,
                code: 'MISSING_WEBHOOK_SIGNATURE',
                message: 'Missing required x-webhook-signature or x-webhook-timestamp headers.'
            });
        }

        if (!Buffer.isBuffer(req.body)) {
            return res.status(400).json({
                success: false,
                code: 'RAW_BODY_UNAVAILABLE',
                message: 'Raw webhook payload buffer is unavailable.'
            });
        }

        const rawUtf8 = req.body.toString('utf8');
        const expectedSignature = crypto
            .createHmac('sha256', cfg.secretKey)
            .update(timestamp, 'utf8')
            .update(req.body)
            .digest('base64');

        const receivedBuf = Buffer.from(signature.trim(), 'utf8');
        const expectedBuf = Buffer.from(expectedSignature, 'utf8');

        if (
            receivedBuf.length !== expectedBuf.length ||
            !crypto.timingSafeEqual(receivedBuf, expectedBuf)
        ) {
            return res.status(401).json({
                success: false,
                code: 'INVALID_WEBHOOK_SIGNATURE',
                message: 'Invalid Cashfree webhook signature.'
            });
        }

        try {
            req.rawBodyUtf8 = rawUtf8;
            req.body = rawUtf8 ? JSON.parse(rawUtf8) : {};
        } catch {
            return res.status(400).json({
                success: false,
                code: 'INVALID_WEBHOOK_JSON',
                message: 'Malformed webhook JSON payload.'
            });
        }

        return next();
    } catch (err) {
        console.error('[Cashfree Webhook] Verification error:', err.message);
        return res.status(500).json({
            success: false,
            code: 'WEBHOOK_VERIFICATION_ERROR',
            message: 'Webhook verification failed.'
        });
    }
}

module.exports = {
    cashfreeRawBodyParser,
    verifyCashfreeWebhookSignature
};
