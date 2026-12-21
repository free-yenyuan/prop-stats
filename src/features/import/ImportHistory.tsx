/**
 * File: src/features/import/ImportHistory.tsx
 * Summary: Import history list (newest first) with status badges, per-file report badges,
 *          totals, rollback confirmation and rollback handling.
 * Last modified: 2026-12-21
 */
import { useState } from 'react';
import { FileText, History, RotateCw, Undo2, Wallet } from 'lucide-react';
import { Badge, Button, ConfirmDialog, EmptyState, IconButton, InlineError, Panel, Skeleton } from '@/components/ui';
import { cn, formatDateTimeFull, formatMoney } from '@/lib/format';
import type { ImportGroup } from '@/lib/types';
import { ReportTypeBadge } from './ImportBits';
import { signedToneClass } from './importTypes';

export interface ImportHistoryProps {
  groups: ImportGroup[];
  loading: boolean;
  error: string | null;
  reload: () => void;
  rollingBackId: string | null;
  onRollback: (groupId: string) => Promise<boolean>;
}

interface HistoryImpact {
  cents: number;
  basis: 'cash' | 'performance' | 'none';
  /** True when the group mixes Cash History and Performance files. */
  mixed: boolean;
  note: string;
}

/**
 * Group-level P&L impact without double counting: Cash History is the authoritative ledger
 * (its net P&L incl. commission/adjustment/other), Performance only adds trade detail.
 * Without any Cash History file, Performance gross trade P&L is used instead.
 */
function historyImpact(group: ImportGroup): HistoryImpact {
  const cashFiles = group.files.filter((f) => f.reportType === 'cash_history');
  const perfFiles = group.files.filter((f) => f.reportType === 'performance');
  if (cashFiles.length > 0) {
    const cents = cashFiles.reduce((sum, f) => sum + (f.summary?.netPnlCents ?? 0), 0);
    return {
      cents,
      basis: 'cash',
      mixed: perfFiles.length > 0,
      note: perfFiles.length > 0 ? '以 Cash History 净额为准，Performance 仅交易明细' : '以 Cash History 净额为准',
    };
  }
  if (perfFiles.length > 0) {
    const cents = perfFiles.reduce((sum, f) => sum + (f.summary?.grossTradePnlCents ?? 0), 0);
    return { cents, basis: 'performance', mixed: false, note: 'Performance 交易毛盈亏（未含费用）' };
  }
  return { cents: 0, basis: 'none', mixed: false, note: '无可计量的盈亏' };
}

function historyRolledBackAt(group: ImportGroup): string | null {
  for (const f of group.files) if (f.rolledBackAt) return f.rolledBackAt;
  return null;
}

function HistorySkeleton() {
  return (
    <div className="space-y-3 p-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">正在加载导入历史…</span>
      {Array.from({ length: 2 }).map((_, index) => (
        <div key={index} className="space-y-3 rounded-lg border border-line bg-surface-2/30 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Skeleton width={64} height={22} />
              <Skeleton width={150} height={14} />
            </div>
            <Skeleton width={84} height={20} />
          </div>
          <Skeleton height={34} />
          <div className="flex items-center justify-between gap-3">
            <Skeleton width={220} height={12} />
            <Skeleton width={104} height={28} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ImportHistory({
  groups,
  loading,
  error,
  reload,
  rollingBackId,
  onRollback,
}: ImportHistoryProps) {
  const [target, setTarget] = useState<ImportGroup | null>(null);
  const sortedGroups = [...groups].sort((a, b) => b.importedAt.localeCompare(a.importedAt));
  const committedCount = sortedGroups.filter((g) => g.status === 'committed').length;

  const handleConfirm = async () => {
    if (!target) return;
    const ok = await onRollback(target.groupId);
    if (ok) setTarget(null);
  };

  return (
    <>
      <Panel
        padding="none"
        eyebrow="HISTORY"
        title="导入历史"
        subtitle="每次提交生成一组记录，按时间倒序排列；撤销会整组移除该次导入写入的流水与交易（账号会保留）。"
        actions={
          <>
            <Badge tone={committedCount > 0 ? 'accent' : 'neutral'} size="sm" mono>
              已导入 {committedCount} 次
            </Badge>
            <IconButton
              size="sm"
              variant="secondary"
              label="刷新导入历史"
              onClick={reload}
              loading={loading && groups.length > 0}
              icon={<RotateCw className="h-3.5 w-3.5" />}
            />
          </>
        }
        data-testid="import-history-panel"
      >
        {error && groups.length === 0 ? (
          <div className="p-4">
            <InlineError title="导入历史加载失败" message={error} onRetry={reload} />
          </div>
        ) : loading && groups.length === 0 ? (
          <HistorySkeleton />
        ) : groups.length === 0 ? (
          <div className="p-4">
            <EmptyState
              compact
              icon={<History className="h-4 w-4" aria-hidden="true" />}
              title="还没有导入记录"
              description="上传 Tradovate 的 Performance 与 Cash History CSV 并确认导入后，每次导入会在这里生成一条可撤销的记录。"
            />
          </div>
        ) : (
          <div className="space-y-3 p-4">
            {error && <InlineError compact message={error} onRetry={reload} />}
            {sortedGroups.map((group) => {
              const rolledBack = group.status === 'rolled_back';
              const impact = historyImpact(group);
              const net = impact.cents;
              const rolledAt = historyRolledBackAt(group);
              const accountNames = Array.from(
                new Set(group.files.map((f) => f.accountName).filter((n): n is string => Boolean(n))),
              );
              const busy = rollingBackId === group.groupId;
              return (
                <article
                  key={group.groupId}
                  data-testid={`history-group-${group.groupId}`}
                  data-status={group.status}
                  aria-label={`导入记录 ${formatDateTimeFull(group.importedAt)}（${rolledBack ? '已撤销' : '已导入'}）`}
                  className={cn(
                    'rounded-lg border transition-terminal',
                    rolledBack
                      ? 'border-line-subtle bg-surface-1/40'
                      : 'border-line bg-surface-2/40 hover:border-line-strong',
                  )}
                >
                  <div className="flex flex-col gap-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {rolledBack ? (
                            <Badge tone="neutral" dot>
                              已撤销
                            </Badge>
                          ) : (
                            <Badge tone="profit" dot>
                              已导入
                            </Badge>
                          )}
                          <span
                            className={cn(
                              'font-mono text-[13px] tabular-nums',
                              rolledBack ? 'text-ink-3' : 'text-ink',
                            )}
                          >
                            {formatDateTimeFull(group.importedAt)}
                          </span>
                          <span className="text-[11px] text-ink-3">· {group.files.length} 个文件</span>
                        </div>
                        {rolledBack && (
                          <div className="text-[11px] text-ink-3">
                            {rolledAt ? (
                              <>
                                撤销于 <span className="font-mono tabular-nums">{formatDateTimeFull(rolledAt)}</span>
                                · 账号与成本记录保留
                              </>
                            ) : (
                              '该次导入已撤销'
                            )}
                          </div>
                        )}
                      </div>
                      <div
                        className="max-w-[300px] text-right"
                        title={
                          impact.basis === 'cash'
                            ? '盈亏影响以 Cash History 资金流水净额为准；Performance 文件只补充交易明细，不重复计入盈亏。'
                            : impact.basis === 'performance'
                              ? '本次导入只包含 Performance 交易明细，未包含 Cash History，因此展示交易毛盈亏（未扣佣金与调整）。'
                              : undefined
                        }
                      >
                        <div className="micro-label">
                          {impact.basis === 'performance' ? '交易毛盈亏' : '净盈亏影响'}
                        </div>
                        <div
                          className={cn(
                            'font-mono text-[17px] leading-tight font-semibold tabular-nums',
                            rolledBack
                              ? 'text-ink-3 line-through decoration-ink-4/70'
                              : signedToneClass(net),
                          )}
                          data-testid="history-impact"
                          data-impact-basis={impact.basis}
                        >
                          {formatMoney(net, { sign: 'always' })}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-ink-3">{impact.note}</div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      {group.files.map((file) => (
                        <div
                          key={file.id}
                          className={cn(
                            'flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md border px-2.5 py-1.5 text-xs',
                            rolledBack
                              ? 'border-line-subtle bg-surface-1/40'
                              : 'border-line-subtle bg-surface-1/70',
                          )}
                        >
                          <FileText
                            className={cn('h-3.5 w-3.5 shrink-0', rolledBack ? 'text-ink-4' : 'text-ink-3')}
                            aria-hidden="true"
                          />
                          <span
                            className={cn(
                              'max-w-[240px] truncate font-medium',
                              rolledBack ? 'text-ink-3' : 'text-ink',
                            )}
                            title={file.fileName}
                          >
                            {file.fileName}
                          </span>
                          <ReportTypeBadge reportType={file.reportType} />
                          {file.accountName && (
                            <span className="inline-flex min-w-0 items-center gap-1 text-ink-3">
                              <span aria-hidden="true">→</span>
                              <span className={cn('truncate', rolledBack ? 'text-ink-3' : 'text-ink-2')}>
                                {file.accountName}
                              </span>
                            </span>
                          )}
                          <span className="ml-auto flex shrink-0 items-center gap-2.5 font-mono text-[11px] tabular-nums">
                            <span className={rolledBack ? 'text-ink-3' : 'text-profit'}>新增 {file.newCount}</span>
                            <span className="text-ink-3">重复 {file.duplicateCount}</span>
                            {file.errorCount > 0 && <span className="text-loss">错误 {file.errorCount}</span>}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-subtle pt-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
                        <span>
                          新增{' '}
                          <span className={cn('font-mono tabular-nums', rolledBack ? 'text-ink-3' : 'text-ink-2')}>
                            {group.totals.newCount}
                          </span>
                        </span>
                        <span>
                          重复{' '}
                          <span className={cn('font-mono tabular-nums', rolledBack ? 'text-ink-3' : 'text-ink-2')}>
                            {group.totals.duplicateCount}
                          </span>
                        </span>
                        <span>
                          错误{' '}
                          <span
                            className={cn(
                              'font-mono tabular-nums',
                              group.totals.errorCount > 0 && !rolledBack ? 'text-loss' : rolledBack ? 'text-ink-3' : 'text-ink-2',
                            )}
                          >
                            {group.totals.errorCount}
                          </span>
                        </span>
                        {accountNames.length > 0 && (
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <Wallet className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className={cn('truncate', rolledBack ? 'text-ink-3' : 'text-ink-2')}>
                              {accountNames.join('、')}
                            </span>
                          </span>
                        )}
                      </div>
                      {!rolledBack && (
                        <Button
                          variant="danger"
                          size="xs"
                          icon={<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />}
                          loading={busy}
                          disabled={rollingBackId !== null && !busy}
                          onClick={() => setTarget(group)}
                        >
                          撤销本次导入
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(target)}
        tone="danger"
        title="撤销本次导入？"
        confirmLabel="确认撤销"
        cancelLabel="取消"
        loading={Boolean(target && rollingBackId === target.groupId)}
        onClose={() => {
          if (!rollingBackId) setTarget(null);
        }}
        onCancel={() => {
          if (!rollingBackId) setTarget(null);
        }}
        onConfirm={handleConfirm}
        description={
          target ? (
            <>
              将移除 <span className="font-mono text-ink">{formatDateTimeFull(target.importedAt)}</span> 这次导入新增的{' '}
              <span className="font-mono text-ink">{target.totals.newCount}</span> 条记录（{target.files.length} 个文件写入的资金流水与交易明细）。
              撤销后同一批文件可以重新导入。
            </>
          ) : null
        }
        consequences="该次导入创建的资金流水与交易明细会被删除，相关账号的每日盈亏与余额将随之变化；已创建的账号、成本与出金记录会保留，账号不会随撤销被删除。"
      />
    </>
  );
}
