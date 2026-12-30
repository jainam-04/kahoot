import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  AlertTriangle,
  Crown,
  ArrowRight,
  RefreshCw,
  LogIn
} from 'lucide-react';
import AnimatedPage from '../components/AnimatedPage';
import { verifyPaymentOrder, refreshSubscriptionSession } from '../services/cashfreeService';
import { getStoredToken } from '../utils/auth';
import { formatDateShort } from '../utils/subscription';

const MAX_POLL_ATTEMPTS = 10;
const POLL_INTERVAL_MS = 4500;

export default function PaymentStatus() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const orderId = searchParams.get('order_id') || '';
  const [uiState, setUiState] = useState('loading'); // loading | success | processing_activation | pending | failed | unauthenticated | error
  const [payment, setPayment] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [pollCount, setPollCount] = useState(0);
  const timerRef = useRef(null);

  const runVerification = useCallback(async (attempt = 0) => {
    if (!orderId) {
      setUiState('error');
      setErrorMsg('Missing order_id in payment callback URL.');
      return;
    }

    if (!getStoredToken()) {
      setUiState('unauthenticated');
      return;
    }

    try {
      const res = await verifyPaymentOrder(orderId);
      const p = res?.payment || null;
      const sub = res?.subscription || null;
      setPayment(p);
      setSubscription(sub);

      if (!p) {
        setUiState('error');
        setErrorMsg('Unable to retrieve payment details.');
        return;
      }

      // Only show full success when BOTH payment capture AND subscription fulfillment are COMPLETED
      if (p.status === 'COMPLETED' && p.fulfillmentStatus === 'COMPLETED') {
        await refreshSubscriptionSession();
        queryClient.invalidateQueries({ queryKey: ['my-subscription'] });
        queryClient.invalidateQueries({ queryKey: ['billing-history'] });
        setUiState('success');
        return;
      }

      // Payment captured, activation still processing or temporarily failed -> NEVER ask user to pay again
      if (p.status === 'COMPLETED' && p.fulfillmentStatus !== 'COMPLETED') {
        setUiState('processing_activation');
        if (attempt < MAX_POLL_ATTEMPTS) {
          setPollCount(attempt + 1);
          timerRef.current = setTimeout(() => runVerification(attempt + 1), POLL_INTERVAL_MS);
        }
        return;
      }

      if (p.status === 'PENDING') {
        setUiState('pending');
        if (attempt < MAX_POLL_ATTEMPTS) {
          setPollCount(attempt + 1);
          timerRef.current = setTimeout(() => runVerification(attempt + 1), POLL_INTERVAL_MS);
        }
        return;
      }

      // FAILED / CANCELLED / EXPIRED
      setUiState('failed');
      setErrorMsg(p.failureReason || `Payment ${String(p.status || 'failed').toLowerCase()}.`);
    } catch (err) {
      if (err?.response?.status === 401) {
        setUiState('unauthenticated');
        return;
      }
      setUiState('error');
      setErrorMsg(err?.response?.data?.message || err?.message || 'Could not verify payment status.');
    }
  }, [orderId, queryClient]);

  useEffect(() => {
    runVerification(0);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [runVerification]);

  return (
    <AnimatedPage>
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-gradient-to-b from-[#FAF8FF] via-white to-[#F5F3FF]">
        <div className="w-full max-w-lg rounded-3xl bg-white border border-purple-100 shadow-xl p-6 sm:p-8 text-center space-y-5 text-slate-900">
          {uiState === 'loading' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-purple-50 border border-purple-100 flex items-center justify-center text-[#6C28FE]">
                <Loader2 className="w-8 h-8 animate-spin" />
              </div>
              <h1 className="text-xl font-extrabold">Verifying Payment...</h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Confirming your transaction directly with Cashfree for order <span className="font-mono font-semibold text-slate-700">{orderId}</span>.
              </p>
            </>
          )}

          {uiState === 'success' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-purple-100 text-[#6D28D9] text-xs font-extrabold uppercase">
                <Crown className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>{subscription?.planName || payment?.planName || 'Gubbi Pro'} Active</span>
              </div>
              <h1 className="text-2xl font-black text-slate-900">Payment Successful!</h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Your Gubbi Pro subscription is now active and all Pro features are unlocked.
              </p>

              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-left text-xs space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Order ID</span>
                  <span className="font-mono font-semibold text-slate-800">{payment?.orderId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Amount Paid</span>
                  <span className="font-bold text-slate-900">₹{payment?.amount} ({payment?.billingCycle})</span>
                </div>
                {payment?.paymentMethod && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Payment Method</span>
                    <span className="font-semibold text-slate-800">{payment.paymentMethod}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Valid Until</span>
                  <span className="font-bold text-emerald-700">
                    {formatDateShort(subscription?.subscriptionEndDate || payment?.periodEnd)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link
                  to="/dashboard"
                  className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-[#6C28FE] to-[#4D1AE0] text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 shadow-md"
                >
                  <span>Go to Dashboard</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/settings?tab=plan"
                  className="flex-1 py-3 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs sm:text-sm flex items-center justify-center"
                >
                  View Billing &amp; History
                </Link>
              </div>
            </>
          )}

          {uiState === 'processing_activation' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <Clock className="w-8 h-8 animate-pulse" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">
                Payment received. Your subscription activation is being processed.
              </h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Your payment for order <span className="font-mono font-semibold">{orderId}</span> was captured by Cashfree. Do not pay again—we are finalizing your Pro entitlement now.
              </p>
              <button
                type="button"
                onClick={() => runVerification(0)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#6C28FE] text-white text-xs font-bold cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Refresh Activation Status</span>
              </button>
            </>
          )}

          {uiState === 'pending' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Clock className="w-8 h-8 animate-pulse" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">Payment Processing</h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Waiting for Cashfree confirmation for order <span className="font-mono font-semibold">{orderId}</span>
                {pollCount > 0 ? ` (check ${pollCount}/${MAX_POLL_ATTEMPTS})` : ''}.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => runVerification(0)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#6C28FE] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Refresh Status</span>
                </button>
                <Link
                  to="/settings?tab=plan"
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center"
                >
                  Back to Billing
                </Link>
              </div>
            </>
          )}

          {uiState === 'failed' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                <XCircle className="w-9 h-9" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">Payment Not Completed</h1>
              <p className="text-xs sm:text-sm text-slate-600">{errorMsg}</p>
              <p className="text-[11px] text-slate-500">
                Your Free plan remains active and no subscription charge was applied.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Link
                  to="/settings?tab=plan"
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#6C28FE] text-white text-xs font-bold flex items-center justify-center"
                >
                  Try Again
                </Link>
                <Link
                  to="/dashboard"
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center"
                >
                  Return to Dashboard
                </Link>
              </div>
            </>
          )}

          {uiState === 'unauthenticated' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <LogIn className="w-8 h-8" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">Sign In to Verify Payment</h1>
              <p className="text-xs sm:text-sm text-slate-600">
                Please sign in to your Gubbi host account to confirm order <span className="font-mono font-semibold">{orderId}</span>.
              </p>
              <button
                type="button"
                onClick={() => navigate(`/login?redirect=${encodeURIComponent(`/payment/status?order_id=${orderId}`)}`)}
                className="w-full py-3 px-4 rounded-xl bg-[#6C28FE] text-white text-xs sm:text-sm font-bold cursor-pointer"
              >
                Sign In &amp; Verify Payment
              </button>
            </>
          )}

          {uiState === 'error' && (
            <>
              <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <h1 className="text-xl font-extrabold text-slate-900">Unable to Verify Payment</h1>
              <p className="text-xs sm:text-sm text-slate-600">{errorMsg}</p>
              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => runVerification(0)}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#6C28FE] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Retry Verification</span>
                </button>
                <Link
                  to="/settings?tab=plan"
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center"
                >
                  Go to Billing
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </AnimatedPage>
  );
}
