import { useCallback, useState } from 'react';
import { PageHeader, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import { formatCnyRate, useDisplayCurrency } from '@/lib/currency';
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

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1480px] pb-10">
      <PageHeader
        eyebrow="OVERVIEW · 总览"
        title="收益总览"
        subtitle="从交易表现到实际落袋，按区间核对交易盈亏、成本与出金，看清哪个账号真正在赚钱。"
        meta={
          <>
            <span>
              {currency.code === 'CNY'
                ? `显示 CNY · 1 USD = ${formatCnyRate(currency.cnyRateX10000)} CNY · 账本以 USD 记账`
                : '金额单位 USD'}
            </span>
            <span aria-hidden="true">·</span>
            <span>账号观察与最近动态为历史累计 / 最新记录</span>
          </>
        }
      />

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
        <DashboardOnboarding seeding={seeding} onSeedDemo={handleSeedDemo} />
      )}
    </div>
  );
}
