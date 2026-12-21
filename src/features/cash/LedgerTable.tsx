import {
  AlertTriangle,
  ArrowDownToLine,
  Pencil,
  Receipt,
  Trash2,
} from 'lucide-react';
import { Badge, IconButton, Tooltip } from '@/components/ui';
import { useDisplayCurrency } from '@/lib/currency';
import { useMediaQuery } from '@/lib/hooks';
import {
  cn,
  formatDateDot,
  formatDateShort,
  formatMoney,
  formatPercentBps,
  formatSplitRate,
} from '@/lib/format';
import {
  COST_CATEGORY_LABELS,
  type CostEntry,
  type PayoutEntry,
  type PayoutStatus,
} from '@/lib/types';
import {
  costCashFlowCents,
  formatSignedMoney,
  hasPayoutVariance,
  payoutActualRatioBps,
  payoutVarianceCents,
  type LedgerRow,
} from './ledger';

export interface LedgerTableProps {
  rows: ReadonlyArray<LedgerRow>;
  onEditCost: (cost: CostEntry) => void;
  onDeleteCost: (cost: CostEntry) => void;
  onEditPayout: (payout: PayoutEntry) => void;
  onDeletePayout: (payout: PayoutEntry) => void;
}

function TypeBadge({ kind }: { kind: LedgerRow['kind'] }) {
  if (kind === 'cost') {
    return (
      <Badge tone="neutral" size="sm" icon={<Receipt className="h-3 w-3" aria-hidden="true" />}>
        成本
      </Badge>
    );
  }
  return (
    <Badge tone="accent" size="sm" icon={<ArrowDownToLine className="h-3 w-3" aria-hidden="true" />}>
      出金
    </Badge>
  );
}

function PayoutStatusPill({ status }: { status: PayoutStatus }) {
  if (status === 'paid') {
    return (
      <Badge tone="profit" size="sm" dot>
        已到账
      </Badge>
    );
  }
  if (status === 'pending') {
    return (
      <Badge tone="warning" size="sm" dot>
        待处理
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" size="sm" dot>
      已取消
    </Badge>
  );
}

function CostAmount({ cost }: { cost: CostEntry }) {
  const isRefund = cost.category === 'refund';
  return (
    <div className="flex flex-col items-end">
      <span
        className={cn(
          'font-mono text-[13.5px] font-medium tabular-nums',
          isRefund ? 'text-profit' : 'text-loss',
        )}
      >
        {formatSignedMoney(costCashFlowCents(cost))}
      </span>
      <span className="mt-0.5 text-[11px] text-ink-3">
        {isRefund ? '返还 · 冲减成本' : '计入成本'}
      </span>
    </div>
  );
}

function PayoutVariance({
  payout,
  compact = false,
}: {
  payout: PayoutEntry;
  compact?: boolean;
}) {
  const diff = payoutVarianceCents(payout);
  if (diff === null) return null;
  const variance = hasPayoutVariance(payout);
  const ratio = payoutActualRatioBps(payout) ?? payout.actualRatioBps;

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]',
        compact ? 'justify-end' : 'mt-0.5 justify-end',
      )}
    >
      {ratio !== null && (
        <span className="text-ink-3">
          比例 <span className="font-mono tabular-nums text-ink-2">{formatPercentBps(ratio, 2)}</span>
        </span>
      )}
      {variance ? (
        <Tooltip
          content={`实际到账与预计到账（${formatMoney(payout.expectedNetCents)}，按 ${formatSplitRate(payout.expectedSplitBps)} 估算）相差 ${formatSignedMoney(diff)}。`}
        >
          <span
            tabIndex={0}
            className="inline-flex cursor-help items-center gap-1 rounded-[4px] border border-warning-line/70 bg-warning-soft/60 px-1.5 py-px font-mono text-[10.5px] font-medium tabular-nums text-warning"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {formatSignedMoney(diff)}
            <span className="sr-only">实际到账与预计到账存在差异</span>
          </span>
        </Tooltip>
      ) : (
        <span className="text-ink-4">与预计一致</span>
      )}
    </div>
  );
}

function PayoutAmounts({ payout }: { payout: PayoutEntry }) {
  const paid = payout.status === 'paid';
  const cancelled = payout.status === 'cancelled';
  const rateDateLabel = paid && payout.paidOn ? `到账日 ${formatDateShort(payout.paidOn)}` : `申请日 ${formatDateShort(payout.requestedOn)}`;

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-baseline gap-2">
        <span className="text-[10.5px] text-ink-3">申请</span>
        <span
          className={cn(
            'w-[100px] text-right font-mono text-[12.5px] tabular-nums',
            cancelled ? 'text-ink-4' : 'text-ink-2',
          )}
        >
          {formatMoney(payout.grossCents)}
        </span>
      </div>
      <div className="flex items-baseline gap-2">
        <Tooltip
          content={`按 ${formatSplitRate(payout.expectedSplitBps)} 估算（${rateDateLabel} 生效比例）`}
        >
          <span
            tabIndex={0}
            className="cursor-help text-[10.5px] text-ink-3 underline decoration-dotted decoration-ink-4/70 underline-offset-2"
          >
            预计
          </span>
        </Tooltip>
        <span
          className={cn(
            'w-[100px] text-right font-mono text-[12.5px] tabular-nums',
            cancelled ? 'text-ink-4' : 'text-ink-3',
          )}
        >
          {formatMoney(payout.expectedNetCents)}
        </span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-[10.5px] text-ink-3">实际</span>
        <span
          className={cn(
            'w-[100px] text-right font-mono text-[13.5px] font-medium tabular-nums',
            paid ? 'text-profit' : 'text-ink-4',
          )}
        >
          {paid && payout.netCents !== null ? formatMoney(payout.netCents) : '—'}
        </span>
      </div>
      {paid ? (
        <PayoutVariance payout={payout} />
      ) : (
        <div className="mt-0.5 text-[11px] text-ink-4">
          {payout.status === 'pending' ? '待到账 · 计入在途出金' : '已取消 · 不计入统计'}
        </div>
      )}
    </div>
  );
}

function RowActions({
  row,
  onEditCost,
  onDeleteCost,
  onEditPayout,
  onDeletePayout,
}: {
  row: LedgerRow;
  onEditCost: (cost: CostEntry) => void;
  onDeleteCost: (cost: CostEntry) => void;
  onEditPayout: (payout: PayoutEntry) => void;
  onDeletePayout: (payout: PayoutEntry) => void;
}) {
  const isCost = row.kind === 'cost';
  const kindLabel = isCost ? '成本' : '出金';
  return (
    <div className="flex items-center justify-end gap-0.5">
      <IconButton
        size="xs"
        variant="ghost"
        label={`编辑${kindLabel}记录`}
        title="编辑"
        icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={() => (isCost ? onEditCost(row.cost) : onEditPayout(row.payout))}
      />
      <IconButton
        size="xs"
        variant="ghost"
        label={`删除${kindLabel}记录`}
        title="删除"
        className="hover:bg-loss-soft hover:text-loss"
        icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
        onClick={() => (isCost ? onDeleteCost(row.cost) : onDeletePayout(row.payout))}
      />
    </div>
  );
}

function OrgCell({ row }: { row: LedgerRow }) {
  if (row.kind === 'cost') {
    return (
      <div className="min-w-0">
        <div className="text-[13px] leading-snug text-ink">
          {row.cost.accountName ? (
            <span className="block truncate">{row.cost.accountName}</span>
          ) : (
            <Badge tone="neutral" size="sm">
              机构级
            </Badge>
          )}
        </div>
        <div className="mt-0.5 truncate text-[11.5px] text-ink-3">{row.cost.firmName ?? '—'}</div>
      </div>
    );
  }
  return (
    <div className="min-w-0">
      <div className="truncate text-[13px] leading-snug text-ink">{row.payout.accountName}</div>
      <div className="mt-0.5 truncate text-[11.5px] text-ink-3">{row.payout.firmName}</div>
    </div>
  );
}

function DateCell({ row }: { row: LedgerRow }) {
  const sub =
    row.kind === 'payout' && row.payout.status === 'paid'
      ? `申请 ${formatDateShort(row.payout.requestedOn)}`
      : row.kind === 'payout'
        ? '申请日'
        : null;
  return (
    <div className="whitespace-nowrap">
      <div className="font-mono text-[12.5px] tabular-nums text-ink-2">{formatDateDot(row.date)}</div>
      {sub && <div className="mt-0.5 text-[11px] text-ink-4">{sub}</div>}
    </div>
  );
}

function LedgerCards({
  rows,
  onEditCost,
  onDeleteCost,
  onEditPayout,
  onDeletePayout,
}: LedgerTableProps) {
  return (
    <ul className="divide-y divide-line-subtle">
      {rows.map((row) => {
        const isCost = row.kind === 'cost';
        const cancelled = !isCost && row.payout.status === 'cancelled';
        const note = isCost ? row.cost.note : row.payout.note;
        return (
          <li
            key={row.key}
            className={cn('px-4 py-3.5 transition-terminal', cancelled ? 'bg-white/[0.012]' : 'hover:bg-white/[0.02]')}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <TypeBadge kind={row.kind} />
                {isCost ? (
                  <span
                    className={cn(
                      'text-xs',
                      row.cost.category === 'refund' ? 'font-medium text-profit' : 'text-ink-2',
                    )}
                  >
                    {COST_CATEGORY_LABELS[row.cost.category]}
                  </span>
                ) : (
                  <PayoutStatusPill status={row.payout.status} />
                )}
                <span className="font-mono text-[11.5px] tabular-nums text-ink-3">
                  {formatDateDot(row.date)}
                </span>
                {!isCost && row.payout.status === 'paid' && (
                  <span className="text-[11px] text-ink-4">· 申请 {formatDateShort(row.payout.requestedOn)}</span>
                )}
              </div>
              <div className="-mt-1 -mr-1 shrink-0">
                <RowActions
                  row={row}
                  onEditCost={onEditCost}
                  onDeleteCost={onDeleteCost}
                  onEditPayout={onEditPayout}
                  onDeletePayout={onDeletePayout}
                />
              </div>
            </div>

            <div className="mt-2 flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <OrgCell row={row} />
                {note && (
                  <p className="mt-1.5 text-xs leading-relaxed break-words text-ink-2">{note}</p>
                )}
              </div>
            </div>

            {isCost ? (
              <div className="mt-2.5 flex justify-end">
                <CostAmount cost={row.cost} />
              </div>
            ) : (
              <div className="mt-2.5 rounded-md border border-line-subtle bg-surface-2/35 px-3 py-2.5">
                <div className="grid grid-cols-3 gap-2 text-right">
                  <div>
                    <div className="text-[10.5px] text-ink-3">申请金额</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-[12.5px] tabular-nums',
                        cancelled ? 'text-ink-4' : 'text-ink-2',
                      )}
                    >
                      {formatMoney(row.payout.grossCents)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-ink-3">预计到账</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-[12.5px] tabular-nums',
                        cancelled ? 'text-ink-4' : 'text-ink-3',
                      )}
                    >
                      {formatMoney(row.payout.expectedNetCents)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10.5px] text-ink-3">实际到账</div>
                    <div
                      className={cn(
                        'mt-0.5 font-mono text-[13px] font-medium tabular-nums',
                        row.payout.status === 'paid' ? 'text-profit' : 'text-ink-4',
                      )}
                    >
                      {row.payout.status === 'paid' && row.payout.netCents !== null
                        ? formatMoney(row.payout.netCents)
                        : '—'}
                    </div>
                  </div>
                </div>
                {row.payout.status === 'paid' ? (
                  <div className="mt-2 border-t border-line-subtle pt-2">
                    <PayoutVariance payout={row.payout} compact />
                  </div>
                ) : (
                  <div className="mt-2 border-t border-line-subtle pt-2 text-right text-[11px] text-ink-4">
                    {row.payout.status === 'pending'
                      ? '待到账 · 计入在途出金'
                      : '已取消 · 不计入统计'}
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function LedgerTable(props: LedgerTableProps) {
  const { rows, onEditCost, onDeleteCost, onEditPayout, onDeletePayout } = props;
  const displayCurrency = useDisplayCurrency();
  const isWide = useMediaQuery('(min-width: 900px)', true);

  if (!isWide) {
    return <LedgerCards {...props} />;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[840px] border-collapse text-left" data-testid="cash-ledger-table">
        <caption className="sr-only">
          资金流水明细：成本与出金按日期倒序排列
        </caption>
        <thead>
          <tr className="border-b border-line bg-surface-2/30 text-[11px] tracking-[0.08em] text-ink-3 uppercase">
            <th scope="col" className="px-5 py-2.5 font-medium">日期</th>
            <th scope="col" className="px-3 py-2.5 font-medium">类型</th>
            <th scope="col" className="px-3 py-2.5 font-medium">机构 / 账号</th>
            <th scope="col" className="px-3 py-2.5 font-medium">分类 / 状态</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">金额 ({displayCurrency.code})</th>
            <th scope="col" className="px-3 py-2.5 font-medium">备注</th>
            <th scope="col" className="px-5 py-2.5 text-right font-medium">操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCost = row.kind === 'cost';
            const cancelled = !isCost && row.payout.status === 'cancelled';
            const note = isCost ? row.cost.note : row.payout.note;
            return (
              <tr
                key={row.key}
                data-row-kind={row.kind}
                className={cn(
                  'border-b border-line-subtle align-top transition-terminal last:border-b-0',
                  cancelled ? 'bg-white/[0.012] hover:bg-white/[0.024]' : 'hover:bg-white/[0.026]',
                )}
              >
                <td className="px-5 py-3.5">
                  <DateCell row={row} />
                </td>
                <td className="px-3 py-3.5">
                  <TypeBadge kind={row.kind} />
                </td>
                <td className="max-w-[190px] px-3 py-3.5">
                  <OrgCell row={row} />
                </td>
                <td className="px-3 py-3.5">
                  {isCost ? (
                    <div>
                      <div
                        className={cn(
                          'text-[12.5px] leading-snug',
                          row.cost.category === 'refund'
                            ? 'font-medium text-profit'
                            : 'text-ink-2',
                        )}
                      >
                        {COST_CATEGORY_LABELS[row.cost.category]}
                      </div>
                      <div className="mt-0.5 text-[11px] text-ink-4">
                        {row.cost.category === 'refund' ? '冲减总成本' : '计入总成本'}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <PayoutStatusPill status={row.payout.status} />
                      <div className="mt-1 text-[11px] text-ink-4">
                        {row.payout.status === 'paid'
                          ? '计入实际到账'
                          : row.payout.status === 'pending'
                            ? '计入在途出金'
                            : '不计入统计'}
                      </div>
                    </div>
                  )}
                </td>
                <td className="px-3 py-3.5 text-right">
                  {isCost ? <CostAmount cost={row.cost} /> : <PayoutAmounts payout={row.payout} />}
                </td>
                <td className="max-w-[190px] px-3 py-3.5">
                  {note ? (
                    <p
                      className="line-clamp-2 text-xs leading-relaxed text-ink-2"
                      title={note}
                    >
                      {note}
                    </p>
                  ) : (
                    <span className="text-xs text-ink-4">—</span>
                  )}
                </td>
                <td className="px-5 py-3">
                  <RowActions
                    row={row}
                    onEditCost={onEditCost}
                    onDeleteCost={onDeleteCost}
                    onEditPayout={onEditPayout}
                    onDeletePayout={onDeletePayout}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
