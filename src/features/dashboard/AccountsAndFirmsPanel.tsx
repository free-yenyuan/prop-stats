import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronRight, Users } from 'lucide-react';
import { AccountStatusBadge, EmptyState, Panel } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import {
  cn,
  formatDateCN,
  formatDateShort,
  formatMoney,
  formatSplitRate,
} from '@/lib/format';
import {
  SPLIT_SOURCE_LABELS,
  type AccountSummary,
  type FirmBreakdown,
} from '@/lib/types';
import { ActionLink } from './parts';
import { FirmsBreakdown } from './FirmsBreakdown';
import {
  signedMoney,
  sortAccountsByAfterSplit,
  toneTextClass,
} from './dashboard-utils';

const ACCOUNT_LIMIT = 6;

export interface AccountsAndFirmsPanelProps {
  accounts: AccountSummary[];
  firms: FirmBreakdown[];
  className?: string;
}

export function AccountsAndFirmsPanel({ accounts, firms, className }: AccountsAndFirmsPanelProps) {
  useDisplayCurrency();
  const sorted = useMemo(() => sortAccountsByAfterSplit(accounts), [accounts]);
  const visible = sorted.slice(0, ACCOUNT_LIMIT);
  const showFirmSummary = firms.length > 1;

  return (
    <Panel
      padding="none"
      className={cn('flex h-full min-w-0 flex-col', className)}
      bodyClassName="flex flex-1 flex-col"
      title="账号与机构"
      subtitle="按分成后净收益排序 · 历史累计不随区间变化"
      actions={
        <ActionLink
          to="/accounts"
          variant="ghost"
          size="sm"
          trailingIcon={<ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          全部账号
        </ActionLink>
      }
    >
      {showFirmSummary && <FirmsBreakdown firms={firms} />}

      {visible.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<Users className="h-4 w-4" aria-hidden="true" />}
            title="还没有账号"
            description="新建机构与账号后，这里会展示每个账号的现金、ROI 与交易表现。"
            action={
              <ActionLink to="/accounts?new=1" variant="secondary" size="sm">
                新建账号
              </ActionLink>
            }
          />
        </div>
      ) : (
        <ul className="divide-y divide-line-subtle">
          {visible.map((acc) => {
            const pre = acc.summary.preSplitPnlCents;
            const post = acc.summary.afterSplitPnlCents;
            const cashNet = acc.summary.cashNetCents;
            return (
              <li key={acc.id}>
                <Link
                  to={`/accounts/${acc.id}`}
                  className="group flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 transition-terminal hover:bg-white/[0.025] focus-visible:bg-white/[0.035] sm:px-5"
                >
                  <div className="min-w-[180px] flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="truncate text-[13.5px] font-medium text-ink transition-colors group-hover:text-accent">
                        {acc.name}
                      </span>
                      <AccountStatusBadge status={acc.status} size="sm" />
                      <span
                        className="inline-flex shrink-0 items-center rounded border border-line bg-surface-2/50 px-1.5 py-0.5 font-mono text-[11px] leading-none tabular-nums text-ink-2"
                        title={`${SPLIT_SOURCE_LABELS[acc.currentSplitSource]} · 当前分成`}
                      >
                        {formatSplitRate(acc.currentSplitBps)}
                      </span>
                    </div>
                    <div className="mt-1 truncate text-[11px] text-ink-3">
                      {acc.firmName}
                      {acc.accountTypeName ? ` · ${acc.accountTypeName}` : ''}
                    </div>
                  </div>

                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-x-5 gap-y-1.5">
                    <div className="min-w-[92px]">
                      <div className="micro-label whitespace-nowrap">已落袋净收益</div>
                      <div
                        className={cn(
                          'mt-1 font-mono text-[14px] leading-none font-medium whitespace-nowrap tabular-nums',
                          toneTextClass(cashNet),
                        )}
                      >
                        {signedMoney(cashNet)}
                      </div>
                    </div>

                    <div>
                      <div className="micro-label whitespace-nowrap">分成前 → 分成后</div>
                      <div className="mt-1 flex items-center gap-1.5 font-mono text-[11px] leading-none whitespace-nowrap tabular-nums">
                        <span className={toneTextClass(pre)}>{signedMoney(pre)}</span>
                        <ArrowRight className="h-3 w-3 shrink-0 text-ink-3" aria-hidden="true" />
                        <span className={cn('text-[12px] font-medium', toneTextClass(post))}>
                          {signedMoney(post)}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="micro-label whitespace-nowrap">Tradovate 余额</div>
                      <div className="mt-1 flex items-baseline gap-1.5 font-mono whitespace-nowrap tabular-nums">
                        <span className="text-[12px] text-ink-2">
                          {acc.latestBalanceCents == null ? '—' : formatMoney(acc.latestBalanceCents)}
                        </span>
                        <span
                          className="text-[11px] text-ink-3"
                          title={acc.latestBalanceDate ? formatDateCN(acc.latestBalanceDate) : undefined}
                        >
                          {acc.latestBalanceDate ? formatDateShort(acc.latestBalanceDate) : '暂无'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <ChevronRight
                    className="h-4 w-4 shrink-0 text-ink-3 transition-colors group-hover:text-accent"
                    aria-hidden="true"
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-line px-5 py-2.5 text-[11px] text-ink-3">
        <span>
          {accounts.length > ACCOUNT_LIMIT
            ? `显示前 ${visible.length} 个 · 共 ${accounts.length} 个账号`
            : `共 ${accounts.length} 个账号`}
        </span>
        <span>点击账号查看交易与分成明细</span>
      </div>
    </Panel>
  );
}
