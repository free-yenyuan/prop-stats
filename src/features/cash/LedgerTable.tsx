import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  Pencil,
  Receipt,
  Trash2,
} from 'lucide-react';
import { Badge, Button, IconButton, Tooltip } from '@/components/ui';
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
  onMarkPayoutPaid: (payout: PayoutEntry) => void;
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
          'font-mono text-[13.5px] leading-[1.3] font-medium tabular-nums',
          isRefund ? 'text-profit' : 'text-loss',
        )}
      >
        {formatSignedMoney(costCashFlowCents(cost))}
      </span>
      <span className="mt-0.5 text-[11px] leading-4 text-ink-3">
        {isRefund ? '返还 · 冲减成本' : '计入成本'}
      </span>
    </div>
  );
}

function PayoutMeta({ payout }: { payout: PayoutEntry }) {
  if (payout.status !== 'paid') {
    return (
      <div className="mt-0.5 text-right text-[11px] leading-4 text-ink-3">
        {payout.status === 'pending' ? '待到账 · 计入在途' : '已取消 · 不计入统计'}
      </div>
    );
  }

  const diff = payoutVarianceCents(payout);
  const variance = hasPayoutVariance(payout);
  const ratio = payoutActualRatioBps(payout) ?? payout.actualRatioBps;

  return (
    <div className="mt-0.5 flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-[11px] leading-4">
      {ratio !== null && (
        <span className="text-ink-3">
          比例 <span className="font-mono tabular-nums text-ink-2">{formatPercentBps(ratio, 2)}</span>
        </span>
      )}
      {diff === null ? null : variance ? (
        <Tooltip
          content={`实际到账与预计到账（${formatMoney(payout.expectedNetCents)}，按 ${formatSplitRate(payout.expectedSplitBps)} 估算）相差 ${formatSignedMoney(diff)}。`}
        >
          <span
            tabIndex={0}
            className="inline-flex cursor-help items-center gap-1 rounded-[4px] border border-warning-line/70 bg-warning-soft/60 px-1.5 py-px font-mono text-[11px] leading-4 font-medium tabular-nums text-warning"
          >
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {formatSignedMoney(diff)}
            <span className="sr-only">实际到账与预计到账存在差异</span>
          </span>
        </Tooltip>
      ) : (
        <span className="text-profit">与预计一致</span>
      )}
    </div>
  );
}

/**
 * Payout amounts on one right-aligned numeric axis: three tight rows
 * (申请 / 预计 / 实际) plus a compact meta line (ratio + variance chip, or
 * pending/cancelled note). Shared by the wide table and the mobile cards.
 */
function PayoutAmounts({ payout }: { payout: PayoutEntry }) {
  const paid = payout.status === 'paid';
  const cancelled = payout.status === 'cancelled';
  const rateDateLabel =
    paid && payout.paidOn
      ? `到账日 ${formatDateShort(payout.paidOn)}`
      : `申请日 ${formatDateShort(payout.requestedOn)}`;
  const mutedAmountTone = cancelled ? 'text-ink-3' : 'text-ink-2';
  const actualTone = paid ? 'text-[12.5px] font-medium text-profit' : 'text-[12px] text-ink-3';

  return (
    <div className="flex flex-col items-end">
      <div className="grid grid-cols-[auto_minmax(90px,auto)] items-baseline gap-x-2 gap-y-[2px] text-right">
        <span className="text-[11px] leading-[1.3] text-ink-3">申请</span>
        <span className={cn('font-mono text-[12px] leading-[1.3] tabular-nums', mutedAmountTone)}>
          {formatMoney(payout.grossCents)}
        </span>
        <Tooltip
          content={`按 ${formatSplitRate(payout.expectedSplitBps)} 估算（${rateDateLabel} 生效比例）`}
          className="justify-self-end"
        >
          <span
            tabIndex={0}
            className="cursor-help text-[11px] leading-[1.3] text-ink-3 underline decoration-dotted decoration-ink-3 underline-offset-2"
          >
            预计
          </span>
        </Tooltip>
        <span className={cn('font-mono text-[12px] leading-[1.3] tabular-nums', mutedAmountTone)}>
          {formatMoney(payout.expectedNetCents)}
        </span>
        <span className="text-[11px] leading-[1.3] text-ink-3">实际</span>
        <span className={cn('font-mono leading-[1.3] tabular-nums', actualTone)}>
          {paid && payout.netCents !== null ? formatSignedMoney(payout.netCents) : '—'}
        </span>
      </div>
      <PayoutMeta payout={payout} />
    </div>
  );
}

function MarkPaidButton({
  payout,
  onMarkPayoutPaid,
}: {
  payout: PayoutEntry;
  onMarkPayoutPaid: (payout: PayoutEntry) => void;
}) {
  return (
    <Button
      variant="secondary"
      size="xs"
      icon={<CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
      aria-label={`标记到账 ${payout.accountName} ${formatMoney(payout.grossCents)}`}
      onClick={() => onMarkPayoutPaid(payout)}
    >
      标记到账
    </Button>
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
      <div className="font-mono text-[12.5px] leading-[1.3] tabular-nums text-ink-2">
        {formatDateDot(row.date)}
      </div>
      {sub && <div className="mt-0.5 text-[11px] leading-4 text-ink-3">{sub}</div>}
    </div>
  );
}

function LedgerCards({
  rows,
  onEditCost,
  onDeleteCost,
  onEditPayout,
  onMarkPayoutPaid,
  onDeletePayout,
}: LedgerTableProps) {
  return (
    <ul className="divide-y divide-line-subtle">
      {rows.map((row) => {
        const isCost = row.kind === 'cost';
        const cancelled = !isCost && row.payout.status === 'cancelled';
        const pending = !isCost && row.payout.status === 'pending';
        const note = isCost ? row.cost.note : row.payout.note;
        return (
          <li
            key={row.key}
            className={cn('px-4 py-3 transition-terminal', cancelled ? 'bg-white/[0.012]' : 'hover:bg-white/[0.02]')}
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
                  <span className="text-[11px] text-ink-3">
                    · 申请 {formatDateShort(row.payout.requestedOn)}
                  </span>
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

            <div className="mt-2 min-w-0">
              <OrgCell row={row} />
              {note && (
                <p className="mt-1.5 text-xs leading-relaxed break-words text-ink-2">{note}</p>
              )}
            </div>

            {isCost ? (
              <div className="mt-2 flex justify-end">
                <CostAmount cost={row.cost} />
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                <div>{pending && <MarkPaidButton payout={row.payout} onMarkPayoutPaid={onMarkPayoutPaid} />}</div>
                <div className="ml-auto">
                  <PayoutAmounts payout={row.payout} />
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function LedgerTable(props: LedgerTableProps) {
  const {
    rows,
    onEditCost,
    onDeleteCost,
    onEditPayout,
    onMarkPayoutPaid,
    onDeletePayout,
  } = props;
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
            <th scope="col" className="px-4 py-2.5 font-medium">日期</th>
            <th scope="col" className="px-3 py-2.5 font-medium">类型</th>
            <th scope="col" className="px-3 py-2.5 font-medium">机构 / 账号</th>
            <th scope="col" className="px-3 py-2.5 font-medium">分类 / 状态</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">金额 ({displayCurrency.code})</th>
            <th scope="col" className="px-3 py-2.5 font-medium">备注</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">操作</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const isCost = row.kind === 'cost';
            const isPayout = !isCost;
            const cancelled = isPayout && row.payout.status === 'cancelled';
            const pending = isPayout && row.payout.status === 'pending';
            const note = isCost ? row.cost.note : row.payout.note;
            const padY = isPayout ? 'py-2' : 'py-3.5';
            return (
              <tr
                key={row.key}
                data-row-kind={row.kind}
                data-row-status={isPayout ? row.payout.status : undefined}
                className={cn(
                  'border-b border-line-subtle align-top transition-terminal last:border-b-0',
                  cancelled ? 'bg-white/[0.012] hover:bg-white/[0.024]' : 'hover:bg-white/[0.026]',
                )}
              >
                <td className={cn('px-4', padY)}>
                  <DateCell row={row} />
                </td>
                <td className={cn('px-3', padY)}>
                  <TypeBadge kind={row.kind} />
                </td>
                <td className={cn('max-w-[150px] px-3', padY)}>
                  <OrgCell row={row} />
                </td>
                <td className={cn('px-3', padY)}>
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
                      <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                        {row.cost.category === 'refund' ? '冲减总成本' : '计入总成本'}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <PayoutStatusPill status={row.payout.status} />
                      <div className="mt-1 text-[11px] leading-4 text-ink-3">
                        {row.payout.status === 'paid'
                          ? '计入实际到账'
                          : row.payout.status === 'pending'
                            ? '计入在途出金'
                            : '不计入统计'}
                      </div>
                    </div>
                  )}
                </td>
                <td className={cn('px-3 text-right', padY)}>
                  {isCost ? <CostAmount cost={row.cost} /> : <PayoutAmounts payout={row.payout} />}
                </td>
                <td className={cn('max-w-[140px] px-3', padY)}>
                  {note ? (
                    <p
                      className="line-clamp-2 text-xs leading-relaxed text-ink-2"
                      title={note}
                    >
                      {note}
                    </p>
                  ) : (
                    <span className="text-xs text-ink-3">—</span>
                  )}
                </td>
                <td className={cn('px-3', isPayout ? 'py-1.5' : 'py-3')}>
                  <div className="flex flex-col items-end gap-1">
                    {pending && (
                      <MarkPaidButton payout={row.payout} onMarkPayoutPaid={onMarkPayoutPaid} />
                    )}
                    <RowActions
                      row={row}
                      onEditCost={onEditCost}
                      onDeleteCost={onDeleteCost}
                      onEditPayout={onEditPayout}
                      onDeletePayout={onDeletePayout}
                    />
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
