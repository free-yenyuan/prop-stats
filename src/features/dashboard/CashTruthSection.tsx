import { CircleAlert, Info, Landmark, ReceiptText, ShieldCheck, Wallet } from 'lucide-react';
import { Badge, InfoHint, Panel } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { cn, formatMoney } from '@/lib/format';
import type { MetricSummary } from '@/lib/types';
import { CASH_TRUTH_HINT, PAYBACK_HINT } from './parts';
import { formatRangeLabel, moneyTone, signedMoney, toneTextClass } from './dashboard-utils';

interface PaybackView {
  hasBasis: boolean;
  percent: number;
  fillPct: number;
  complete: boolean;
  headline: string;
  detail: string;
  headlineClass: string;
  percentLabel: string;
  barClass: string;
}

function buildPayback(paidOut: number, totalCosts: number): PaybackView {
  if (totalCosts > 0) {
    const rawPercent = (paidOut / totalCosts) * 100;
    const percent = Math.max(0, Math.min(100, rawPercent));
    if (paidOut >= totalCosts) {
      const over = paidOut - totalCosts;
      return {
        hasBasis: true,
        percent: 100,
        fillPct: 100,
        complete: true,
        headline: '已回本',
        detail:
          over > 0
            ? `已超额回收 ${formatMoney(over)}，成本已全部覆盖。`
            : '实际到账出金刚好覆盖全部成本。',
        headlineClass: 'text-profit',
        percentLabel: '100%',
        barClass: 'bg-profit',
      };
    }
    const percentLabel =
      rawPercent > 0 && rawPercent < 10 ? `${rawPercent.toFixed(1)}%` : `${Math.floor(percent)}%`;
    return {
      hasBasis: true,
      percent,
      fillPct: percent,
      complete: false,
      headline: `还差 ${formatMoney(totalCosts - paidOut)} 回本`,
      detail:
        paidOut > 0
          ? `已回收 ${rawPercent < 10 ? rawPercent.toFixed(1) : Math.floor(rawPercent)}%，按实际到账净额抵扣成本。`
          : '尚无到账出金；到账后将按实际净额抵扣成本。',
      headlineClass: 'text-accent',
      percentLabel,
      barClass: 'bg-accent',
    };
  }

  if (totalCosts < 0) {
    return {
      hasBasis: false,
      percent: 100,
      fillPct: 100,
      complete: true,
      headline: '成本已返还',
      detail: `费用返还超过成本 ${formatMoney(-totalCosts)}，无需回本。`,
      headlineClass: 'text-profit',
      percentLabel: '—',
      barClass: 'bg-profit',
    };
  }

  if (paidOut > 0) {
    return {
      hasBasis: false,
      percent: 100,
      fillPct: 100,
      complete: true,
      headline: '零成本 · 已落袋',
      detail: `当前区间没有成本，到账 ${formatMoney(paidOut)} 全部为净回收。`,
      headlineClass: 'text-profit',
      percentLabel: '—',
      barClass: 'bg-profit',
    };
  }

  return {
    hasBasis: false,
    percent: 0,
    fillPct: 0,
    complete: false,
    headline: '尚无成本记录',
    detail: '记录成本与到账出金后，这里会显示回本进度。',
    headlineClass: 'text-ink-2',
    percentLabel: '—',
    barClass: 'bg-ink-4',
  };
}

export interface CashTruthSectionProps {
  summary: MetricSummary;
  rangeFrom: string | null;
  rangeTo: string | null;
}

export function CashTruthSection({ summary, rangeFrom, rangeTo }: CashTruthSectionProps) {
  const currency = useDisplayCurrency();
  const cashNet = summary.cashNetCents;
  const paidOut = summary.paidOutCents;
  const totalCosts = summary.totalCostsCents;
  const pendingOut = summary.pendingOutCents;
  const payback = buildPayback(paidOut, totalCosts);
  const tone = moneyTone(cashNet);

  const formula =
    totalCosts >= 0
      ? `实际到账 ${formatMoney(paidOut)} − 已支付成本 ${formatMoney(totalCosts)} = 已落袋 ${signedMoney(cashNet)}`
      : `实际到账 ${formatMoney(paidOut)} + 费用返还 ${formatMoney(-totalCosts)} = 已落袋 ${signedMoney(cashNet)}`;

  return (
    <section className="grid gap-4 lg:grid-cols-12" aria-label="现金真相与回本进度">
      <Panel
        padding="none"
        className="relative overflow-hidden lg:col-span-7 xl:col-span-8"
      >
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-line" />
        <div aria-hidden="true" className="absolute top-0 left-0 h-px w-28 bg-accent" />

        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <span className="micro-label text-accent">CASH TRUTH · 现金口径</span>
              <InfoHint content={CASH_TRUTH_HINT} label="了解已落袋净收益的计算方式" />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-3">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{formatRangeLabel(rangeFrom, rangeTo)}</span>
              <Badge tone={tone} dot size="sm">
                {tone === 'profit' ? '净流入' : tone === 'loss' ? '净流出' : '持平'}
              </Badge>
            </div>
          </div>

          <div className="mt-3 text-[13px] font-medium text-ink-2">已落袋净收益</div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div
              className={cn(
                'font-mono text-[34px] leading-[1.05] tracking-tight tabular-nums sm:text-[46px] xl:text-[54px]',
                toneTextClass(cashNet, 'text-ink'),
              )}
              data-testid="cash-net"
            >
              {signedMoney(cashNet)}
            </div>
            <span className="font-mono text-[11px] tracking-wide text-ink-3">{currency.code}</span>
          </div>
          <p className="mt-2 max-w-2xl text-xs leading-relaxed text-ink-3">
            已到账出金按实际到账净额计，减去全部交易成本。这是真正落袋的现金结果，不再乘分成。
          </p>

          {paidOut === 0 && totalCosts === 0 && (
            <div className="mt-3 flex items-start gap-2 rounded-md border border-line bg-surface-2/45 px-3 py-2 text-[11px] leading-relaxed text-ink-2">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
              <span>
                尚未登记出金与成本，已落袋暂为 {formatMoney(0)}。
                {summary.afterSplitPnlCents !== 0
                  ? `交易业绩中的分成后交易净收益 ${signedMoney(summary.afterSplitPnlCents)} 仅属于交易表现，实际出金到账后才计入现金。`
                  : '登记实际到账出金或成本后，这里会自动更新。'}
              </span>
            </div>
          )}

          <div className="mt-5 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-3">
            <div className="bg-surface-1 px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                <Landmark className="h-3.5 w-3.5" aria-hidden="true" />
                实际到账出金
              </div>
              <div
                className={cn(
                  'mt-1.5 font-mono text-[18px] leading-tight tracking-tight tabular-nums sm:text-[19px]',
                  paidOut > 0 ? 'text-profit' : 'text-ink-2',
                )}
              >
                {signedMoney(paidOut)}
              </div>
              <div className="mt-1 text-[10px] text-ink-3">已到账 · 实际净额</div>
            </div>
            <div className="bg-surface-1 px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />
                已支付成本
              </div>
              <div className="mt-1.5 font-mono text-[18px] leading-tight tracking-tight text-ink tabular-nums sm:text-[19px]">
                {formatMoney(totalCosts)}
              </div>
              <div className="mt-1 text-[10px] text-ink-3">100% 计入 · 含费用返还</div>
            </div>
            <div className="bg-surface-1 px-4 py-3">
              <div className="flex items-center gap-1.5 text-[11px] text-ink-3">
                <CircleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                在途出金
              </div>
              <div
                className={cn(
                  'mt-1.5 font-mono text-[18px] leading-tight tracking-tight tabular-nums sm:text-[19px]',
                  pendingOut > 0 ? 'text-warning' : 'text-ink-2',
                )}
              >
                {formatMoney(pendingOut)}
              </div>
              <div className="mt-1 text-[10px] text-ink-3">待处理申请 · 不计入已落袋</div>
            </div>
          </div>

          <div className="mt-3 font-mono text-[11px] leading-relaxed tracking-tight text-ink-3">
            {formula}
          </div>
        </div>
      </Panel>

      <Panel
        padding="md"
        className="flex flex-col lg:col-span-5 xl:col-span-4"
        bodyClassName="flex flex-1 flex-col"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="micro-label">PAYBACK · 成本回收</div>
            <h2 className="mt-1 text-[14px] font-semibold tracking-tight text-ink">回本进度</h2>
          </div>
          <InfoHint content={PAYBACK_HINT} label="了解回本进度的计算方式" />
        </div>

        <div className="mt-4 flex flex-1 flex-col">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <div
              className={cn(
                'font-mono text-[21px] font-medium leading-tight tracking-tight tabular-nums sm:text-[23px]',
                payback.headlineClass,
              )}
            >
              {payback.headline}
            </div>
            <div className="font-mono text-[17px] tabular-nums text-ink-2">{payback.percentLabel}</div>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-3">{payback.detail}</p>

          <div
            className="mt-4"
            role="progressbar"
            aria-label="回本进度"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={payback.hasBasis ? Math.round(payback.percent) : undefined}
            aria-valuetext={
              payback.hasBasis ? `${Math.round(payback.percent)}%，${payback.headline}` : payback.headline
            }
          >
            <div className="h-2 overflow-hidden rounded-full bg-surface-3">
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-500 ease-out',
                  payback.barClass,
                )}
                style={{ width: `${payback.fillPct}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-ink-3">
              <span>
                已到账{' '}
                <span className="font-mono tabular-nums text-ink-2">{formatMoney(paidOut)}</span>
              </span>
              <span>
                总成本{' '}
                <span className="font-mono tabular-nums text-ink-2">{formatMoney(totalCosts)}</span>
              </span>
            </div>
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2 rounded-md border border-line bg-surface-2/60 px-3 py-2 text-[11px] leading-snug text-ink-3">
          <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span>成本不参与分成；回本只看实际到账净额与已支付总成本。</span>
        </div>
      </Panel>
    </section>
  );
}
