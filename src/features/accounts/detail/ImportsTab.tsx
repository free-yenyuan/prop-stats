import { FileSpreadsheet, Upload } from 'lucide-react';
import { Badge, Button, EmptyState, Panel } from '@/components/ui';
import { REPORT_TYPE_LABELS, type AccountDetail, type ImportBatch } from '@/lib/types';
import { cn, formatDateDot } from '@/lib/format';
import { historyStamp } from '../utils';

export interface ImportsTabProps {
  detail: AccountDetail;
  onImport: () => void;
}

function batchStatusBadge(batch: ImportBatch) {
  if (batch.status === 'rolled_back') {
    return (
      <Badge size="sm" tone="neutral" dot>
        已回滚
      </Badge>
    );
  }
  if (batch.errorCount > 0) {
    return (
      <Badge size="sm" tone="warning" dot>
        已提交（含错误行）
      </Badge>
    );
  }
  return (
    <Badge size="sm" tone="profit" dot>
      已提交
    </Badge>
  );
}

function periodLabel(batch: ImportBatch): string {
  if (!batch.periodStart && !batch.periodEnd) return '—';
  if (batch.periodStart && batch.periodEnd && batch.periodStart === batch.periodEnd) {
    return formatDateDot(batch.periodStart);
  }
  return `${formatDateDot(batch.periodStart)} – ${formatDateDot(batch.periodEnd)}`;
}

export function ImportsTab({ detail, onImport }: ImportsTabProps) {
  const { imports } = detail;

  const thBase = 'whitespace-nowrap px-3 py-2.5 text-[11px] font-medium tracking-wide text-ink-3';
  const thNum = `${thBase} text-right`;
  const tdNum = 'whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs tabular-nums';

  const totals = imports.reduce(
    (acc, b) => {
      if (b.status === 'committed') {
        acc.committed += 1;
        acc.rows += b.rowCount;
        acc.newRows += b.newCount;
        acc.duplicates += b.duplicateCount;
        acc.errors += b.errorCount;
      } else {
        acc.rolledBack += 1;
      }
      return acc;
    },
    { committed: 0, rolledBack: 0, rows: 0, newRows: 0, duplicates: 0, errors: 0 },
  );

  return (
    <Panel
      padding="none"
      title="导入记录"
      subtitle="与该账号相关的 Tradovate 导入批次；回滚导入会移除对应流水与交易（已回滚批次不计入合计）。"
      actions={
        <Button
          variant="secondary"
          size="sm"
          icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onImport}
        >
          前往导入
        </Button>
      }
      footer={
        imports.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
            <span>
              已提交 {totals.committed} 个批次
              {totals.rolledBack > 0 ? ` · 已回滚 ${totals.rolledBack} 个批次` : ''}
            </span>
            <span className="font-mono tabular-nums">
              行数 {totals.rows} · 新增 {totals.newRows} · 重复 {totals.duplicates} · 错误 {totals.errors}
            </span>
          </div>
        ) : undefined
      }
    >
      {imports.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />}
            title="暂无导入记录"
            description="导入 Tradovate Cash History.csv 或 Performance.csv 后，解析与提交结果会显示在这里。"
            action={
              <Button
                variant="secondary"
                size="sm"
                icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
                onClick={onImport}
              >
                导入 Tradovate
              </Button>
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-[13px]">
            <thead>
              <tr className="border-b border-line bg-surface-2/50">
                <th scope="col" className={`${thBase} text-left`}>
                  导入时间
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  文件
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  报表类型
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  状态
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  覆盖期间
                </th>
                <th scope="col" className={thNum}>
                  行数
                </th>
                <th scope="col" className={thNum}>
                  新增
                </th>
                <th scope="col" className={thNum}>
                  重复
                </th>
                <th scope="col" className={thNum}>
                  错误
                </th>
              </tr>
            </thead>
            <tbody>
              {imports.map((b) => (
                <tr
                  key={b.id}
                  className={cn(
                    'border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.025]',
                    b.status === 'rolled_back' && 'opacity-70',
                  )}
                >
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                    {historyStamp(b.importedAt)}
                  </td>
                  <td className="max-w-[240px] px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <FileSpreadsheet
                        className="h-3.5 w-3.5 shrink-0 text-ink-3"
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium text-ink" title={b.fileName}>
                        {b.fileName}
                      </span>
                    </div>
                    {b.accountName && (
                      <div className="mt-0.5 pl-[22px] text-[11px] text-ink-3">{b.accountName}</div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-2">
                    {REPORT_TYPE_LABELS[b.reportType]}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">
                    {batchStatusBadge(b)}
                    {b.status === 'rolled_back' && b.rolledBackAt && (
                      <div className="mt-1 font-mono text-[11px] tabular-nums text-ink-3">
                        回滚于 {historyStamp(b.rolledBackAt)}
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs tabular-nums text-ink-2">
                    {periodLabel(b)}
                  </td>
                  <td className={cn(tdNum, 'text-ink-2')}>{b.rowCount}</td>
                  <td className={cn(tdNum, 'font-medium', b.status === 'committed' ? 'text-profit' : 'text-ink-3')}>
                    {b.newCount}
                  </td>
                  <td className={cn(tdNum, 'text-ink-2')}>{b.duplicateCount}</td>
                  <td className={cn(tdNum, b.errorCount > 0 ? 'font-medium text-loss' : 'text-ink-3')}>
                    {b.errorCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
