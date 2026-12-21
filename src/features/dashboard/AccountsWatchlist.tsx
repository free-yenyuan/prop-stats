import { useMemo, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Users } from 'lucide-react';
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
} from '@/lib/types';
import { ActionLink } from './parts';
import {
  signedMoney,
  sortAccountsByAfterSplit,
  toneTextClass,
} from './dashboard-utils';

const WATCHLIST_LIMIT = 6;

export interface AccountsWatchlistProps {
  accounts: AccountSummary[];
  /** Span the full row when the firms panel is hidden (single firm). */
  fullWidth?: boolean;
}

export function AccountsWatchlist({ accounts, fullWidth = false }: AccountsWatchlistProps) {
  useDisplayCurrency();
  const navigate = useNavigate();
  const sorted = useMemo(() => sortAccountsByAfterSplit(accounts), [accounts]);
  const visible = sorted.slice(0, WATCHLIST_LIMIT);

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>, accountId: string) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('a,button')) return;
    navigate(`/accounts/${accountId}`);
  };

  return (
    <Panel
      padding={visible.length === 0 ? 'md' : 'none'}
      className={fullWidth ? 'min-w-0' : 'min-w-0 xl:col-span-8'}
      title="账号观察"
      subtitle="按分成后净收益降序 · 账号历史累计（不随日期筛选变化）"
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
      {visible.length === 0 ? (
        <EmptyState
          compact
          icon={<Users className="h-4 w-4" aria-hidden="true" />}
          title="还没有账号"
          description="新建机构与账号后，这里会按分成后净收益展示表现最好的账号。"
          action={<ActionLink to="/accounts?new=1" variant="secondary" size="sm">新建账号</ActionLink>}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[660px] table-fixed border-collapse text-xs">
              <caption className="sr-only">账号表现观察列表，按分成后净收益降序排列</caption>
              <colgroup>
                <col style={{ width: '22%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '12%' }} />
                <col style={{ width: '26%' }} />
                <col style={{ width: '14%' }} />
                <col style={{ width: '14%' }} />
              </colgroup>
              <thead className="bg-surface-2/50 text-[11px] text-ink-3">
                <tr className="border-b border-line">
                  <th scope="col" className="py-2.5 pr-2 pl-5 text-left font-medium">
                    账号 / 机构
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">
                    状态
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-left font-medium">
                    分成
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">
                    分成前 → 分成后
                  </th>
                  <th scope="col" className="px-2 py-2.5 text-right font-medium">
                    已落袋
                  </th>
                  <th scope="col" className="py-2.5 pr-5 pl-2 text-right font-medium">
                    最新余额
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((acc) => {
                  const pre = acc.summary.preSplitPnlCents;
                  const post = acc.summary.afterSplitPnlCents;
                  const cashNet = acc.summary.cashNetCents;
                  return (
                    <tr
                      key={acc.id}
                      onClick={(event) => handleRowClick(event, acc.id)}
                      className="cursor-pointer border-b border-line-subtle transition-colors last:border-0 hover:bg-white/[0.025]"
                    >
                      <td className="py-3 pr-2 pl-5">
                        <Link
                          to={`/accounts/${acc.id}`}
                          className="block max-w-full truncate text-[13px] font-medium text-ink transition-colors hover:text-accent"
                          title={acc.name}
                        >
                          {acc.name}
                        </Link>
                        <div
                          className="mt-0.5 truncate text-[11px] text-ink-3"
                          title={
                            acc.accountTypeName ? `${acc.firmName} · ${acc.accountTypeName}` : acc.firmName
                          }
                        >
                          {acc.firmName}
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <AccountStatusBadge status={acc.status} size="sm" />
                      </td>
                      <td className="px-2 py-3">
                        <div className="font-mono text-xs tabular-nums text-ink">
                          {formatSplitRate(acc.currentSplitBps)}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-tight text-ink-3">
                          {SPLIT_SOURCE_LABELS[acc.currentSplitSource]}
                        </div>
                      </td>
                      <td className="px-2 py-3">
                        <div className="flex items-center justify-end gap-1 whitespace-nowrap font-mono text-[11px] tabular-nums xl:text-[11.5px]">
                          <span className={toneTextClass(pre)}>{signedMoney(pre)}</span>
                          <ArrowRight className="h-3 w-3 shrink-0 text-ink-3" aria-hidden="true" />
                          <span className={toneTextClass(post)}>{signedMoney(post)}</span>
                        </div>
                        <div className="mt-0.5 text-right text-[11px] text-ink-3">
                          {acc.summary.tradingDays} 个交易日
                        </div>
                      </td>
                      <td
                        className={cn(
                          'px-2 py-3 text-right font-mono text-xs font-medium whitespace-nowrap tabular-nums',
                          toneTextClass(cashNet),
                        )}
                      >
                        {signedMoney(cashNet)}
                      </td>
                      <td className="py-3 pr-5 pl-2 text-right">
                        <div
                          className="truncate font-mono text-[11.5px] tabular-nums text-ink"
                          title={acc.latestBalanceCents == null ? undefined : formatMoney(acc.latestBalanceCents)}
                        >
                          {acc.latestBalanceCents == null ? '—' : formatMoney(acc.latestBalanceCents)}
                        </div>
                        <div
                          className="mt-0.5 text-[11px] whitespace-nowrap text-ink-3"
                          title={acc.latestBalanceDate ? formatDateCN(acc.latestBalanceDate) : undefined}
                        >
                          {acc.latestBalanceDate ? formatDateShort(acc.latestBalanceDate) : '暂无余额'}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line px-5 py-2.5 text-[11px] text-ink-3">
            <span>
              显示前 {visible.length} 个，共 {accounts.length} 个账号
            </span>
            <span>点击行查看账号详情</span>
          </div>
        </>
      )}
    </Panel>
  );
}
