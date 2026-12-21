import { InlineError, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { useDisplayCurrency } from '@/lib/currency';
import { useApiQuery } from '@/lib/query';
import type { DashboardResponse } from '@/lib/types';
import { AccountsAndFirmsPanel } from './AccountsAndFirmsPanel';
import { CashTruthSection } from './CashTruthSection';
import { CumulativeChartPanel } from './CumulativeChartPanel';
import { DailyPnlTape } from './DailyPnlTape';
import { DashboardError, DashboardSkeleton } from './DashboardStates';
import { RecentActivityPanel } from './RecentActivityPanel';

export interface DashboardViewProps {
  from: string | null;
  to: string | null;
}

export function DashboardView({ from, to }: DashboardViewProps) {
  useDisplayCurrency();
  const queryKey = `dashboard:${from ?? 'all'}:${to ?? 'all'}`;
  const { data, loading, error, reload } = useApiQuery<DashboardResponse>(queryKey, () =>
    api.getDashboard({ from, to }),
  );

  if (!data) {
    if (error) return <DashboardError message={error} onRetry={reload} />;
    return <DashboardSkeleton />;
  }

  return (
    <div aria-busy={loading || undefined} className="space-y-3.5">
      {error && (
        <InlineError compact message={`区间数据刷新失败：${error}`} onRetry={reload} />
      )}

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-[11px] text-ink-3"
        >
          <Spinner size="xs" label="正在更新区间数据" />
          正在更新区间数据…
        </div>
      )}

      <CashTruthSection summary={data.summary} />

      <div className="grid items-stretch gap-3.5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <CumulativeChartPanel data={data} from={from} to={to} className="h-full" />
        </div>
        <div className="min-w-0 lg:col-span-4">
          <DailyPnlTape rows={data.dailyPnl} className="h-full" />
        </div>
      </div>

      <div className="grid items-stretch gap-3.5 lg:grid-cols-12">
        <div className="min-w-0 lg:col-span-8">
          <AccountsAndFirmsPanel accounts={data.accounts} firms={data.firms} className="h-full" />
        </div>
        <div className="min-w-0 lg:col-span-4">
          <RecentActivityPanel items={data.recentActivity} className="h-full" />
        </div>
      </div>
    </div>
  );
}
