/**
 * File: src/features/import/CommitBar.tsx
 * Summary: Blocking reasons panel + primary commit bar with inline commit error and retry.
 * Last modified: 2026-12-21
 */
import { AlertCircle, CheckCircle2, Info, ShieldCheck } from 'lucide-react';
import { Button, InlineError, Spinner } from '@/components/ui';
import { cn, formatMoney } from '@/lib/format';
import type { ImportPreviewResponse } from '@/lib/types';
import { isNoNewRowsOnly, signedToneClass } from './importTypes';

export interface CommitBarProps {
  preview: ImportPreviewResponse;
  canCommit: boolean;
  committing: boolean;
  refreshing: boolean;
  commitError: string | null;
  onCommit: () => void;
  onClear: () => void;
}

export function CommitBar({
  preview,
  canCommit,
  committing,
  refreshing,
  commitError,
  onCommit,
  onClear,
}: CommitBarProps) {
  const reasons = preview.blockingReasons;
  const t = preview.totals;
  const noNewRowsOnly = !preview.canCommit && isNoNewRowsOnly(reasons);

  return (
    <div
      role="group"
      aria-label="提交导入"
      className="overflow-hidden rounded-lg border border-line-strong bg-surface-2/55"
    >
      {noNewRowsOnly ? (
        <div className="flex items-start gap-2.5 px-4 py-3.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" aria-hidden="true" />
          <div className="min-w-0 text-[13px] leading-relaxed">
            <div className="font-medium text-ink">文件内容均已入账，不会重复记账</div>
            <p className="mt-0.5 text-xs text-ink-2">
              本次没有可写入的新记录（重复或已跳过的行不会再次记账）。如需重新导入，请先撤销对应的导入记录，或调整文件的账号归属后再试。
            </p>
          </div>
        </div>
      ) : reasons.length > 0 ? (
        <div className="px-4 py-3.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium text-ink">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning">
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>还需处理 {reasons.length} 项才能提交</span>
            {refreshing && (
              <span className="inline-flex items-center gap-1.5 text-xs font-normal text-ink-3">
                <Spinner size="xs" />
                正在更新校验…
              </span>
            )}
          </div>
          <ul className="mt-2 space-y-1.5" aria-label="阻止提交的原因">
            {reasons.map((reason, index) => (
              <li key={`${index}-${reason}`} className="flex items-start gap-2 text-xs leading-relaxed text-ink-2">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-warning" aria-hidden="true" />
                <span className="min-w-0 break-words">{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="flex items-center gap-2 px-4 py-3.5 text-[13px] text-ink-2">
          {refreshing ? (
            <>
              <Spinner size="sm" />
              正在重新校验…
            </>
          ) : (
            <>
              <ShieldCheck className="h-4 w-4 shrink-0 text-profit" aria-hidden="true" />
              <span>校验通过，可以提交导入。</span>
            </>
          )}
        </div>
      )}

      {commitError && (
        <div className="border-t border-line px-4 py-3">
          <InlineError title="导入未完成" message={commitError} onRetry={canCommit ? onCommit : undefined} retryLabel="重试导入" />
        </div>
      )}

      <div className="flex flex-col-reverse gap-3 border-t border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-xs leading-relaxed text-ink-3">
          {canCommit ? (
            <>
              将新增 <span className="font-mono text-ink-2 tabular-nums">{t.newRows}</span> 条记录（资金流水{' '}
              <span className="font-mono text-ink-2 tabular-nums">{t.newCashEvents}</span> · 交易{' '}
              <span className="font-mono text-ink-2 tabular-nums">{t.newTrades}</span>），净盈亏影响{' '}
              <span className={cn('font-mono tabular-nums', signedToneClass(t.netPnlCents))}>
                {formatMoney(t.netPnlCents, { sign: 'always' })}
              </span>
              。
            </>
          ) : noNewRowsOnly ? (
            '文件内容均已入账，不会重复记账；确认导入保持禁用。'
          ) : (
            '提交会写入账本并生成一组可整组撤销的导入记录；请先解决上方问题。'
          )}
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="md" onClick={onClear} disabled={committing} className="sm:min-w-[76px]">
            清空
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={committing}
            disabled={!canCommit}
            onClick={onCommit}
            icon={<CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            className="min-w-[128px]"
          >
            {committing ? '正在导入…' : '确认导入'}
          </Button>
        </div>
      </div>
    </div>
  );
}
