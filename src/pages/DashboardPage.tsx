import { useCallback, useState } from 'react';
import { useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { formatCnyRate, fxRateSourceLabel, useDisplayCurrency } from '@/lib/currency';
import {
  LEDGER_INVALIDATION,
  QUERY_KEYS,
  invalidateQueries,
  useApiQuery,
} from '@/lib/query';
import type { BootstrapResponse } from '@/lib/types';
import { DashboardOnboarding } from '@/features/dashboard/DashboardOnboarding';
import { DashboardError, DashboardSkeleton } from '@/features/dashboard/DashboardStates';
import { DashboardView } from '@/features/dashboard/DashboardView';
import {
  DateRangeFilter,
  useDashboardDateRange,
} from '@/features/dashboard/DateRangeFilter';

export default function DashboardPage() {
  const toast = useToast();
  const currency = useDisplayCurrency();
  const bootstrap = useApiQuery<BootstrapResponse>(QUERY_KEYS.bootstrap, () => api.getBootstrap());
  const { reload: reloadBootstrap } = bootstrap;
  const range = useDashboardDateRange();
  const [seeding, setSeeding] = useState(false);

  const handleSeedDemo = useCallback(async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      const result = await api.seedDemo();
      invalidateQueries(LEDGER_INVALIDATION);
      if (result.seeded) {
        toast.success('示例数据已载入', {
          description: '已创建 Apex Trader Funding 示例账号，并导入 Cash History 与 Performance 示例流水。',
        });
      } else {
        toast.info('账本中已有数据', {
          description: result.message ?? '未重复写入示例数据，请直接查看现有账本。',
        });
      }
      reloadBootstrap();
    } catch (err) {
      toast.error('载入示例数据失败', {
        description: err instanceof Error ? err.message : '请稍后重试。',
      });
    } finally {
      setSeeding(false);
    }
  }, [reloadBootstrap, seeding, toast]);

  const bootstrapLoading = bootstrap.loading && !bootstrap.data;
  const bootstrapFailed = Boolean(bootstrap.error) && !bootstrap.data;
  const hasAccounts = (bootstrap.data?.counts.accounts ?? 0) > 0;

  const fxMeta =
    currency.code === 'CNY'
      ? `显示 CNY · 1 USD = ${formatCnyRate(currency.cnyRateX10000)} CNY · ${fxRateSourceLabel(currency)} · 账本以 USD 记账`
      : '金额单位 USD';

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1480px] pb-8">
      <header className="mb-2.5 border-b border-line pb-2.5">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1.5">
          <div className="min-w-0">
            <div className="micro-label text-accent">TRADING DESK · OVERVIEW</div>
            <h1 className="mt-0.5 text-[20px] leading-tight font-semibold tracking-tight text-ink sm:text-[22px]">
              交易台总览
            </h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-3 sm:justify-end">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-profit" aria-hidden="true" />
              {fxMeta}
            </span>
            <span aria-hidden="true">·</span>
            <span>账号与动态不随区间变化</span>
          </div>
        </div>
      </header>

      {bootstrapLoading ? (
        <DashboardSkeleton includeFilter />
      ) : bootstrapFailed ? (
        <DashboardError message={bootstrap.error} onRetry={reloadBootstrap} />
      ) : hasAccounts ? (
        <>
          <DateRangeFilter range={range} />
          <DashboardView
            key={`${range.from ?? 'all'}:${range.to ?? 'all'}`}
            from={range.from}
            to={range.to}
          />
        </>
      ) : (
        <div className="mt-4">
          <DashboardOnboarding seeding={seeding} onSeedDemo={handleSeedDemo} />
        </div>
      )}
    </div>
  );
}
