import { History, SlidersHorizontal } from 'lucide-react';
import {
  AccountStatusBadge,
  Badge,
  Button,
  EmptyState,
  InfoHint,
  Panel,
} from '@/components/ui';
import {
  ACCOUNT_STATUS_DESCRIPTIONS,
  ACCOUNT_STATUS_LABELS,
  SPLIT_SOURCE_LABELS,
  type AccountDetail,
} from '@/lib/types';
import { cn, computeAfterSplit, formatDateDot, formatMoney, formatSplitRate } from '@/lib/format';
import { historyStamp, sortSplitRates, sortStatusHistoryDesc } from '../utils';

export interface SplitStatusTabProps {
  detail: AccountDetail;
  onAdjustSplit: () => void;
}

export function SplitStatusTab({ detail, onAdjustSplit }: SplitStatusTabProps) {
  const { account, splitRates, statusHistory } = detail;
  const asc = sortSplitRates(splitRates);
  const currentRow = asc.length > 0 ? asc[asc.length - 1] : null;
  const rowsDesc = [...asc].reverse();
  const history = sortStatusHistoryDesc(statusHistory);
  const currentStatusIdx = history.findIndex((h) => h.status === account.status);

  const thBase = 'whitespace-nowrap px-3 py-2.5 text-[11px] font-medium tracking-wide text-ink-3';

  return (
    <div className="space-y-4">
      <Panel
        padding="none"
        title="分成比例历史"
        subtitle="按生效日期记录每次比例变化；每个交易日采用当日已生效的最新比例，历史日期不会被重算。"
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onAdjustSplit}
          >
            调整分成
          </Button>
        }
      >
        <div className="space-y-4 p-4">
          {/* Current effective summary */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent-line bg-accent-soft/40 px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5">
              <div className="micro-label">当前生效分成</div>
              <div className={cn('font-mono text-2xl font-semibold text-accent tabular-nums')}>
                {formatSplitRate(account.currentSplitBps)}
              </div>
              <Badge tone="accent" size="sm" dot>
                {SPLIT_SOURCE_LABELS[account.currentSplitSource]}
              </Badge>
              <Badge tone="neutral" size="sm" dot={false}>
                当前
              </Badge>
            </div>
            <div className="text-xs text-ink-3">
              生效日期{' '}
              <span className="font-mono tabular-nums text-ink-2">
                {formatDateDot(currentRow?.effectiveFrom ?? account.openedOn)}
              </span>
            </div>
          </div>

          {/* Effective-dated history table */}
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[640px] text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface-2/50">
                  <th scope="col" className={`${thBase} text-left`}>
                    生效日期
                  </th>
                  <th scope="col" className={`${thBase} text-right`}>
                    分成比例
                  </th>
                  <th scope="col" className={`${thBase} text-left`}>
                    来源
                  </th>
                  <th scope="col" className={`${thBase} text-left`}>
                    记录时间
                  </th>
                  <th scope="col" className={`${thBase} text-left`}>
                    状态
                  </th>
                </tr>
              </thead>
              <tbody>
                {rowsDesc.length === 0 ? (
                  <tr className="bg-accent-soft/30">
                    <td className="px-3 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                      {formatDateDot(account.openedOn)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-accent tabular-nums">
                      {formatSplitRate(account.currentSplitBps)}
                    </td>
                    <td className="px-3 py-2.5 text-ink-2">
                      {SPLIT_SOURCE_LABELS[account.currentSplitSource]}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-ink-3">
                      {historyStamp(account.createdAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge tone="accent" size="sm" dot>
                        当前
                      </Badge>
                    </td>
                  </tr>
                ) : (
                  rowsDesc.map((row) => {
                    const isCurrent = currentRow?.id === row.id;
                    return (
                      <tr
                        key={row.id}
                        className={cn(
                          'border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.02]',
                          isCurrent && 'bg-accent-soft/35 hover:bg-accent-soft/45',
                        )}
                      >
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                          {formatDateDot(row.effectiveFrom)}
                        </td>
                        <td
                          className={cn(
                            'whitespace-nowrap px-3 py-2.5 text-right font-mono font-semibold tabular-nums',
                            isCurrent ? 'text-accent' : 'text-ink',
                          )}
                        >
                          {formatSplitRate(row.splitBps)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-ink-2">
                          {SPLIT_SOURCE_LABELS[row.source]}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums text-ink-3">
                          {historyStamp(row.createdAt)}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2.5">
                          {isCurrent ? (
                            <Badge tone="accent" size="sm" dot>
                              当前
                            </Badge>
                          ) : (
                            <span className="text-xs text-ink-3">历史</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Accounting rules */}
          <div className="rounded-lg border border-line bg-surface-2/40 p-3.5">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-ink">
              分成计算规则
              <InfoHint
                label="分成计算规则说明"
                content="每日分成后盈亏按当日生效比例单独四舍五入到美分，再逐日加总，保证表格与合计精确到分。修改分成比例只影响生效日期及之后的交易日。"
              />
            </div>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-ink-2 marker:text-ink-3">
              <li>
                每日分成后盈亏 = 当日分成前盈亏 × 当日生效比例，四舍五入到美分；合计为逐日结果之和。
              </li>
              <li>
                <span className="font-medium text-ink">亏损日同样按比例缩放</span>：例如 {formatSplitRate(account.currentSplitBps)}{' '}
                分成下，当日 −$1,000.00 记为 −
                {formatMoney(Math.abs(computeAfterSplit(-100_000, account.currentSplitBps)))}（按四舍五入精确到分）。
              </li>
              <li>
                <span className="font-medium text-ink">成本 100% 由交易员承担</span>，不参与分成、不被比例缩放；「已落袋净收益」= 实际到账出金 − 总成本。
              </li>
              <li>
                调整分成只新增或覆盖对应生效日期的记录（来源为「{SPLIT_SOURCE_LABELS.account_override}」），不会改写其他日期或已记录的历史收益。
              </li>
            </ul>
          </div>
        </div>
      </Panel>

      <Panel
        padding="none"
        title="状态变更历史"
        subtitle="状态可随时手动切换，不设强制流转；每次切换都会立即记录，初始状态在创建账号时记录。"
        actions={<AccountStatusBadge status={account.status} size="sm" />}
      >
        {history.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              icon={<History className="h-4 w-4" aria-hidden="true" />}
              title="暂无状态变更记录"
              description="在页面顶部切换状态后，这里会按时间倒序记录每次变更。"
            />
          </div>
        ) : (
          <ol className="divide-y divide-line-subtle">
            {history.map((entry, idx) => {
              const isCurrent = idx === currentStatusIdx || (currentStatusIdx < 0 && idx === 0);
              return (
                <li
                  key={entry.id}
                  className={cn(
                    'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-4 py-3 transition-terminal hover:bg-white/[0.02]',
                    isCurrent && 'bg-accent-soft/25',
                  )}
                >
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <AccountStatusBadge status={entry.status} size="sm" />
                    {isCurrent ? (
                      <Badge size="sm" tone="accent" dot>
                        当前状态
                      </Badge>
                    ) : (
                      <span className="text-xs text-ink-3">历史状态</span>
                    )}
                    <span className="text-xs text-ink-3">
                      {ACCOUNT_STATUS_LABELS[entry.status]}：{ACCOUNT_STATUS_DESCRIPTIONS[entry.status]}
                    </span>
                  </div>
                  <time
                    dateTime={entry.changedAt}
                    className="shrink-0 font-mono text-xs tabular-nums text-ink-2"
                  >
                    {historyStamp(entry.changedAt)}
                  </time>
                </li>
              );
            })}
          </ol>
        )}
        <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink-3">
          状态仅用于标记账号生命周期：Eval / Funded / Live 计入活跃账号；已爆仓 / 已关闭不计入活跃账号，但仍保留全部收益、成本与出金数据。
        </p>
      </Panel>
    </div>
  );
}
