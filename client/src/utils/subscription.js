/**
 * Shared client-side subscription & feature entitlement helpers.
 * Actual enforcement is always performed authoritatively by the backend.
 */

export function isUserPro(user) {
  if (!user) return false;
  const tier = String(user.planTier || 'free').toLowerCase();
  const status = String(user.subscriptionStatus || 'free').toLowerCase();
  if (tier === 'free') return false;
  if (status !== 'active' && status !== 'cancelled') return false;
  if (user.subscriptionEndDate) {
    return new Date(user.subscriptionEndDate).getTime() > Date.now();
  }
  return true;
}

export function getEffectiveLimits(user) {
  const proActive = isUserPro(user);
  if (user?.limits && typeof user.limits === 'object') {
    return {
      maxQuizzes: user.limits.maxQuizzes ?? (proActive ? null : 5),
      maxPlayersPerGame: user.limits.maxPlayersPerGame ?? (proActive ? null : 20),
      aiGenerationEnabled: Boolean(user.limits.aiGenerationEnabled ?? proActive),
      advancedExportsEnabled: Boolean(user.limits.advancedExportsEnabled ?? proActive),
      customBrandingEnabled: Boolean(user.limits.customBrandingEnabled ?? proActive),
      questionBankEnabled: Boolean(user.limits.questionBankEnabled ?? proActive),
      apiAccessEnabled: Boolean(user.limits.apiAccessEnabled ?? (user.planTier === 'enterprise' && proActive)),
    };
  }
  return {
    maxQuizzes: proActive ? null : 5,
    maxPlayersPerGame: proActive ? null : 20,
    aiGenerationEnabled: proActive,
    advancedExportsEnabled: proActive,
    customBrandingEnabled: proActive,
    questionBankEnabled: proActive,
    apiAccessEnabled: user?.planTier === 'enterprise' && proActive,
  };
}

export function canUseFeature(user, featureKey) {
  const limits = getEffectiveLimits(user);
  return Boolean(limits[featureKey]);
}

export function formatQuotaLabel(val, noun = '') {
  if (val === null || val === undefined) {
    return noun ? `Unlimited ${noun}` : 'Unlimited';
  }
  return noun ? `${val} ${noun}` : String(val);
}

export function formatDateShort(dateVal) {
  if (!dateVal) return '—';
  const d = new Date(dateVal);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
