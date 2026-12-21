/**
 * File: src/features/import/PreviewSummary.tsx
 * Summary: Preview summary band (counts, P&L impact, date range, warnings) and loading skeleton.
 * Last modified: 2026-12-21
 */
import { AlertTriangle, CircleAlert, CircleCheck, Clock3 } from 'lucide-react';
import { Badge, Skeleton } from '@/components/ui';
import { cn, formatMoney } from '@/lib/format';
import type { ImportPreviewResponse } from '@/lib/types';
import { formatPeriod, isNoNewRowsOnly, signedToneClass } from './importTypes';

function SummaryTile({
  label,
  value,
  sub,
  tone,
  title,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: string;
  title?: string;
}) {
  return (
    <div className="min-w-0 bg-surface-1 px-4 py-3.5" title={title}>
      <div className="micro-label truncate">{label}</div>
      <div className={cn('mt-1 truncate font-mono text-[19px] leading-tight font-semibold tabular-nums', tone ?? 'text-ink')}>
        {value}
      </div>
      {sub && <div className="mt-1 truncate text-[11px] text-ink-3" title={sub}>{sub}</div>}
    </div>
  );
}

export interface PreviewSummaryProps {
  preview: ImportPreviewResponse;
  fileCount: number;
  warnings: string[];
  fresh: boolean;
}

export function PreviewSummary({ preview, fileCount, warnings, fresh }: PreviewSummaryProps) {
  const t = preview.totals;
  const fees = t.commissionCents + t.adjustmentCents + t.otherCents;
  const starts = preview.files.map((f) => f.periodStart).filter((d): d is string => Boolean(d)).sort();
  const ends = preview.files.map((f) => f.periodEnd).filter((d): d is string => Boolean(d)).sort();
  const periodStart = starts[0] ?? null;
  const periodEnd = ends[ends.length - 1] ?? null;
  const errorCount = t.errorRows + preview.errors.length;
  const blockCount = preview.blockingReasons.length;
  const committable = preview.canCommit && fresh;
  const noNewRowsOnly = !preview.canCommit && isNoNewRowsOnly(preview.blockingReasons);
  const warningRows = Array.from(new Set([...preview.errors, ...warnings]));

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface-2/45">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {committable ? (
            <Badge tone="profit" dot>
              可以提交导入
            </Badge>
          ) : noNewRowsOnly ? (
            <Badge tone="neutral" dot>
              无新增记录
            </Badge>
          ) : preview.canCommit && !fresh ? (
            <Badge tone="info" dot>
              正在校验…
            </Badge>
          ) : (
            <Badge tone="warning" dot>
              暂不可提交 · {blockCount > 0 ? `${blockCount} 项待处理` : '等待校验完成'}
            </Badge>
          )}
          <span className="inline-flex items-center gap-1.5 text-xs text-ink-3">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            文件期间&nbsp;
            <span className="font-mono text-ink-2 tabular-nums">{formatPeriod(periodStart, periodEnd)}</span>
          </span>
        </div>
        <span className="text-[11px] text-ink-3">
          汇总仅统计可导入的新记录，已存在、跳过与错误行不计入盈亏
        </span>
      </div>

      <div className="grid grid-cols-2 gap-px bg-line-subtle sm:grid-cols-4 xl:grid-cols-7">
        <SummaryTile
          label="文件"
          value={String(fileCount)}
          sub={`总行数 ${t.rowCount}${t.skippedRows > 0 ? ` · 跳过 ${t.skippedRows}` : ''}`}
        />
        <SummaryTile
          label="新增记录"
          value={String(t.newRows)}
          sub={`资金流水 ${t.newCashEvents} · 交易 ${t.newTrades}`}
          tone={t.newRows > 0 ? 'text-ink' : 'text-ink-3'}
        />
        <SummaryTile
          label="重复跳过"
          value={String(t.duplicateRows)}
          sub={t.duplicateRows > 0 ? '已存在于账本' : '没有重复记录'}
          tone={t.duplicateRows > 0 ? 'text-warning' : 'text-ink-2'}
        />
        <SummaryTile
          label="错误行"
          value={String(t.errorRows)}
          sub={errorCount > 0 ? '需修正后才能导入' : '无解析错误'}
          tone={t.errorRows > 0 ? 'text-loss' : 'text-ink-2'}
        />
        <SummaryTile
          label="平仓盈亏"
          value={formatMoney(t.grossTradePnlCents, { sign: 'always' })}
          sub="Trade Paired · 交易明细"
          tone={signedToneClass(t.grossTradePnlCents)}
          title="已计入盈亏的新记录中的平仓盈亏合计（不含佣金与调整）"
        />
        <SummaryTile
          label="费用"
          value={formatMoney(fees, { sign: 'always' })}
          sub="佣金 · 调整 · 其他"
          tone={signedToneClass(fees)}
          title={`佣金 ${formatMoney(t.commissionCents, { sign: 'auto' })} · 手工调整 ${formatMoney(t.adjustmentCents, { sign: 'auto' })} · 其他 ${formatMoney(t.otherCents, { sign: 'auto' })}`}
        />
        <SummaryTile
          label="净影响"
          value={formatMoney(t.netPnlCents, { sign: 'always' })}
          sub="可导入新记录的净盈亏"
          tone={signedToneClass(t.netPnlCents)}
          title="平仓盈亏 + 佣金 + 调整 + 其他（来自预览 totals）"
        />
        <div aria-hidden="true" className="bg-surface-1 xl:hidden" />
      </div>

      {warningRows.length > 0 && (
        <div className="space-y-1.5 border-t border-line bg-warning-soft/25 px-4 py-3">
          {warningRows.map((text, index) => {
            const isError = preview.errors.includes(text);
            return (
              <div key={`${index}-${text}`} className="flex items-start gap-2 text-xs leading-relaxed">
                {isError ? (
                  <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-loss" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                )}
                <span className={cn('min-w-0 break-words', isError ? 'text-loss' : 'text-ink-2')}>{text}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function PreviewSkeleton({ fileCount = 2 }: { fileCount?: number }) {
  const cards = Math.max(1, Math.min(fileCount, 3));
  return (
    <div className="space-y-3" aria-busy="true" aria-live="polite">
      <span className="sr-only">正在解析文件并生成预览…</span>
      <div className="overflow-hidden rounded-lg border border-line bg-surface-2/45">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5">
          <Skeleton width={128} height={22} />
          <Skeleton width={190} height={14} />
        </div>
        <div className="grid grid-cols-2 gap-px bg-line-subtle sm:grid-cols-4 xl:grid-cols-7">
          {Array.from({ length: 7 }).map((_, index) => (
            <div key={index} className="space-y-2 bg-surface-1 px-4 py-3.5">
              <Skeleton width={52} height={10} />
              <Skeleton width={84} height={20} />
              <Skeleton width="70%" height={10} />
            </div>
          ))}
        </div>
      </div>
      {Array.from({ length: cards }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-lg border border-line bg-surface-1 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Skeleton width={32} height={32} />
              <div className="space-y-1.5">
                <Skeleton width={200} height={14} />
                <Skeleton width={140} height={10} />
              </div>
            </div>
            <Skeleton width={56} height={24} />
          </div>
          <Skeleton lines={2} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((__, cell) => (
              <Skeleton key={cell} height={38} />
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center gap-2 text-xs text-ink-3">
        <CircleCheck className="h-3.5 w-3.5" aria-hidden="true" />
        正在解析 CSV 并核对账本，请稍候…
      </div>
    </div>
  );
}
