import { AlertTriangle, BadgeCheck, Pencil, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  Panel,
  type BadgeTone,
} from '@/components/ui';
import {
  COST_CATEGORY_LABELS,
  PAYOUT_STATUS_LABELS,
  type AccountDetail,
  type CostEntry,
  type PayoutEntry,
  type PayoutStatus,
} from '@/lib/types';
import { cn, formatDateDot, formatMoney, formatSplitRate } from '@/lib/format';
import { formatSignedMoney } from '../utils';

export interface CostsPayoutsTabProps {
  detail: AccountDetail;
  onEditCost: (cost: CostEntry) => void;
  onDeleteCost: (cost: CostEntry) => void;
  onEditPayout: (payout: PayoutEntry) => void;
  onDeletePayout: (payout: PayoutEntry) => void;
  /** Opens the payout sheet directly in 已到账 mode with an empty actual net. */
  onMarkPayoutPaid: (payout: PayoutEntry) => void;
}

const PAYOUT_TONES: Record<PayoutStatus, BadgeTone> = {
  pending: 'warning',
  paid: 'profit',
  cancelled: 'neutral',
};

function PayoutVarianceHint({ payout }: { payout: PayoutEntry }) {
  if (payout.status !== 'paid' || payout.netCents === null) return null;
  const diff = payout.netCents - payout.expectedNetCents;
  const actualRatio = payout.actualRatioBps ?? 0;
  if (diff === 0 && actualRatio === payout.expectedSplitBps) {
    return (
      <p className="mt-1 text-xs leading-relaxed text-ink-3">
        实际比例 <span className="font-mono tabular-nums">{formatSplitRate(actualRatio)}</span> · 与估算一致
      </p>
    );
  }
  return (
    <div className="mt-1.5 flex items-start gap-1.5 rounded-md border border-warning-line bg-warning-soft px-2 py-1.5 text-[11px] leading-relaxed text-warning">
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>
        实际比例 <span className="font-mono tabular-nums">{formatSplitRate(actualRatio)}</span>，与估算（
        {formatSplitRate(payout.expectedSplitBps)} · {formatMoney(payout.expectedNetCents)}）相差{' '}
        <span className="font-mono font-medium tabular-nums">{formatSignedMoney(diff)}</span>
        ；将按实际净额 {formatMoney(payout.netCents)} 计入已落袋。
      </span>
    </div>
  );
}

export function CostsPayoutsTab({
  detail,
  onEditCost,
  onDeleteCost,
  onEditPayout,
  onDeletePayout,
  onMarkPayoutPaid,
}: CostsPayoutsTabProps) {
  const { account, costs, payouts } = detail;
  const s = account.summary;
  const hasRefund = costs.some((c) => c.category === 'refund');

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* Costs */}
      <Panel
        padding="none"
        title="成本记录"
        subtitle={`共 ${costs.length} 笔 · 100% 由交易员承担，不参与分成`}
        footer={
          costs.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
              <span>{hasRefund ? '费用返还已冲减' : '按发生日期倒序'}</span>
              <span>
                总成本（净额）{' '}
                <span className="font-mono text-sm font-semibold text-ink tabular-nums">
                  {formatMoney(s.totalCostsCents)}
                </span>
              </span>
            </div>
          ) : undefined
        }
      >
        {costs.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              title="暂无成本记录"
              description="使用页头「记成本」添加购买、激活、重置、月费、数据费等支出；费用返还可冲减总成本。"
            />
          </div>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {costs.map((c) => {
              const isRefund = c.category === 'refund';
              const categoryLabel = COST_CATEGORY_LABELS[c.category];
              return (
                <li
                  key={c.id}
                  className="group flex items-start gap-3 px-4 py-3 transition-terminal hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[13px] font-medium text-ink">{categoryLabel}</span>
                      {isRefund && (
                        <Badge size="sm" tone="profit">
                          冲减成本
                        </Badge>
                      )}
                      <span className="font-mono text-[11px] tabular-nums text-ink-3">
                        {formatDateDot(c.incurredOn)}
                      </span>
                    </div>
                    {c.note && (
                      <p className="mt-1 text-xs leading-relaxed break-words text-ink-3">{c.note}</p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <span
                      className={cn(
                        'mr-1 font-mono text-[13px] font-medium tabular-nums',
                        isRefund ? 'text-profit' : 'text-loss',
                      )}
                    >
                      {isRefund
                        ? `+${formatMoney(c.amountCents)}`
                        : `−${formatMoney(c.amountCents)}`}
                    </span>
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={`编辑成本：${categoryLabel} ${formatDateDot(c.incurredOn)}`}
                      icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => onEditCost(c)}
                    />
                    <IconButton
                      size="sm"
                      variant="ghost"
                      label={`删除成本：${categoryLabel} ${formatDateDot(c.incurredOn)}`}
                      className="hover:bg-loss-soft hover:text-loss"
                      icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => onDeleteCost(c)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      {/* Payouts */}
      <Panel
        padding="none"
        title="出金记录"
        subtitle={`共 ${payouts.length} 笔 · 已到账按实际净额计入已落袋`}
        footer={
          payouts.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
              <span>
                已到账（净额）{' '}
                <span className="font-mono text-sm font-semibold text-profit tabular-nums">
                  {formatMoney(s.paidOutCents)}
                </span>
              </span>
              <span>
                待处理（申请毛额）{' '}
                <span
                  className={cn(
                    'font-mono text-sm font-semibold tabular-nums',
                    s.pendingOutCents > 0 ? 'text-ink' : 'text-ink-3',
                  )}
                >
                  {formatMoney(s.pendingOutCents)}
                </span>
              </span>
            </div>
          ) : undefined
        }
      >
        {payouts.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              title="暂无出金记录"
              description="使用页头「记出金」记录出金申请；待到账后按银行实际净额标记到账。"
            />
          </div>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {payouts.map((p) => {
              const statusLabel = PAYOUT_STATUS_LABELS[p.status];
              const rightAmount =
                p.status === 'paid' && p.netCents !== null
                  ? formatMoney(p.netCents)
                  : formatMoney(p.grossCents);
              const rightCaption =
                p.status === 'paid' ? '实际到账净额' : p.status === 'pending' ? '申请毛额' : '不计入收益';
              return (
                <li
                  key={p.id}
                  className="group flex items-start gap-3 px-4 py-3 transition-terminal hover:bg-white/[0.02]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge size="sm" tone={PAYOUT_TONES[p.status]} dot>
                        {statusLabel}
                      </Badge>
                      <span className="text-xs text-ink-2">
                        申请{' '}
                        <span className="font-mono tabular-nums text-ink-2">
                          {formatDateDot(p.requestedOn)}
                        </span>
                        {p.status === 'paid' && p.paidOn && (
                          <>
                            {' '}
                            → 到账{' '}
                            <span className="font-mono tabular-nums text-ink-2">
                              {formatDateDot(p.paidOn)}
                            </span>
                          </>
                        )}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-ink-3">
                        毛额 {formatMoney(p.grossCents)}
                      </span>
                    </div>

                    {p.status === 'paid' && p.netCents !== null && (
                      <p className="mt-1 text-xs leading-relaxed text-ink-2">
                        实际到账{' '}
                        <span className="font-mono font-medium text-profit tabular-nums">
                          {formatMoney(p.netCents)}
                        </span>
                        <span className="mx-1.5 text-ink-3" aria-hidden="true">
                          ·
                        </span>
                        预计到账{' '}
                        <span className="font-mono tabular-nums">
                          {formatMoney(p.expectedNetCents)}
                        </span>
                        <span className="text-ink-3">
                          （按 {formatSplitRate(p.expectedSplitBps)} 计）
                        </span>
                      </p>
                    )}

                    {p.status === 'pending' && (
                      <>
                        <p className="mt-1 text-xs leading-relaxed text-ink-2">
                          预计到账{' '}
                          <span className="font-mono tabular-nums">
                            {formatMoney(p.expectedNetCents)}
                          </span>
                          <span className="text-ink-3">
                            （按 {formatSplitRate(p.expectedSplitBps)} 估算，参考）
                          </span>
                        </p>
                        <p className="mt-0.5 text-[11px] leading-relaxed text-ink-3">
                          待到账 · 到账后按银行实际净额「标记到账」。
                        </p>
                      </>
                    )}

                    {p.status === 'cancelled' && (
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-3">
                        已取消 · 不计入任何收益指标。
                      </p>
                    )}

                    <PayoutVarianceHint payout={p} />

                    {p.note && (
                      <p className="mt-1 text-xs leading-relaxed break-words text-ink-3">{p.note}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-2">
                    <div className="text-right">
                      <div
                        className={cn(
                          'font-mono text-[13px] font-medium tabular-nums',
                          p.status === 'paid'
                            ? 'text-profit'
                            : p.status === 'pending'
                              ? 'text-ink'
                              : 'text-ink-3',
                        )}
                      >
                        {rightAmount}
                      </div>
                      <div className="text-[11px] text-ink-3">{rightCaption}</div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {p.status === 'pending' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          className="mr-1"
                          icon={<BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />}
                          aria-label={`标记到账：${p.accountName} · 申请毛额 ${formatMoney(p.grossCents)} · ${formatDateDot(p.requestedOn)}`}
                          onClick={() => onMarkPayoutPaid(p)}
                        >
                          标记到账
                        </Button>
                      )}
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`编辑出金：${statusLabel} ${formatDateDot(p.requestedOn)}`}
                        icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => onEditPayout(p)}
                      />
                      <IconButton
                        size="sm"
                        variant="ghost"
                        label={`删除出金：${statusLabel} ${formatDateDot(p.requestedOn)}`}
                        className="hover:bg-loss-soft hover:text-loss"
                        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                        onClick={() => onDeletePayout(p)}
                      />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <div className="xl:col-span-2">
        <p className="rounded-lg border border-line bg-surface-1/70 px-4 py-3 text-xs leading-relaxed text-ink-3">
          口径：已落袋净收益 = 已到账出金实际净额 − 总成本（已扣费用返还）；待处理按申请毛额单列，已取消不计入。出金按实际到账入账，不再套用分成；成本 100% 由交易员承担。
        </p>
      </div>
    </div>
  );
}
