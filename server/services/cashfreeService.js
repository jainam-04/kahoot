const { createCashfreeAxios, CashfreeApiError } = require('../config/cashfreeConfig');

const CASHFREE_MIN_ORDER_PAISE = 100;

const rupeesToPaise = (rupees) => Math.round(Number(rupees) * 100);

const paiseToRupees = (paise) => Number((Number(paise) / 100).toFixed(2));

function normalizePaymentMethod(paymentGroupOrMethod) {
    const raw = String(paymentGroupOrMethod || '').trim().toLowerCase();
    if (!raw) return '';
    if (raw.includes('upi')) return 'UPI';
    if (raw.includes('credit_card') || raw === 'credit card') return 'CREDIT_CARD';
    if (raw.includes('debit_card') || raw === 'debit card') return 'DEBIT_CARD';
    if (raw.includes('net_banking') || raw.includes('netbanking')) return 'NET_BANKING';
    if (raw.includes('wallet') || raw === 'app') return 'WALLET';
    if (raw.includes('pay_later')) return 'PAY_LATER';
    if (raw.includes('emi')) return 'EMI';
    if (raw.includes('bank_transfer')) return 'BANK_TRANSFER';
    return raw.toUpperCase();
}

function extractPaymentMethodFromAttempt(attempt) {
    if (!attempt) return '';
    if (attempt.payment_group) {
        return normalizePaymentMethod(attempt.payment_group);
    }
    if (attempt.payment_method && typeof attempt.payment_method === 'object') {
        const keys = Object.keys(attempt.payment_method);
        if (keys.length > 0) {
            return normalizePaymentMethod(keys[0]);
        }
    }
    return '';
}

async function createOrder(
    {
        orderId,
        amountInPaise,
        currency = 'INR',
        customer,
        returnUrl,
        notifyUrl,
        orderNote = 'Gubbi Subscription',
        orderTags = {},
        orderExpiryTime,
        idempotencyKey
    },
    clientOverride = null
) {
    if (!Number.isInteger(amountInPaise) || amountInPaise < CASHFREE_MIN_ORDER_PAISE) {
        throw new CashfreeApiError(
            `Order amount must be an integer >= ${CASHFREE_MIN_ORDER_PAISE} paise (INR 1.00).`,
            { statusCode: 400, code: 'AMOUNT_BELOW_MINIMUM' }
        );
    }

    const client = clientOverride || createCashfreeAxios();

    const payload = {
        order_id: String(orderId),
        order_amount: paiseToRupees(amountInPaise),
        order_currency: String(currency || 'INR').toUpperCase(),
        customer_details: {
            customer_id: String(customer.id),
            customer_name: String(customer.name || 'Gubbi Host').trim().slice(0, 100) || 'Gubbi Host',
            customer_email: String(customer.email || '').trim(),
            customer_phone: String(customer.phone || '').trim()
        },
        order_meta: {
            return_url: returnUrl,
            ...(notifyUrl ? { notify_url: notifyUrl } : {})
        },
        order_note: String(orderNote).slice(0, 200),
        order_tags: orderTags
    };

    if (orderExpiryTime) {
        payload.order_expiry_time = new Date(orderExpiryTime).toISOString();
    }

    const headers = idempotencyKey ? { 'x-idempotency-key': String(idempotencyKey) } : {};

    const { data } = await client.post('/orders', payload, { headers });

    return {
        cfOrderId: String(data.cf_order_id || ''),
        orderId: String(data.order_id || orderId),
        orderStatus: String(data.order_status || 'ACTIVE'),
        paymentSessionId: String(data.payment_session_id || ''),
        orderExpiryTime: data.order_expiry_time ? new Date(data.order_expiry_time) : null
    };
}

async function getOrder(orderId, clientOverride = null) {
    const client = clientOverride || createCashfreeAxios();
    const { data } = await client.get(`/orders/${encodeURIComponent(orderId)}`);
    return data;
}

async function getOrderPayments(orderId, clientOverride = null) {
    const client = clientOverride || createCashfreeAxios();
    const { data } = await client.get(`/orders/${encodeURIComponent(orderId)}/payments`);
    return Array.isArray(data) ? data : [];
}

async function terminateOrder(orderId, clientOverride = null) {
    const client = clientOverride || createCashfreeAxios();
    const { data } = await client.patch(`/orders/${encodeURIComponent(orderId)}`, {
        order_status: 'TERMINATED'
    });
    return data;
}

async function verifyOrderAndPayments(
    { orderId, expectedAmountInPaise, expectedCurrency = 'INR' },
    clientOverride = null
) {
    const client = clientOverride || createCashfreeAxios();
    const [order, attempts] = await Promise.all([
        getOrder(orderId, client),
        getOrderPayments(orderId, client)
    ]);

    const orderCurrency = String(order?.order_currency || '').toUpperCase();
    const orderAmountInPaise = rupeesToPaise(order?.order_amount);
    const orderStatus = String(order?.order_status || '').toUpperCase();

    if (orderCurrency !== expectedCurrency.toUpperCase() || orderAmountInPaise !== expectedAmountInPaise) {
        return {
            verified: false,
            isPaid: false,
            amountOrCurrencyMismatch: true,
            reason: 'AMOUNT_OR_CURRENCY_MISMATCH',
            orderStatus,
            cfOrderId: String(order?.cf_order_id || ''),
            attempts: Array.isArray(attempts) ? attempts : []
        };
    }

    const normalizedAttempts = Array.isArray(attempts) ? attempts : [];
    const winningAttempt = normalizedAttempts.find((attempt) => {
        const attemptStatus = String(attempt?.payment_status || '').toUpperCase();
        const attemptCurrency = String(attempt?.payment_currency || orderCurrency).toUpperCase();
        const attemptAmountPaise = rupeesToPaise(attempt?.payment_amount);
        return (
            attemptStatus === 'SUCCESS' &&
            attemptCurrency === expectedCurrency.toUpperCase() &&
            attemptAmountPaise === expectedAmountInPaise
        );
    }) || null;

    const isPaid = orderStatus === 'PAID' && Boolean(winningAttempt);

    return {
        verified: true,
        isPaid,
        amountOrCurrencyMismatch: false,
        orderStatus,
        cfOrderId: String(order?.cf_order_id || ''),
        cfPaymentId: winningAttempt ? String(winningAttempt.cf_payment_id || '') : '',
        paymentMethod: winningAttempt ? extractPaymentMethodFromAttempt(winningAttempt) : '',
        paymentMessage: winningAttempt?.payment_message || '',
        bankReference: winningAttempt?.bank_reference || '',
        paymentTime: winningAttempt?.payment_completion_time || winningAttempt?.payment_time || null,
        attempts: normalizedAttempts
    };
}

module.exports = {
    CASHFREE_MIN_ORDER_PAISE,
    rupeesToPaise,
    paiseToRupees,
    normalizePaymentMethod,
    extractPaymentMethodFromAttempt,
    createOrder,
    getOrder,
    getOrderPayments,
    terminateOrder,
    verifyOrderAndPayments
};
