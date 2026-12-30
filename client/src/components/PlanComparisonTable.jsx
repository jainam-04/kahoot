import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { getPlans } from '../services/infoService';
import { formatQuotaLabel } from '../utils/subscription';

function CellValue({ value, variant }) {
  if (typeof value === 'boolean') {
    return value ? (
      <Check className="h-3.5 w-3.5 text-emerald-500 mx-auto stroke-[2.5]" />
    ) : (
      <X className="h-3.5 w-3.5 text-slate-300 mx-auto stroke-[2]" />
    );
  }

  if (variant === 'pro') {
    return <span className="text-[#6C38FF] font-bold text-[11px] sm:text-xs">{value}</span>;
  }

  if (variant === 'enterprise') {
    return <span className="text-blue-600 font-bold text-[11px] sm:text-xs">{value}</span>;
  }

  return <span className="text-slate-600 text-[11px] sm:text-xs">{value}</span>;
}

export default function PlanComparisonTable({ plans: plansProp = null }) {
  const { data: fetchedPlans = [] } = useQuery({
    queryKey: ['public-plans'],
    queryFn: getPlans,
    staleTime: 60 * 1000,
    enabled: !plansProp,
  });

  const comparisonRows = useMemo(() => {
    const list = Array.isArray(plansProp) && plansProp.length > 0 ? plansProp : fetchedPlans;
    const bySlug = (slug) =>
      list.find((p) => String(p.slug || p.name || '').toLowerCase().includes(slug));

    const freePlan = bySlug('free');
    const proPlan = bySlug('pro');
    const entPlan = bySlug('enterprise');

    const freeQuizLimit = freePlan?.limits?.maxQuizzes !== undefined
      ? formatQuotaLabel(freePlan.limits.maxQuizzes, 'Quizzes')
      : '5 Quizzes';
    const proQuizLimit = proPlan?.limits?.maxQuizzes !== undefined
      ? formatQuotaLabel(proPlan.limits.maxQuizzes, 'Quizzes')
      : 'Unlimited';
    const entQuizLimit = entPlan?.limits?.maxQuizzes !== undefined
      ? formatQuotaLabel(entPlan.limits.maxQuizzes, 'Quizzes')
      : 'Unlimited';

    const freePlayers = freePlan?.limits?.maxPlayersPerGame !== undefined
      ? formatQuotaLabel(freePlan.limits.maxPlayersPerGame, 'Players')
      : '20 Players';
    const proPlayers = proPlan?.limits?.maxPlayersPerGame !== undefined
      ? formatQuotaLabel(proPlan.limits.maxPlayersPerGame, 'Players')
      : 'Unlimited';
    const entPlayers = entPlan?.limits?.maxPlayersPerGame !== undefined
      ? formatQuotaLabel(entPlan.limits.maxPlayersPerGame, 'Players')
      : 'Custom Unlimited';

    return [
      { feature: 'Quiz Limit', free: freeQuizLimit, pro: proQuizLimit, enterprise: entQuizLimit },
      { feature: 'Participant Limit', free: freePlayers, pro: proPlayers, enterprise: entPlayers },
      {
        feature: 'Analytics & Export Reports',
        free: freePlan?.limits?.advancedExportsEnabled ? 'Advanced PDF/Excel/CSV' : 'Basic',
        pro: proPlan?.limits?.advancedExportsEnabled ?? true ? 'Advanced PDF/Excel/CSV' : 'Basic',
        enterprise: 'Custom BI Export',
      },
      {
        feature: 'AI Quiz Generator',
        free: Boolean(freePlan?.limits?.aiGenerationEnabled),
        pro: proPlan?.limits?.aiGenerationEnabled ?? true,
        enterprise: true,
      },
      {
        feature: 'Question Bank & Custom Branding',
        free: Boolean(freePlan?.limits?.customBrandingEnabled),
        pro: proPlan?.limits?.customBrandingEnabled ?? true,
        enterprise: true,
      },
      { feature: 'Support Level', free: false, pro: 'Priority Email', enterprise: '24/7 Dedicated Manager' },
      {
        feature: 'API & Institution Admin Dashboard',
        free: Boolean(freePlan?.limits?.apiAccessEnabled),
        pro: Boolean(proPlan?.limits?.apiAccessEnabled),
        enterprise: entPlan?.limits?.apiAccessEnabled ?? true,
      },
    ];
  }, [plansProp, fetchedPlans]);

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full min-w-[320px] text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-200">
            <th className="py-2 px-2 text-[11px] sm:text-xs font-bold text-slate-600">Features</th>
            <th className="py-2 px-2 text-[11px] sm:text-xs font-bold text-center text-slate-600 bg-slate-100/70 rounded-t-md">Free</th>
            <th className="py-2 px-2 text-[11px] sm:text-xs font-extrabold text-center text-[#6C38FF] bg-purple-100/70 rounded-t-md">Pro</th>
            <th className="py-2 px-2 text-[11px] sm:text-xs font-bold text-center text-blue-600 bg-blue-50/70 rounded-t-md">Enterprise</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {comparisonRows.map((row, idx) => (
            <tr key={idx} className="hover:bg-slate-100/40 transition-colors">
              <td className="py-2 px-2 text-[11px] sm:text-xs font-medium text-slate-700 leading-tight">{row.feature}</td>
              <td className="py-2 px-2 text-center bg-slate-50/40">
                <CellValue value={row.free} variant="free" />
              </td>
              <td className="py-2 px-2 text-center bg-purple-50/40 font-semibold">
                <CellValue value={row.pro} variant="pro" />
              </td>
              <td className="py-2 px-2 text-center bg-blue-50/20">
                <CellValue value={row.enterprise} variant="enterprise" />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
