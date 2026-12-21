import { InlineError, Spinner } from '@/components/ui';
import { api } from '@/lib/api';
import { useDisplayCurrency } from '@/lib/currency';
import { useApiQuery } from '@/lib/query';
import type { DashboardResponse } from '@/lib/types';
import { AccountsWatchlist } from './AccountsWatchlist';
import { CashTruthSection } from './CashTruthSection';
import { CumulativeChartPanel } from './CumulativeChartPanel';
import { DailyPnlPanel } from './DailyPnlPanel';
import { DashboardError, DashboardSkeleton } from './DashboardStates';
import { FirmsBreakdown } from './FirmsBreakdown';
import { RecentActivityPanel } from './RecentActivityPanel';
import { TradingPerformanceSection } from './TradingPerformanceSection';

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

  const showFirms = data.firms.length > 1;

  return (
    <div aria-busy={loading || undefined} className="space-y-4">
      {error && (
        <InlineError compact message={`区间数据刷新失败：${error}`} onRetry={reload} />
      )}

      {loading && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-xs text-ink-3"
        >
          <Spinner size="xs" label="正在更新区间数据" />
          正在更新区间数据…
        </div>
      )}

      <CashTruthSection summary={data.summary} rangeFrom={from} rangeTo={to} />
      <TradingPerformanceSection summary={data.summary} />
      <CumulativeChartPanel data={data} from={from} to={to} />
      <DailyPnlPanel rows={data.dailyPnl} />

      <div className={showFirms ? 'grid items-start gap-4 xl:grid-cols-12' : 'grid items-start gap-4'}>
        <AccountsWatchlist accounts={data.accounts} fullWidth={!showFirms} />
        {showFirms && <FirmsBreakdown firms={data.firms} />}
      </div>

      <RecentActivityPanel items={data.recentActivity} />
    </div>
  );
}
