import { load } from '@cashfreepayments/cashfree-js';
import API from './api';
import { getStoredToken, getStoredUser, setAuthSession } from '../utils/auth';

let cachedCashfreeInstance = null;
let cachedCashfreeMode = null;
let checkoutInFlight = false;

export function getConfiguredCashfreeMode() {
  const raw = String(import.meta.env.VITE_CASHFREE_MODE || 'sandbox').trim().toLowerCase();
  if (raw !== 'sandbox' && raw !== 'production') {
    return 'sandbox';
  }
  return raw;
}

export async function getCashfreeInstance(expectedMode) {
  const configuredMode = getConfiguredCashfreeMode();
  const normalizedExpected = String(expectedMode || configuredMode).trim().toLowerCase();

  if (normalizedExpected !== configuredMode) {
    throw new Error(
      `Cashfree mode mismatch (frontend: ${configuredMode}, backend: ${normalizedExpected}). Rebuild frontend with matching VITE_CASHFREE_MODE.`
    );
  }

  if (cachedCashfreeInstance && cachedCashfreeMode === normalizedExpected) {
    return cachedCashfreeInstance;
  }

  try {
    const instance = await load({ mode: normalizedExpected });
    cachedCashfreeInstance = instance;
    cachedCashfreeMode = normalizedExpected;
    return instance;
  } catch (err) {
    cachedCashfreeInstance = null;
    cachedCashfreeMode = null;
    throw err;
  }
}

export async function openCashfreeCheckout({ paymentSessionId, mode }) {
  if (checkoutInFlight) {
    throw new Error('Checkout is already opening. Please wait.');
  }
  if (!paymentSessionId) {
    throw new Error('Missing Cashfree paymentSessionId.');
  }

  checkoutInFlight = true;
  try {
    const cashfree = await getCashfreeInstance(mode);
    return await cashfree.checkout({
      paymentSessionId,
      redirectTarget: '_self',
    });
  } finally {
    checkoutInFlight = false;
  }
}

export function generateCheckoutRequestId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function getPaymentConfigStatus() {
  const { data } = await API.get('/payments/config-status');
  return data;
}

export async function createSubscriptionOrder({
  planId,
  planSlug = 'pro',
  billingCycle = 'monthly',
  phone = '',
  checkoutRequestId,
}) {
  const reqId = checkoutRequestId || generateCheckoutRequestId();
  const { data } = await API.post(
    '/payments/create-order',
    { planId, planSlug, billingCycle, phone, checkoutRequestId: reqId },
    { headers: { 'x-checkout-request-id': reqId } }
  );
  return data;
}

export async function verifyPaymentOrder(orderId) {
  const { data } = await API.get(`/payments/verify/${encodeURIComponent(orderId)}`);
  return data;
}

export async function getMySubscription() {
  const { data } = await API.get('/payments/my-subscription');
  return data;
}

export async function getBillingHistory(page = 1, limit = 10) {
  const { data } = await API.get(`/payments/history?page=${page}&limit=${limit}`);
  return data;
}

export async function cancelSubscriptionAtPeriodEnd(reason = '') {
  const { data } = await API.post('/payments/cancel', { reason });
  return data;
}

export async function authorizeResultExport(sessionId, format) {
  const target = sessionId
    ? `/result/${encodeURIComponent(sessionId)}/export-check?format=${encodeURIComponent(format)}`
    : `/result/export-check?format=${encodeURIComponent(format)}`;
  const { data } = await API.get(target);
  return data;
}

export async function refreshSubscriptionSession() {
  const token = getStoredToken();
  if (!token) return null;
  try {
    const { data } = await API.get('/auth/profile');
    if (data?.success && data.user) {
      const existing = getStoredUser() || {};
      const merged = { ...existing, ...data.user };
      setAuthSession(token, merged);
      return merged;
    }
  } catch (err) {
    console.warn('[Subscription] Failed to refresh user profile:', err.message);
  }
  return null;
}
