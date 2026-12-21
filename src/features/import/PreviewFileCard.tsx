/**
 * File: src/features/import/PreviewFileCard.tsx
 * Summary: Per-file preview card: detection badge, counts, summary breakdown, reconciliation,
 *          account binding for Performance files, errors/warnings and daily preview rows.
 * Last modified: 2026-12-21
 */
import { useId, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleX,
  FileText,
  Info,
  Link2,
  Unlink,
} from 'lucide-react';
import { Badge, Panel, Select } from '@/components/ui';
import { cn, formatMoney } from '@/lib/format';
import { REPORT_TYPE_LABELS, type AccountBasic, type ImportExternalAccount, type ImportPreviewFile } from '@/lib/types';
import { CountPill, MicroStat, MoneyValue, ReportTypeBadge } from './ImportBits';
import { formatPeriod, signedToneClass } from './importTypes';

export interface NewAccountOption {
  externalId: string;
  name: string;
}

export interface PreviewFileCardProps {
  file: ImportPreviewFile;
  accounts: AccountBasic[];
  newAccountOptions: NewAccountOption[];
  /** Explicit performanceAssignments[fileName], if any. */
  assignment: string | undefined;
  onAssign: (fileName: string, target: string) => void;
}

export function PreviewFileCard({
  file,
  accounts,
  newAccountOptions,
  assignment,
  onAssign,
}: PreviewFileCardProps) {
  const selectId = useId();
  const [dailyOpen, setDailyOpen] = useState(true);
  const s = file.summary;
  const isCash = file.reportType === 'cash_history';
  const isPerf = file.reportType === 'performance';
  const hasErrors = file.errors.length > 0 || file.reportType === null;
  const filteredWarnings = file.warnings.filter(
    (w) => !(file.alreadyImported && w.includes('完全相同')),
  );
  const needsAccount = isPerf && file.needsAccount;
  const hasNewRows = file.newCount > 0;
  const zeroParts: string[] = [];
  if (file.duplicateCount > 0) zeroParts.push(`重复 ${file.duplicateCount} 行`);
  if (file.skippedCount > 0) zeroParts.push(`跳过 ${file.skippedCount} 行`);
  if (file.errorCount > 0) zeroParts.push(`错误 ${file.errorCount} 行`);
  const zeroDetail = zeroParts.length > 0 ? `（${zeroParts.join(' · ')}）` : '';
  const balanceChainBadge =
    isCash && s.balanceChainOk !== null ? (
      s.balanceChainOk ? (
        <Badge tone="profit" size="sm" dot>
          余额链连续
        </Badge>
      ) : (
        <Badge tone="warning" size="sm" icon={<AlertTriangle className="h-3 w-3" />}>
          余额链不连续
        </Badge>
      )
    ) : null;

  const assignmentOptions = [
    ...accounts.map((a) => ({ value: a.id, label: `${a.name} · ${a.firmName}` })),
    ...newAccountOptions.map((o) => ({
      value: `new:${o.externalId}`,
      label: `新建账号（来自 Cash History）: new:${o.externalId}`,
    })),
  ];
  const placeholder = needsAccount
    ? '请选择该 Performance 文件对应的目标账号'
    : `自动绑定：${file.resolvedAccountName ?? (file.resolvedAccountId?.startsWith('new:') ? '新建账号' : '—')}`;

  const boundToNew = Boolean(file.resolvedAccountId?.startsWith('new:'));
  const bindBadge = needsAccount ? (
    <Badge tone="warning" dot size="sm">
      待指定账号
    </Badge>
  ) : assignment ? (
    <Badge tone="info" dot size="sm">
      已手动指定 · {file.resolvedAccountName ?? '—'}
    </Badge>
  ) : (
    <Badge tone="profit" dot size="sm">
      已自动绑定{boundToNew ? '新建账号' : ''} · {file.resolvedAccountName ?? '—'}
    </Badge>
  );

  return (
    <Panel
      padding="none"
      className={cn(
        'overflow-hidden transition-terminal',
        file.reportType === null
          ? 'border-loss-line'
          : needsAccount
            ? 'border-warning-line'
            : file.alreadyImported
              ? 'border-warning-line/60'
              : 'border-line',
      )}
      data-testid={`preview-file-${file.fileName}`}
    >
      <div className="space-y-3.5 p-4 sm:p-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              aria-hidden="true"
              className={cn(
                'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                isCash
                  ? 'border-accent-line bg-accent-soft text-accent'
                  : isPerf
                    ? 'border-info-line bg-info-soft text-info'
                    : 'border-loss-line bg-loss-soft text-loss',
              )}
            >
              <FileText className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="max-w-full truncate text-[14px] font-medium text-ink" title={file.fileName}>
                  {file.fileName}
                </span>
                <ReportTypeBadge reportType={file.reportType} />
                {file.alreadyImported && (
                  <Badge tone="warning" size="sm" dot>
                    已导入过
                  </Badge>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                  <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  {formatPeriod(file.periodStart, file.periodEnd)}
                </span>
                <span>
                  行数 <span className="font-mono text-ink-2 tabular-nums">{file.rowCount}</span>
                </span>
                {file.accountExternalId && (
                  <span className="inline-flex items-center gap-1">
                    <Link2 className="h-3 w-3" aria-hidden="true" />
                    Tradovate ID <span className="font-mono text-ink-2">{file.accountExternalId}</span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <CountPill label="新增" value={file.newCount} tone="profit" />
            <CountPill label="重复" value={file.duplicateCount} tone="neutral" />
            <CountPill label="跳过" value={file.skippedCount} tone="neutral" />
            <CountPill label="错误" value={file.errorCount} tone="loss" />
          </div>
        </div>

        {/* Already imported banner */}
        {file.alreadyImported && (
          <div className="flex items-start gap-2 rounded-md border border-warning-line bg-warning-soft/50 px-3 py-2 text-xs leading-relaxed text-ink-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
            <span>
              该文件与已提交的导入内容完全一致（哈希相同），本次不会新增任何记录。若要重新导入，请先撤销原导入或换用其他账号。
            </span>
          </div>
        )}

        {/* Errors */}
        {file.errors.length > 0 && (
          <div className="rounded-md border border-loss-line bg-loss-soft/45 px-3 py-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-loss">
              <CircleX className="h-3.5 w-3.5" aria-hidden="true" />
              解析错误 · {file.errors.length} 行
            </div>
            <ul className="mt-1.5 max-h-36 space-y-1 overflow-y-auto pr-1 text-xs leading-relaxed text-ink-2">
              {file.errors.slice(0, 20).map((err, index) => (
                <li key={`${index}-${err}`} className="break-words">
                  {err}
                </li>
              ))}
              {file.errors.length > 20 && (
                <li className="text-ink-3">… 另有 {file.errors.length - 20} 条错误未显示</li>
              )}
            </ul>
          </div>
        )}

        {/* Warnings */}
        {filteredWarnings.length > 0 && (
          <ul className="space-y-1.5 rounded-md border border-warning-line/70 bg-warning-soft/30 px-3 py-2 text-xs leading-relaxed text-ink-2">
            {filteredWarnings.map((warn, index) => (
              <li key={`${index}-${warn}`} className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                <span className="min-w-0 break-words">{warn}</span>
              </li>
            ))}
          </ul>
        )}

        {/* Performance account binding */}
        {isPerf && (
          <div
            className={cn(
              'flex flex-col gap-2.5 rounded-md border px-3 py-3 sm:flex-row sm:items-end sm:justify-between',
              needsAccount
                ? 'border-warning-line bg-warning-soft/25'
                : 'border-line bg-surface-2/40',
            )}
          >
            <div className="min-w-0 flex-1 sm:max-w-[560px]">
              <Select
                id={selectId}
                size="sm"
                label="目标账号"
                value={assignment ?? ''}
                placeholder={placeholder}
                onValueChange={(value) => onAssign(file.fileName, value)}
                options={assignmentOptions}
                error={needsAccount ? '未指定账号：无法确定该 Performance 文件的交易归属' : undefined}
                hint={
                  needsAccount
                    ? undefined
                    : 'Performance 文件没有账号列；留空时由系统按 Cash History 的归属自动绑定。'
                }
              />
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 sm:pb-6">
              {bindBadge}
              {assignment && (
                <button
                  type="button"
                  onClick={() => onAssign(file.fileName, '')}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded px-1.5 text-[11px] text-ink-3 transition-terminal hover:bg-white/[0.05] hover:text-ink"
                >
                  <Unlink className="h-3 w-3" aria-hidden="true" />
                  恢复自动
                </button>
              )}
            </div>
          </div>
        )}

        {/* Summary breakdown: only new rows are scored; zero-new files get an explicit state */}
        {file.reportType !== null && !hasNewRows && (
          <div
            className="rounded-md border border-line bg-surface-1/60 px-3 py-2.5"
            data-testid={`preview-file-zero-new-${file.fileName}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="micro-label">新增行汇总</span>
              {balanceChainBadge}
            </div>
            <div className="mt-1.5 flex items-start gap-2 text-xs leading-relaxed text-ink-2">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
              <div className="min-w-0">
                <p>
                  <span className="font-medium text-ink">该文件没有新增行{zeroDetail}</span>
                  ，未参与本次核对与写入。
                  {file.alreadyImported && (
                    <span className="text-ink-3">
                      {' '}
                      原文件内容与已导入批次相同，不会重复记账；如需重新导入，请先撤销原导入。
                    </span>
                  )}
                </p>
                {isCash && (s.startingBalanceCents !== null || s.endingBalanceCents !== null) && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-3">
                    {s.startingBalanceCents !== null && (
                      <span>
                        源文件期初余额{' '}
                        <span className="font-mono text-ink-2 tabular-nums">
                          {formatMoney(s.startingBalanceCents, { sign: 'never' })}
                        </span>
                      </span>
                    )}
                    {s.endingBalanceCents !== null && (
                      <span>
                        源文件期末余额{' '}
                        <span className="font-mono text-ink-2 tabular-nums">
                          {formatMoney(s.endingBalanceCents, { sign: 'never' })}
                        </span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {file.reportType !== null && hasNewRows && (
          <div className="rounded-md border border-line bg-surface-1/60 px-3 py-2.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="micro-label">新增行汇总</span>
                <span className="text-[11px] text-ink-3">仅统计本次将新增并参与对账的行</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {balanceChainBadge}
                {isPerf && (
                  <>
                    <Badge tone={s.matchedTrades > 0 ? 'profit' : 'neutral'} size="sm" dot={s.matchedTrades > 0}>
                      已匹配 {s.matchedTrades}
                    </Badge>
                    <Badge tone={s.unmatchedTrades > 0 ? 'warning' : 'neutral'} size="sm" dot={s.unmatchedTrades > 0}>
                      未匹配 {s.unmatchedTrades}
                    </Badge>
                    <Badge tone="neutral" size="sm">
                      零盈亏 {s.zeroPnlTrades}
                    </Badge>
                  </>
                )}
              </div>
            </div>

            {isCash ? (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4 xl:grid-cols-8">
                <MicroStat label="平仓盈亏">
                  <MoneyValue cents={s.grossTradePnlCents} />
                </MicroStat>
                <MicroStat label="佣金">
                  <MoneyValue cents={s.commissionCents} />
                </MicroStat>
                <MicroStat label="手工调整">
                  <MoneyValue cents={s.adjustmentCents} />
                </MicroStat>
                <MicroStat label="其他">
                  <MoneyValue cents={s.otherCents} />
                </MicroStat>
                <MicroStat label="净盈亏">
                  <MoneyValue cents={s.netPnlCents} className="font-semibold" />
                </MicroStat>
                <MicroStat label="入金 / 划转">
                  <MoneyValue cents={s.fundingCents} />
                </MicroStat>
                <MicroStat label="期初余额">
                  <span className="text-ink-2">
                    {s.startingBalanceCents === null ? '—' : formatMoney(s.startingBalanceCents, { sign: 'never' })}
                  </span>
                </MicroStat>
                <MicroStat label="期末余额">
                  <span className="text-ink">
                    {s.endingBalanceCents === null ? '—' : formatMoney(s.endingBalanceCents, { sign: 'never' })}
                  </span>
                </MicroStat>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4 xl:grid-cols-7">
                <MicroStat label="交易笔数">
                  <span>{s.tradeCount}</span>
                </MicroStat>
                <MicroStat label="盈利笔数">
                  <span className="text-profit">{s.winTradeCount}</span>
                </MicroStat>
                <MicroStat label="毛盈亏">
                  <MoneyValue cents={s.grossTradePnlCents} />
                </MicroStat>
                <MicroStat label="净盈亏">
                  <MoneyValue cents={s.netPnlCents} className="font-semibold" />
                </MicroStat>
                <MicroStat label="已匹配流水">
                  <span className={s.matchedTrades > 0 ? 'text-profit' : 'text-ink-2'}>{s.matchedTrades}</span>
                </MicroStat>
                <MicroStat label="未匹配">
                  <span className={s.unmatchedTrades > 0 ? 'text-warning' : 'text-ink-2'}>{s.unmatchedTrades}</span>
                </MicroStat>
                <MicroStat label="零盈亏交易">
                  <span className="text-ink-2">{s.zeroPnlTrades}</span>
                </MicroStat>
              </div>
            )}
          </div>
        )}

        {/* Daily preview */}
        {file.dailyPreview.length > 0 && (
          <div>
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setDailyOpen((open) => !open)}
                aria-expanded={dailyOpen}
                className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium tracking-wide text-ink-3 uppercase transition-terminal hover:text-ink-2"
              >
                {dailyOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                按日预览 · {file.dailyPreview.length} 天
              </button>
              <span className="text-[11px] text-ink-3">
                {isCash ? '每日净盈亏（资金流水口径）' : '每日毛盈亏（交易明细口径）'}
              </span>
            </div>
            {dailyOpen && (
              <div className="grid max-h-[172px] grid-cols-1 gap-x-4 overflow-y-auto rounded-md border border-line bg-surface-1/60 p-1.5 min-[420px]:grid-cols-2 sm:grid-cols-3 xl:grid-cols-4">
                {file.dailyPreview.map((row) => (
                  <div
                    key={`${row.date}-${row.label}`}
                    className="flex items-center justify-between gap-3 rounded px-2 py-1 text-xs transition-terminal hover:bg-white/[0.035]"
                    title={row.label}
                  >
                    <span className="font-mono text-ink-2 tabular-nums">{row.date.slice(5).replace('-', '/')}</span>
                    <span className={cn('font-mono tabular-nums', signedToneClass(row.amountCents))}>
                      {formatMoney(row.amountCents, { sign: 'always' })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {needsAccount && (
          <div className="flex items-start gap-2 text-xs leading-relaxed text-warning">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              该 {REPORT_TYPE_LABELS.performance} 文件尚未绑定目标账号，请在上方选择已有账号，或在 Cash History 中新建账号后选择「新建账号（来自 Cash History）」。
            </span>
          </div>
        )}

        {isPerf && !needsAccount && s.matchedTrades > 0 && s.unmatchedTrades === 0 && (
          <div className="flex items-start gap-2 text-xs leading-relaxed text-ink-3">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-profit" aria-hidden="true" />
            <span>全部交易已与 Cash History 的 Trade Paired 流水对账一致；日盈亏以 Cash History 为准，不会重复计入。</span>
          </div>
        )}

        {hasErrors && file.reportType === null && file.errors.length === 0 && (
          <div className="flex items-start gap-2 rounded-md border border-loss-line bg-loss-soft/45 px-3 py-2 text-xs text-loss">
            <CircleX className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            无法识别该文件，请确认它是 Tradovate 导出的 Performance 或 Cash History CSV。
          </div>
        )}
      </div>
    </Panel>
  );
}
