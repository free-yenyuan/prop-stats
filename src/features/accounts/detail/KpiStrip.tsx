import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { InfoHint } from '@/components/ui';
import type { AccountDetail } from '@/lib/types';
import { cn, formatDateDot, formatMoney } from '@/lib/format';
import { balanceStaleness, formatSignedMoney, pnlTextClass } from '../utils';

interface KpiCardProps {
  label: string;
  value: ReactNode;
  valueClass?: string;
  sub?: ReactNode;
  hint?: ReactNode;
  emphasis?: boolean;
  children?: ReactNode;
  className?: string;
}

function KpiCard({ label, value, valueClass, sub, hint, emphasis, children, className }: KpiCardProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col rounded-lg border bg-surface-1 px-4 py-3.5',
        emphasis ? 'border-line-strong bg-surface-2/60' : 'border-line',
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="micro-label">{label}</div>
        {hint}
      </div>
      <div
        className={cn(
          'mt-1.5 font-mono leading-tight font-semibold tracking-tight tabular-nums break-words',
          emphasis ? 'text-[26px] sm:text-[28px]' : 'text-xl',
          valueClass ?? 'text-ink',
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-1.5 text-xs leading-relaxed text-ink-3">{sub}</div>}
      {children}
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

  const staleness = balanceStaleness(account.latestBalanceDate, account.lastActivityDate);
  const balance = account.latestBalanceCents;

  const progressLabel =
    totalCosts <= 0
      ? '—'
      : recoverPct >= 100
        ? `${recoverPct.toFixed(recoverPct >= 1000 ? 0 : 1)}%`
        : `${clampedPct.toFixed(1)}%`;

  return (
    <section aria-label="账号关键指标" className="space-y-3">
      {/* Row 1: cash truth + payout + cost + after-split net */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          emphasis
          label="已落袋净收益"
          value={formatSignedMoney(s.cashNetCents)}
          valueClass={pnlTextClass(s.cashNetCents)}
          sub={
            <>
              <span className="inline-block whitespace-nowrap">
                到账出金 <span className="font-mono tabular-nums text-ink-2">{formatMoney(paidOut)}</span>
              </span>{' '}
              <span className="inline-block whitespace-nowrap">
                − 总成本 <span className="font-mono tabular-nums text-ink-2">{formatMoney(totalCosts)}</span>
              </span>
            </>
          }
          hint={
            <InfoHint
              label="已落袋净收益说明"
              content="已落袋净收益 = 实际到账出金（净额）− 总成本（扣除费用返还）。出金到账不再套用分成，成本 100% 由交易员承担。"
            />
          }
        />

        <KpiCard
          label="到账出金"
          value={formatMoney(paidOut)}
          valueClass="text-ink"
          sub={
            <>
              <span className="inline-block whitespace-nowrap">
                待处理出金{' '}
                <span
                  className={cn(
                    'font-mono tabular-nums',
                    s.pendingOutCents > 0 ? 'text-warning' : 'text-ink-3',
                  )}
                >
                  {formatMoney(s.pendingOutCents)}
                </span>
              </span>
              <span className="block whitespace-nowrap">
                已到账部分申请毛额{' '}
                <span className="font-mono tabular-nums text-ink-2">
                  {formatMoney(s.paidOutGrossCents)}
                </span>
              </span>
            </>
          }
          hint={
            <InfoHint
              label="到账出金说明"
              content="到账出金只统计状态为「已到账」的出金实际净额；待处理出金按申请毛额单独展示，不计入已落袋。"
            />
          }
        />

        <KpiCard
          label="总成本"
          value={formatMoney(totalCosts)}
          valueClass="text-ink"
          sub={
            <>
              {detail.costs.length} 笔记录 · 100% 由交易员承担
              <span className="block">已扣除「费用返还」金额</span>
            </>
          }
        />

        <KpiCard
          label="分成后净收益（扣成本）"
          value={formatSignedMoney(s.afterSplitNetCents)}
          valueClass={pnlTextClass(s.afterSplitNetCents)}
          sub={
            <>
              <span className="block">
                分成后交易净收益{' '}
                <span className={cn('font-mono tabular-nums', pnlTextClass(s.afterSplitPnlCents))}>
                  {formatSignedMoney(s.afterSplitPnlCents)}
                </span>
              </span>
              <span className="block whitespace-nowrap">
                − 总成本{' '}
                <span className="font-mono tabular-nums text-ink-2">{formatMoney(totalCosts)}</span>
              </span>
            </>
          }
          hint={
            <InfoHint
              label="分成后净收益说明"
              content="分成后交易净收益按每日比例逐日四舍五入后加总，再扣除不由分成缩放的总成本。"
            />
          }
        />
      </div>

      {/* Row 2: pre → post split, Tradovate balance, break-even progress */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <KpiCard
          label="分成前 → 分成后交易净收益"
          value={
            <span className="flex flex-wrap items-baseline gap-x-1.5 text-lg sm:text-xl">
              <span className={pnlTextClass(s.preSplitPnlCents)}>{formatSignedMoney(s.preSplitPnlCents)}</span>
              <span className="text-ink-3" aria-hidden="true">
                →
              </span>
              <span className={pnlTextClass(s.afterSplitPnlCents)}>{formatSignedMoney(s.afterSplitPnlCents)}</span>
            </span>
          }
          sub={
            <>
              交易净收益（不含成本）· {s.tradingDays} 个交易日（盈利 {s.profitableDays} / 亏损 {s.lossDays}）
            </>
          }
          hint={
            <InfoHint
              label="分成前后说明"
              content="分成前 = 平仓盈亏 + 佣金 + 调整 + 手工 + 其他；分成后 = 每个交易日按当日生效比例四舍五入后加总（亏损日同样缩放）。"
            />
          }
        />

        <KpiCard
          label="Tradovate 余额"
          value={
            balance !== null ? (
              formatMoney(balance)
            ) : (
              <span className="text-ink-3">—</span>
            )
          }
          valueClass={balance !== null ? 'text-ink' : undefined}
          sub={
            balance !== null && account.latestBalanceDate ? (
              <>
                截至 <span className="font-mono tabular-nums text-ink-2">{formatDateDot(account.latestBalanceDate)}</span>
                {staleness.days !== null && staleness.days > 0
                  ? ` · ${staleness.days} 天前`
                  : staleness.days === 0
                    ? ' · 今日'
                    : ''}
                <span className="block">来自最新一笔 Cash History 流水的交易后余额</span>
              </>
            ) : (
              '尚无现金流水的余额记录（导入 Cash History 后显示）'
            )
          }
        >
          {balance !== null && staleness.stale && (
            <div className="mt-2 flex items-start gap-1.5 rounded-md border border-warning-line bg-warning-soft px-2 py-1.5 text-[11px] leading-snug text-warning">
              <AlertTriangle className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                {staleness.behindActivity && account.lastActivityDate
                  ? `余额快照滞后：最近活动 ${formatDateDot(account.lastActivityDate)} 晚于余额日期。`
                  : '余额快照已超过 3 天未更新，可能未反映最新流水。'}
              </span>
            </div>
          )}
        </KpiCard>

        <KpiCard
          label="回本进度"
          value={
            totalCosts <= 0 ? (
              <span className="text-ink-3">—</span>
            ) : (
              <span className={fullyRecovered ? 'text-profit' : 'text-accent'}>{progressLabel}</span>
            )
          }
          sub={
            totalCosts <= 0 ? (
              paidOut > 0 ? (
                <>暂无成本投入，已到账 {formatMoney(paidOut)} 均为净收益</>
              ) : (
                '暂无成本投入，无需回本'
              )
            ) : fullyRecovered ? (
              <>
                <span className="inline-block whitespace-nowrap">
                  已到账 <span className="font-mono tabular-nums text-ink-2">{formatMoney(paidOut)}</span>
                </span>{' '}
                <span className="inline-block whitespace-nowrap">
                  / 总成本 <span className="font-mono tabular-nums text-ink-2">{formatMoney(totalCosts)}</span>
                </span>
                <span className="block text-profit">
                  已收回全部成本
                  <span className="whitespace-nowrap">
                    {surplus > 0 ? `，超出 ${formatSignedMoney(surplus)}` : ''}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className="inline-block whitespace-nowrap">
                  已到账 <span className="font-mono tabular-nums text-ink-2">{formatMoney(paidOut)}</span>
                </span>{' '}
                <span className="inline-block whitespace-nowrap">
                  / 总成本 <span className="font-mono tabular-nums text-ink-2">{formatMoney(totalCosts)}</span>
                </span>
                <span className="block">
                  <span className="whitespace-nowrap">
                    还差 <span className="font-mono tabular-nums text-ink-2">{formatMoney(remaining)}</span>
                  </span>{' '}
                  回本（按实际到账出金计）
                </span>
              </>
            )
          }
        >
          {totalCosts > 0 && (
            <div
              className="mt-2.5"
              role="progressbar"
              aria-label="回本进度"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(clampedPct)}
              aria-valuetext={`已到账 ${formatMoney(paidOut)}，总成本 ${formatMoney(totalCosts)}，回本 ${clampedPct.toFixed(0)}%`}
            >
              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-3">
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
        </KpiCard>
      </div>
    </section>
  );
}
