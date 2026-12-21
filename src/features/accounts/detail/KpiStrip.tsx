import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { InfoHint } from '@/components/ui';
import type { AccountDetail } from '@/lib/types';
import { cn, formatDateDot, formatMoney } from '@/lib/format';
import { balanceStaleness, formatSignedMoney, pnlTextClass } from '../utils';

function KpiLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[11px] leading-4 font-medium tracking-[0.08em] text-ink-3">
        {children}
      </span>
      {hint}
    </div>
  );
}

interface StatCardProps {
  label: string;
  value: ReactNode;
  valueClass?: string;
  hint?: ReactNode;
  children?: ReactNode;
}

function StatCard({ label, value, valueClass, hint, children }: StatCardProps) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg border border-line bg-surface-1 px-4 py-3.5">
      <KpiLabel hint={hint}>{label}</KpiLabel>
      <div
        className={cn(
          'mt-1 font-mono text-[22px] leading-7 font-semibold tracking-tight tabular-nums sm:text-2xl',
          valueClass ?? 'text-ink',
        )}
      >
        {value}
      </div>
      {children && (
        <div className="mt-2 space-y-0.5 text-[11px] leading-4 text-ink-3">{children}</div>
      )}
    </div>
  );
}

export function KpiStrip({ detail }: { detail: AccountDetail }) {
  const { account } = detail;
  const s = account.summary;

  const totalCosts = s.totalCostsCents;
  const paidOut = s.paidOutCents;
  const recoverPct = totalCosts > 0 ? (paidOut / totalCosts) * 100 : 0;
  const clampedPct = Math.max(0, Math.min(100, recoverPct));
  const fullyRecovered = totalCosts > 0 && paidOut >= totalCosts;
  const remaining = Math.max(0, totalCosts - paidOut);
  const surplus = paidOut - totalCosts;

  const progressLabel =
    totalCosts <= 0
      ? '—'
      : recoverPct >= 100
        ? `${recoverPct.toFixed(recoverPct >= 1000 ? 0 : 1)}%`
        : `${clampedPct.toFixed(1)}%`;
  const progressClass =
    totalCosts <= 0 ? 'text-ink-3' : fullyRecovered ? 'text-profit' : 'text-accent';

  const staleness = balanceStaleness(account.latestBalanceDate, account.lastActivityDate);
  const balance = account.latestBalanceCents;
  const hasRefund = detail.costs.some((c) => c.category === 'refund');

  return (
    <section aria-label="账号关键指标" className="space-y-3">
      {/* Hero + three secondary numbers */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,1.17fr)]">
        {/* 已落袋净收益：equation + break-even progress */}
        <div className="flex min-w-0 flex-col rounded-lg border border-line-strong bg-surface-2/60 px-4 py-3.5 md:col-span-3 xl:col-span-1">
          <KpiLabel
            hint={
              <InfoHint
                label="已落袋净收益说明"
                content="已落袋净收益 = 实际到账出金（净额）− 总成本（扣除费用返还）。出金到账不再套用分成，成本 100% 由交易员承担。"
              />
            }
          >
            已落袋净收益
          </KpiLabel>
          <div
            className={cn(
              'mt-1 font-mono text-[30px] leading-9 font-semibold tracking-tight tabular-nums sm:text-[32px]',
              pnlTextClass(s.cashNetCents),
            )}
          >
            {formatSignedMoney(s.cashNetCents)}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] leading-5 text-ink-3">
            <span className="whitespace-nowrap">
              到账出金{' '}
              <span className="font-mono text-ink tabular-nums">{formatMoney(paidOut)}</span>
            </span>
            <span aria-hidden="true">−</span>
            <span className="whitespace-nowrap">
              总成本{' '}
              <span className="font-mono text-ink tabular-nums">{formatMoney(totalCosts)}</span>
            </span>
            <span aria-hidden="true">=</span>
            <span className="whitespace-nowrap">
              已落袋{' '}
              <span className={cn('font-mono font-medium tabular-nums', pnlTextClass(s.cashNetCents))}>
                {formatSignedMoney(s.cashNetCents)}
              </span>
            </span>
          </div>

          <div className="mt-auto border-t border-line-subtle pt-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <div className="flex items-baseline gap-1.5">
                <span className="micro-label">回本进度</span>
                <span className={cn('font-mono text-sm font-semibold tabular-nums', progressClass)}>
                  {progressLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px] leading-4 text-ink-3">
                {totalCosts <= 0 ? (
                  <span className="whitespace-nowrap">
                    {paidOut > 0 ? '无需回本 · 已到账均为净收益' : '暂无成本投入'}
                  </span>
                ) : fullyRecovered ? (
                  <>
                    <span className="whitespace-nowrap">
                      已到账{' '}
                      <span className="font-mono text-ink-2 tabular-nums">
                        {formatMoney(paidOut)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap">
                      / 总成本{' '}
                      <span className="font-mono text-ink-2 tabular-nums">
                        {formatMoney(totalCosts)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap font-medium text-profit">
                      已收回全部成本{surplus > 0 ? `，超出 ${formatSignedMoney(surplus)}` : ''}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="whitespace-nowrap">
                      已到账{' '}
                      <span className="font-mono text-ink-2 tabular-nums">
                        {formatMoney(paidOut)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap">
                      / 总成本{' '}
                      <span className="font-mono text-ink-2 tabular-nums">
                        {formatMoney(totalCosts)}
                      </span>
                    </span>
                    <span className="whitespace-nowrap">
                      还差{' '}
                      <span className="font-mono text-ink-2 tabular-nums">
                        {formatMoney(remaining)}
                      </span>{' '}
                      回本
                    </span>
                  </>
                )}
              </div>
            </div>
            {totalCosts > 0 && (
              <div
                className="mt-2"
                role="progressbar"
                aria-label="回本进度"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(clampedPct)}
                aria-valuetext={`已到账 ${formatMoney(paidOut)}，总成本 ${formatMoney(totalCosts)}，回本 ${clampedPct.toFixed(0)}%`}
              >
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-300',
                      fullyRecovered ? 'bg-profit' : 'bg-accent',
                    )}
                    style={{ width: `${clampedPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 到账出金（含在途） */}
        <StatCard
          label="到账出金（含在途）"
          value={formatMoney(paidOut)}
          hint={
            <InfoHint
              label="到账出金说明"
              content="到账出金只统计「已到账」出金的实际净额；待处理出金按申请毛额单独列示，不计入已落袋。"
            />
          }
        >
          <div>
            <span className="whitespace-nowrap">
              待处理出金{' '}
              <span className="font-mono text-ink tabular-nums">
                {formatMoney(s.pendingOutCents)}
              </span>
            </span>
          </div>
          <div>
            <span className="whitespace-nowrap">
              已到账部分申请毛额{' '}
              <span className="font-mono text-ink tabular-nums">
                {formatMoney(s.paidOutGrossCents)}
              </span>
            </span>
          </div>
        </StatCard>

        {/* 总成本 */}
        <StatCard label="总成本" value={formatMoney(totalCosts)}>
          <div>{detail.costs.length} 笔记录 · 100% 交易员承担</div>
          <div>{hasRefund ? '已扣减费用返还 · 不参与分成' : '不参与分成'}</div>
        </StatCard>

        {/* 分成后净收益（扣成本） */}
        <StatCard
          label="分成后净收益（扣成本）"
          value={formatSignedMoney(s.afterSplitNetCents)}
          valueClass={pnlTextClass(s.afterSplitNetCents)}
          hint={
            <InfoHint
              label="分成后净收益说明"
              content="分成后交易净收益按每日比例逐日四舍五入后加总，再扣除不由分成缩放的总成本。"
            />
          }
        >
          <div>
            分成后交易净收益{' '}
            <span className={cn('font-mono tabular-nums', pnlTextClass(s.afterSplitPnlCents))}>
              {formatSignedMoney(s.afterSplitPnlCents)}
            </span>
          </div>
          <div className="whitespace-nowrap">
            − 总成本{' '}
            <span className="font-mono text-ink tabular-nums">{formatMoney(totalCosts)}</span>
          </div>
        </StatCard>
      </div>

      {/* Compact trading performance + balance strip */}
      <div className="rounded-lg border border-line bg-surface-1 px-4 py-3">
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-3">
          <div className="min-w-0">
            <KpiLabel
              hint={
                <InfoHint
                  label="分成前后说明"
                  content="分成前 = 平仓盈亏 + 佣金 + 调整 + 手工 + 其他；分成后 = 每个交易日按当日生效比例四舍五入后加总（亏损日同样缩放）。均不含成本。"
                />
              }
            >
              分成前 → 分成后交易净收益
            </KpiLabel>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-1.5 font-mono text-sm leading-6 font-semibold tabular-nums xl:text-[15px]">
              <span className={pnlTextClass(s.preSplitPnlCents)}>
                {formatSignedMoney(s.preSplitPnlCents)}
              </span>
              <span className="text-ink-3" aria-hidden="true">
                →
              </span>
              <span className={pnlTextClass(s.afterSplitPnlCents)}>
                {formatSignedMoney(s.afterSplitPnlCents)}
              </span>
            </div>
            <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
              交易净收益（不含成本）· 分成后按日计算
            </div>
          </div>

          <div className="min-w-0 md:border-l md:border-line-subtle md:pl-5">
            <KpiLabel>交易天数</KpiLabel>
            <div className="mt-1 text-sm leading-6 font-medium text-ink">
              <span className="font-mono font-semibold tabular-nums">{s.tradingDays}</span>{' '}
              <span>
                个交易日（盈利{' '}
                <span className="font-mono font-semibold text-profit tabular-nums">
                  {s.profitableDays}
                </span>{' '}
                / 亏损{' '}
                <span className="font-mono font-semibold text-loss tabular-nums">
                  {s.lossDays}
                </span>
                ）
              </span>
            </div>
            <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
              按分成前盈亏统计
              {s.hasEstimatedDays && (
                <span className="ml-1 inline-flex items-center gap-1 text-warning">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  含交易估算日
                </span>
              )}
            </div>
          </div>

          <div className="min-w-0 md:border-l md:border-line-subtle md:pl-5">
            <KpiLabel>Tradovate 余额</KpiLabel>
            {balance !== null ? (
              <>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="font-mono text-base leading-6 font-semibold text-ink tabular-nums">
                    {formatMoney(balance)}
                  </span>
                  <span className="whitespace-nowrap text-[11px] leading-4 text-ink-3">
                    截至{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatDateDot(account.latestBalanceDate)}
                    </span>
                    {staleness.days !== null && staleness.days > 0
                      ? ` · ${staleness.days} 天前`
                      : staleness.days === 0
                        ? ' · 今日'
                        : ''}
                  </span>
                </div>
                {staleness.stale ? (
                  <div className="mt-0.5 flex items-start gap-1 text-[11px] leading-4 text-warning">
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    <span>
                      {staleness.behindActivity && account.lastActivityDate
                        ? `余额可能滞后：最近活动 ${formatDateDot(account.lastActivityDate)}`
                        : '余额快照已超过 3 天未更新'}
                    </span>
                  </div>
                ) : (
                  <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                    来自最新一笔 Cash History 流水
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="mt-1 font-mono text-base leading-6 text-ink-3">—</div>
                <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                  尚无现金流水的余额记录
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
