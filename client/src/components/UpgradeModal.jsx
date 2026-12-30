import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Crown, X, Check, Sparkles, Loader2, Phone, ShieldCheck, AlertCircle, ArrowRight } from 'lucide-react';
import toast from 'react-hot-toast';
import PlanComparisonTable from './PlanComparisonTable';
import { useScrollLock } from '../utils/scrollLock';
import { getPlans } from '../services/infoService';
import {
  createSubscriptionOrder,
  openCashfreeCheckout,
  generateCheckoutRequestId,
} from '../services/cashfreeService';
import { getStoredUser, getStoredToken } from '../utils/auth';
import { isUserPro, formatDateShort } from '../utils/subscription';

export default function UpgradeModal({ isOpen, onClose, initialBillingCycle = 'monthly', featureHint = '' }) {
  const navigate = useNavigate();
  useScrollLock(isOpen);

  const [billingCycle, setBillingCycle] = useState(initialBillingCycle);
  const [phone, setPhone] = useState(() => getStoredUser()?.phone || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingOrderId, setPendingOrderId] = useState('');
  const checkoutRequestIdRef = useRef(generateCheckoutRequestId());

  const user = getStoredUser();
  const isLoggedIn = Boolean(getStoredToken());
  const proActive = isUserPro(user);

  const { data: plans = [] } = useQuery({
    queryKey: ['public-plans'],
    queryFn: getPlans,
    staleTime: 60 * 1000,
    enabled: isOpen,
  });

  useEffect(() => {
    if (isOpen) {
      setBillingCycle(initialBillingCycle || 'monthly');
      setPhone(getStoredUser()?.phone || '');
      setErrorMsg('');
      setPendingOrderId('');
      checkoutRequestIdRef.current = generateCheckoutRequestId();
    }
  }, [isOpen, initialBillingCycle]);

  if (!isOpen) return null;

  const proPlan = plans.find((p) => String(p.slug || p.name || '').toLowerCase().includes('pro'));
  const monthlyPrice = typeof proPlan?.monthlyPrice === 'number'
    ? proPlan.monthlyPrice
    : (typeof proPlan?.price === 'number' ? proPlan.price : 499);
  const yearlyPrice = typeof proPlan?.yearlyPrice === 'number'
    ? proPlan.yearlyPrice
    : Math.round(monthlyPrice * 12 * 0.8);

  const payableAmount = billingCycle === 'yearly' ? yearlyPrice : monthlyPrice;
  const monthlyEquivalent = billingCycle === 'yearly' ? Math.round(yearlyPrice / 12) : monthlyPrice;
  const proFeatures = Array.isArray(proPlan?.features) && proPlan.features.length > 0
    ? proPlan.features
    : [
        'Unlimited quiz creation',
        'Unlimited live multiplayer participants',
        'Advanced PDF, Excel, Word & CSV exports',
        'AI Quiz Generator & custom branding',
        'Priority email support',
      ];

  const handleCheckout = async (e) => {
    e?.preventDefault();
    if (isSubmitting) return;

    if (!isLoggedIn) {
      onClose?.();
      navigate('/login?redirect=/settings?tab=plan');
      return;
    }

    const cleanPhone = String(phone || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setErrorMsg('Please enter a valid 10-digit Indian mobile number for Cashfree checkout.');
      return;
    }

    setErrorMsg('');
    setPendingOrderId('');
    setIsSubmitting(true);

    try {
      const orderRes = await createSubscriptionOrder({
        planId: proPlan?._id && !String(proPlan._id).match(/^(free|pro|enterprise)$/) ? proPlan._id : undefined,
        planSlug: 'pro',
        billingCycle,
        phone: cleanPhone,
        checkoutRequestId: checkoutRequestIdRef.current,
      });

      if (!orderRes?.paymentSessionId) {
        throw new Error(orderRes?.message || 'Cashfree payment session was not returned.');
      }

      toast.loading('Opening Cashfree secure checkout...', { id: 'cf-checkout' });
      await openCashfreeCheckout({
        paymentSessionId: orderRes.paymentSessionId,
        mode: orderRes.mode,
      });
    } catch (err) {
      toast.dismiss('cf-checkout');
      const data = err?.response?.data;
      const msg = data?.message || err?.message || 'Unable to start Cashfree checkout.';
      if (data?.existingOrderId) {
        setPendingOrderId(data.existingOrderId);
      }
      setErrorMsg(msg);
      toast.error(msg);
      checkoutRequestIdRef.current = generateCheckoutRequestId();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-2.5 sm:p-6 overflow-y-auto overscroll-contain bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSubmitting && onClose) onClose();
      }}
    >
      <div
        className="relative my-auto w-full max-w-3xl max-h-[92vh] sm:max-h-[90vh] flex flex-col rounded-2xl sm:rounded-3xl shadow-2xl border border-slate-200 bg-white text-slate-900 text-left overflow-hidden isolate"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Header */}
        <div className="sticky top-0 z-20 shrink-0 flex justify-between items-center px-4 sm:px-6 py-3 sm:py-4 border-b border-slate-100 bg-gradient-to-r from-purple-50/95 via-white to-purple-50/95 backdrop-blur-md">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 pr-2">
            <div className="p-2 sm:p-2.5 bg-amber-100 text-amber-600 rounded-xl shadow-xs shrink-0">
              <Crown className="h-4 w-4 sm:h-5 sm:w-5 fill-amber-500 text-amber-500" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-base sm:text-lg text-slate-900 leading-tight">
                {proActive ? 'Extend Your Gubbi Pro Plan' : 'Upgrade to Gubbi Pro'}
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-500 leading-tight truncate sm:whitespace-normal">
                {featureHint || 'Unlock unlimited multiplayer rooms, AI generation, and PDF/Excel/Word exports.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="p-1.5 sm:p-2 rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 sm:p-6 space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4 items-stretch">
            {/* Pro Plan Checkout Card */}
            <form
              onSubmit={handleCheckout}
              className="p-4 sm:p-5 rounded-2xl border-2 border-[#7C3AED] bg-gradient-to-b from-purple-50/60 to-white flex flex-col justify-between space-y-4 shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#6D28D9] bg-purple-100 px-2.5 py-0.5 rounded-full inline-block">
                    {proPlan?.name || 'Gubbi Pro'}
                  </span>
                  <span className="flex items-center gap-1 text-[10px] font-bold text-amber-600 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-full">
                    <Sparkles className="w-3 h-3 text-amber-500" /> Most Popular
                  </span>
                </div>

                {/* Billing Cycle Switch */}
                <div className="mt-3 inline-flex p-1 rounded-xl bg-slate-100 border border-slate-200/70 w-full">
                  <button
                    type="button"
                    onClick={() => setBillingCycle('monthly')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      billingCycle === 'monthly'
                        ? 'bg-[#6C28FE] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    onClick={() => setBillingCycle('yearly')}
                    className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 ${
                      billingCycle === 'yearly'
                        ? 'bg-[#6C28FE] text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>Yearly</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full ${billingCycle === 'yearly' ? 'bg-white/20 text-white' : 'bg-purple-100 text-[#6D28D9]'}`}>
                      Save 20%
                    </span>
                  </button>
                </div>

                <div className="mt-3 flex items-baseline gap-1.5 flex-wrap">
                  <span className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                    ₹{payableAmount}
                  </span>
                  <span className="text-xs font-semibold text-slate-500">
                    / {billingCycle === 'yearly' ? 'year' : 'month'}
                  </span>
                  {billingCycle === 'yearly' && (
                    <span className="text-[11px] font-bold text-[#6D28D9]">
                      (₹{monthlyEquivalent}/mo)
                    </span>
                  )}
                </div>

                {proActive && user?.subscriptionEndDate && (
                  <p className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 mt-2">
                    Active until {formatDateShort(user.subscriptionEndDate)} — renewing now extends from your current expiry date.
                  </p>
                )}

                <ul className="mt-3.5 space-y-2 text-xs text-slate-700">
                  {proFeatures.map((feat, idx) => (
                    <li key={idx} className="flex items-center gap-2">
                      <Check className="w-4 h-4 text-emerald-500 shrink-0 stroke-[2.5]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {isLoggedIn && (
                  <div className="mt-4 space-y-1">
                    <label className="block text-[11px] font-bold text-slate-700">
                      Mobile Number (for Cashfree receipt) <span className="text-red-500">*</span>
                    </label>
                    <div className="relative">
                      <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value.replace(/\D/g, '').slice(0, 10));
                          if (errorMsg) setErrorMsg('');
                        }}
                        placeholder="10-digit mobile number"
                        className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-[#6C28FE] focus:ring-1 focus:ring-[#6C28FE]/20"
                        required
                      />
                    </div>
                  </div>
                )}

                {errorMsg && (
                  <div className="mt-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-[11px] font-semibold flex flex-col gap-1.5">
                    <div className="flex items-start gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                    {pendingOrderId && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose?.();
                          navigate(`/payment/status?order_id=${encodeURIComponent(pendingOrderId)}`);
                        }}
                        className="inline-flex items-center gap-1 text-[#6C28FE] font-bold underline cursor-pointer self-start"
                      >
                        <span>Check Existing Order Status</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-[#6C28FE] to-[#4D1AE0] hover:brightness-105 active:scale-[0.99] text-white text-xs sm:text-sm font-bold text-center shadow-[0_4px_12px_rgba(108,40,254,0.3)] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Opening Cashfree...</span>
                    </>
                  ) : (
                    <>
                      <Crown className="w-4 h-4 text-yellow-300" />
                      <span>{isLoggedIn ? `Pay ₹${payableAmount} via Cashfree` : 'Sign In to Upgrade'}</span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-slate-400 flex items-center justify-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-500" />
                  <span>One-time pass · No auto-debit · Secured by Cashfree PG</span>
                </p>
              </div>
            </form>

            {/* Plan Comparison Table Section */}
            <div className="p-3.5 sm:p-5 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between space-y-3 sm:space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 bg-slate-200 px-2.5 py-0.5 rounded-full inline-block">
                    Feature Overview
                  </span>
                  <span className="text-[10px] text-slate-400 sm:hidden">
                    Swipe table →
                  </span>
                </div>

                <div className="overflow-x-auto -mx-1 px-1 pb-1">
                  <PlanComparisonTable plans={plans} />
                </div>
              </div>

              <div className="text-[11px] text-slate-500 text-center pt-2 border-t border-slate-200/60 leading-tight">
                Need custom institutional pricing? Email{' '}
                <a
                  href="mailto:info@fouriseindia.com?subject=Custom%20Institutional%20Pricing%20Inquiry"
                  className="font-bold text-[#6C28FE] hover:underline"
                >
                  info@fouriseindia.com
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
