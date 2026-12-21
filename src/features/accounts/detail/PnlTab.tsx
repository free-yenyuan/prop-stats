import { Activity, AlertTriangle, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  InfoHint,
  Panel,
  type BadgeTone,
} from '@/components/ui';
import type {
  AccountDetail,
  DailyPnlRow,
  ManualPnlEntry,
  MetricSummary,
  PnlSource,
} from '@/lib/types';
import { cn, formatDateDot, formatSplitRate } from '@/lib/format';
import { useMediaQuery } from '@/lib/hooks';
import {
  formatSignedMoney,
  historyStamp,
  pnlTextClass,
  sortSplitRates,
} from '../utils';

export interface PnlTabProps {
  detail: AccountDetail;
  onAddManual: () => void;
  onEditManual: (entry: ManualPnlEntry) => void;
  onDeleteManual: (entry: ManualPnlEntry) => void;
}

const SOURCE_META: Record<PnlSource, { label: string; tone: BadgeTone }> = {
  ledger: { label: '流水', tone: 'neutral' },
  manual: { label: '手工', tone: 'accent' },
  trades: { label: '交易估算', tone: 'warning' },
};

const SOURCE_ORDER: PnlSource[] = ['ledger', 'manual', 'trades'];

function SourceBadges({ row }: { row: DailyPnlRow }) {
  const ordered = SOURCE_ORDER.filter((s) => row.sources.includes(s));
  if (ordered.length === 0) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex flex-wrap items-center gap-1">
      {ordered.map((source) => (
        <Badge key={source} size="sm" tone={SOURCE_META[source].tone} dot={source === 'trades'}>
          {SOURCE_META[source].label}
        </Badge>
      ))}
      {row.isEstimated && (
        <span
          className="inline-flex items-center text-warning"
          title="当日不在已提交 Cash History 的覆盖区间内，盈亏来自 Performance 交易明细估算（不含佣金）"
        >
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">含估算</span>
        </span>
      )}
    </span>
  );
}

function PnlBars({ rows }: { rows: DailyPnlRow[] }) {
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.afterSplitCents)));
  const wide = rows.length > 48;
  const maxVal = Math.max(...rows.map((r) => r.afterSplitCents));
  const minVal = Math.min(...rows.map((r) => r.afterSplitCents));
  const summary = `每日分成后盈亏柱状图：共 ${rows.length} 个交易日，${rows[0]?.date ?? ''} 至 ${rows[rows.length - 1]?.date ?? ''}，单日最高 ${formatSignedMoney(maxVal)}，单日最低 ${formatSignedMoney(minVal)}。`;

  return (
    <div className="mt-4">
      <div className="overflow-x-auto pb-1">
        <div
          role="img"
          aria-label={summary}
          className="relative h-24"
          style={{ minWidth: wide ? rows.length * 9 : undefined }}
        >
          <div className="absolute inset-x-0 top-1/2 h-px bg-line-strong" aria-hidden="true" />
          <div className="absolute inset-0 flex items-stretch gap-[3px]">
            {rows.map((r) => {
              const pct = Math.min(46, Math.max(2, (Math.abs(r.afterSplitCents) / maxAbs) * 46));
              const tone =
                r.afterSplitCents > 0 ? 'bg-profit' : r.afterSplitCents < 0 ? 'bg-loss' : 'bg-ink-4';
              return (
                <div
                  key={r.date}
                  className="group relative h-full min-w-[4px] flex-1"
                  title={`${r.date} · 分成后 ${formatSignedMoney(r.afterSplitCents)}`}
                >
                  <div
                    className={cn(
                      'absolute left-1/2 w-full max-w-[18px] -translate-x-1/2 rounded-[2px] opacity-80 transition-terminal group-hover:opacity-100',
                      tone,
                      r.afterSplitCents >= 0 ? 'bottom-1/2' : 'top-1/2',
                    )}
                    style={{ height: `${pct}%` }}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-ink-3 tabular-nums">
        <span>{rows[0]?.date}</span>
        <span className="font-sans">
          {wide ? '← 左右滑动查看全部交易日 →' : `共 ${rows.length} 个交易日`}
        </span>
        <span>{rows[rows.length - 1]?.date}</span>
      </div>
    </div>
  );
}

interface PnlCardsProps {
  rows: DailyPnlRow[];
  summary: MetricSummary;
  fallbackSplitBps: number;
  hasOther: boolean;
}

/** Stacked per-day cards for narrow screens (< 1024px) so no column is clipped. */
function PnlCards({ rows, summary, fallbackSplitBps, hasOther }: PnlCardsProps) {
  return (
    <div>
      <ul className="divide-y divide-line-subtle">
        {rows.map((row) => {
          const splitBps = row.effectiveSplitBps ?? fallbackSplitBps;
          return (
            <li key={row.date} className="px-4 py-3.5 transition-terminal hover:bg-white/[0.02]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-mono text-[13px] font-medium tabular-nums text-ink">
                  {formatDateDot(row.date)}
                </div>
                <SourceBadges row={row} />
              </div>
              <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <span
                  className={cn(
                    'font-mono text-lg font-semibold tabular-nums',
                    pnlTextClass(row.afterSplitCents),
                  )}
                >
                  {formatSignedMoney(row.afterSplitCents)}
                </span>
                <span className="text-xs text-ink-3">分成后</span>
                <span className="ml-auto font-mono text-xs tabular-nums text-ink-2">
                  分成前{' '}
                  <span className={cn('font-medium', pnlTextClass(row.preSplitCents))}>
                    {formatSignedMoney(row.preSplitCents)}
                  </span>
                </span>
              </div>
              <dl className="mt-2.5 grid grid-cols-3 gap-x-4 gap-y-2.5 rounded-md border border-line-subtle bg-surface-2/35 px-3 py-2.5">
                <div>
                  <dt className="text-[11px] text-ink-3">分成比例</dt>
                  <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                    {formatSplitRate(splitBps)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">平仓盈亏</dt>
                  <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                    {formatSignedMoney(row.grossTradePnlCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">佣金</dt>
                  <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                    {formatSignedMoney(row.commissionCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">调整</dt>
                  <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                    {formatSignedMoney(row.adjustmentCents)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-ink-3">手工</dt>
                  <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                    {formatSignedMoney(row.manualPnlCents)}
                  </dd>
                </div>
                {hasOther && (
                  <div>
                    <dt className="text-[11px] text-ink-3">其他</dt>
                    <dd className="mt-0.5 font-mono text-xs text-ink-2 tabular-nums">
                      {formatSignedMoney(row.otherCents)}
                    </dd>
                  </div>
                )}
              </dl>
            </li>
          );
        })}
      </ul>

      {/* Totals stay fully readable on narrow screens */}
      <div className="border-t border-line-strong bg-surface-2/60 px-4 py-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
          <div className="text-xs font-medium text-ink-2">
            合计 · {summary.tradingDays} 天
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="font-mono text-xs tabular-nums">
              分成前{' '}
              <span className={pnlTextClass(summary.preSplitPnlCents)}>
                {formatSignedMoney(summary.preSplitPnlCents)}
              </span>
            </span>
            <span className="text-ink-4" aria-hidden="true">
              →
            </span>
            <span className="font-mono text-base font-semibold tabular-nums">
              <span className="text-xs font-normal text-ink-3">分成后 </span>
              <span className={pnlTextClass(summary.afterSplitPnlCents)}>
                {formatSignedMoney(summary.afterSplitPnlCents)}
              </span>
            </span>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-3">
          <div>
            <dt className="text-[11px] text-ink-3">平仓盈亏合计</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-ink tabular-nums">
              {formatSignedMoney(summary.grossTradePnlCents)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-3">佣金合计</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-ink tabular-nums">
              {formatSignedMoney(summary.commissionCents)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-3">调整合计</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-ink tabular-nums">
              {formatSignedMoney(summary.adjustmentCents)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-ink-3">手工合计</dt>
            <dd className="mt-0.5 font-mono text-xs font-medium text-ink tabular-nums">
              {formatSignedMoney(summary.manualPnlCents)}
            </dd>
          </div>
          {hasOther && (
            <div>
              <dt className="text-[11px] text-ink-3">其他合计</dt>
              <dd className="mt-0.5 font-mono text-xs font-medium text-ink tabular-nums">
                {formatSignedMoney(summary.otherCents)}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}

export function PnlTab({ detail, onAddManual, onEditManual, onDeleteManual }: PnlTabProps) {
  const { account, dailyPnl, manualPnl } = detail;
  const s = account.summary;
  const ascRows = [...dailyPnl].sort((a, b) => a.date.localeCompare(b.date));
  const descRows = [...ascRows].reverse();
  const hasOther = ascRows.some((r) => r.otherCents !== 0);
  const fallbackSplitBps = sortSplitRates(detail.splitRates).slice(-1)[0]?.splitBps ?? account.currentSplitBps;

  // Table needs ~800px; below 1024px use stacked cards. Below 1280px the
  // optional "其他" column is folded into "调整" so 9 columns always fit.
  const isTableWidth = useMediaQuery('(min-width: 1024px)', true);
  const showOtherCol = useMediaQuery('(min-width: 1280px)', true);
  const otherInTable = hasOther && showOtherCol;
  const mergedOther = hasOther && !showOtherCol;

  const thBase =
    'whitespace-nowrap px-2 py-2.5 text-[11px] font-medium tracking-wide text-ink-3';
  const thNum = `${thBase} text-right`;
  const tdNum = 'whitespace-nowrap px-2 py-2.5 text-right font-mono text-xs tabular-nums';

  return (
    <div className="space-y-4">
      {ascRows.length > 0 && (
        <Panel padding="md">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="micro-label">每日分成后盈亏</div>
              <div className="mt-1 text-xs text-ink-3">
                {s.tradingDays} 个交易日 · 盈利{' '}
                <span className="font-mono text-profit tabular-nums">{s.profitableDays}</span> 天 · 亏损{' '}
                <span className="font-mono text-loss tabular-nums">{s.lossDays}</span> 天
                {s.hasEstimatedDays && (
                  <span className="ml-2 inline-flex items-center gap-1 text-warning">
                    <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                    含交易估算日
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-ink-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-profit" aria-hidden="true" /> 盈利日
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-loss" aria-hidden="true" /> 亏损日
              </span>
            </div>
          </div>
          <PnlBars rows={ascRows} />
        </Panel>
      )}

      <Panel
        padding="none"
        title="每日收益明细"
        subtitle="按交易日汇总现金流与手工记录；被现金流覆盖的日期只采用流水口径，不重复计算交易明细。"
        actions={
          <Button
            variant="secondary"
            size="sm"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
            onClick={onAddManual}
          >
            记收益
          </Button>
        }
      >
        {ascRows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              icon={<Activity className="h-4 w-4" aria-hidden="true" />}
              title="暂无收益记录"
              description="导入 Tradovate Cash History / Performance，或手工补录某日盈亏后，这里会按交易日展示分成前→分成后明细。"
              action={
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                    onClick={onAddManual}
                  >
                    记收益
                  </Button>
                  <a
                    href="#/import"
                    className="inline-flex h-8 items-center rounded-md border border-line-strong bg-surface-2 px-3 text-xs font-medium text-ink transition-terminal hover:bg-surface-3"
                  >
                    去导入
                  </a>
                </>
              }
            />
          </div>
        ) : (
          <>
            {!isTableWidth ? (
              <PnlCards
                rows={descRows}
                summary={s}
                fallbackSplitBps={fallbackSplitBps}
                hasOther={hasOther}
              />
            ) : (
              <table className="w-full table-fixed text-[13px]">
                <caption className="sr-only">
                  每日收益明细：日期、分成前、分成比例、分成后、平仓盈亏、佣金、调整、手工与来源估算
                </caption>
                <colgroup>
                  <col style={{ width: 92 }} />
                  <col style={{ width: 96 }} />
                  <col style={{ width: 62 }} />
                  <col style={{ width: 96 }} />
                  <col style={{ width: 96 }} />
                  <col style={{ width: 80 }} />
                  <col style={{ width: 80 }} />
                  <col style={{ width: 80 }} />
                  {otherInTable && <col style={{ width: 80 }} />}
                  <col style={{ width: 116 }} />
                </colgroup>
                <thead>
                  <tr className="border-b border-line bg-surface-2/50">
                    <th scope="col" className={`${thBase} text-left`}>
                      日期
                    </th>
                    <th scope="col" className={thNum}>
                      分成前
                    </th>
                    <th scope="col" className={thNum}>
                      分成比例
                    </th>
                    <th scope="col" className={thNum}>
                      分成后
                    </th>
                    <th scope="col" className={thNum}>
                      平仓盈亏
                    </th>
                    <th scope="col" className={thNum}>
                      佣金
                    </th>
                    <th scope="col" className={thNum}>
                      {mergedOther ? '调整+其他' : '调整'}
                    </th>
                    <th scope="col" className={thNum}>
                      手工
                    </th>
                    {otherInTable && (
                      <th scope="col" className={thNum}>
                        其他
                      </th>
                    )}
                    <th scope="col" className={`${thBase} text-left`}>
                      <span className="inline-flex items-center gap-1">
                        来源 / 估算
                        <InfoHint
                          label="来源与估算口径说明"
                          content="流水 = Tradovate Cash History（权威口径）；手工 = 手工录入的当日盈亏；交易估算 = 当日不在已提交 Cash History 的覆盖区间内，仅以 Performance 交易明细估算（不含佣金）。同一日期现金流覆盖时不会叠加交易明细，避免重复计算。"
                        />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {descRows.map((row) => {
                    const splitBps = row.effectiveSplitBps ?? fallbackSplitBps;
                    const adjValue = mergedOther
                      ? row.adjustmentCents + row.otherCents
                      : row.adjustmentCents;
                    return (
                      <tr
                        key={row.date}
                        className="border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.025]"
                      >
                        <td className="whitespace-nowrap px-2 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                          {formatDateDot(row.date)}
                        </td>
                        <td className={cn(tdNum, 'font-medium', pnlTextClass(row.preSplitCents))}>
                          {formatSignedMoney(row.preSplitCents)}
                        </td>
                        <td className={cn(tdNum, 'text-ink-2')}>{formatSplitRate(splitBps)}</td>
                        <td className={cn(tdNum, 'font-semibold', pnlTextClass(row.afterSplitCents))}>
                          {formatSignedMoney(row.afterSplitCents)}
                        </td>
                        <td className={cn(tdNum, 'text-ink-2')}>
                          {formatSignedMoney(row.grossTradePnlCents)}
                        </td>
                        <td className={cn(tdNum, 'text-ink-2')}>
                          {formatSignedMoney(row.commissionCents)}
                        </td>
                        <td className={cn(tdNum, 'text-ink-2')}>{formatSignedMoney(adjValue)}</td>
                        <td className={cn(tdNum, 'text-ink-2')}>
                          {formatSignedMoney(row.manualPnlCents)}
                        </td>
                        {otherInTable && (
                          <td className={cn(tdNum, 'text-ink-2')}>
                            {formatSignedMoney(row.otherCents)}
                          </td>
                        )}
                        <td className="px-2 py-2.5">
                          <SourceBadges row={row} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-line-strong bg-surface-2/70">
                    <td className="px-2 py-2.5 text-xs leading-snug font-medium text-ink-2">
                      合计 · {ascRows.length} 天
                    </td>
                    <td className={cn(tdNum, 'font-semibold', pnlTextClass(s.preSplitPnlCents))}>
                      {formatSignedMoney(s.preSplitPnlCents)}
                    </td>
                    <td className={cn(tdNum, 'text-ink-3')}>—</td>
                    <td className={cn(tdNum, 'font-semibold', pnlTextClass(s.afterSplitPnlCents))}>
                      {formatSignedMoney(s.afterSplitPnlCents)}
                    </td>
                    <td className={cn(tdNum, 'font-medium text-ink')}>
                      {formatSignedMoney(s.grossTradePnlCents)}
                    </td>
                    <td className={cn(tdNum, 'font-medium text-ink')}>
                      {formatSignedMoney(s.commissionCents)}
                    </td>
                    <td className={cn(tdNum, 'font-medium text-ink')}>
                      {formatSignedMoney(mergedOther ? s.adjustmentCents + s.otherCents : s.adjustmentCents)}
                    </td>
                    <td className={cn(tdNum, 'font-medium text-ink')}>
                      {formatSignedMoney(s.manualPnlCents)}
                    </td>
                    {otherInTable && (
                      <td className={cn(tdNum, 'font-medium text-ink')}>
                        {formatSignedMoney(s.otherCents)}
                      </td>
                    )}
                    <td className="px-2 py-2.5 text-[11px] leading-snug text-ink-3">逐日加总</td>
                  </tr>
                </tfoot>
              </table>
            )}
            <p className="border-t border-line px-4 py-3 text-xs leading-relaxed text-ink-3">
              分成后 = 当日分成前 × 当日生效比例（四舍五入到美分），亏损日同样缩放；成本不参与分成。
              {s.hasEstimatedDays &&
                ' 标注「交易估算」的日期仅由 Performance 交易明细估算，可能不含佣金与调整，仅供参考。'}
            </p>
          </>
        )}
      </Panel>

      <Panel
        padding="none"
        title="手工收益记录"
        subtitle="手工录入的盈亏计入对应交易日的分成前盈亏，并按当日比例分成。"
        actions={
          manualPnl.length > 0 ? (
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
              onClick={onAddManual}
            >
              记收益
            </Button>
          ) : undefined
        }
      >
        {manualPnl.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              title="暂无手工收益记录"
              description="未导入流水的账号或日期可手工补录盈亏；正数为盈利，负数为亏损。"
              action={
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={onAddManual}
                >
                  记收益
                </Button>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[13px]">
              <thead>
                <tr className="border-b border-line bg-surface-2/50">
                  <th scope="col" className={`${thBase} text-left`}>
                    收益日期
                  </th>
                  <th scope="col" className={thNum}>
                    分成前金额
                  </th>
                  <th scope="col" className={`${thBase} text-left`}>
                    备注
                  </th>
                  <th scope="col" className={`${thBase} text-left`}>
                    录入时间
                  </th>
                  <th scope="col" className={`${thBase} text-right`}>
                    操作
                  </th>
                </tr>
              </thead>
              <tbody>
                {manualPnl.map((m) => (
                  <tr
                    key={m.id}
                    className="border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.025]"
                  >
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                      {formatDateDot(m.tradeDate)}
                    </td>
                    <td className={cn(tdNum, 'font-medium', pnlTextClass(m.amountCents))}>
                      {formatSignedMoney(m.amountCents)}
                    </td>
                    <td className="max-w-[280px] px-3 py-2.5 text-xs leading-relaxed text-ink-2 break-words">
                      {m.note || <span className="text-ink-3">—</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-[11px] tabular-nums text-ink-3">
                      {historyStamp(m.createdAt)}
                    </td>
                    <td className="px-3 py-1.5">
                      <div className="flex items-center justify-end gap-0.5">
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={`编辑 ${m.tradeDate} 手工收益`}
                          icon={<Pencil className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => onEditManual(m)}
                        />
                        <IconButton
                          size="sm"
                          variant="ghost"
                          label={`删除 ${m.tradeDate} 手工收益`}
                          className="hover:bg-loss-soft hover:text-loss"
                          icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() => onDeleteManual(m)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}
