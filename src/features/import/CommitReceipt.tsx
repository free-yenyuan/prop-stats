/**
 * File: src/features/import/CommitReceipt.tsx
 * Summary: Success receipt shown after a commit (imported files, counts, net P&L, accounts created).
 * Last modified: 2026-12-21
 */
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, FileText, Plus, ReceiptText, Wallet } from 'lucide-react';
import { Badge, Button } from '@/components/ui';
import { cn, formatDateTimeFull, formatMoney } from '@/lib/format';
import type { ImportCommitResponse } from '@/lib/types';
import { LINK_BUTTON_MD, LINK_BUTTON_SM, ReportTypeBadge } from './ImportBits';
import { shortGroupId, signedToneClass } from './importTypes';

export interface CommitReceiptProps {
  result: ImportCommitResponse;
  at: string;
  onContinue: () => void;
}

function ReceiptTile({
  label,
  value,
  tone,
  sub,
}: {
  label: string;
  value: string;
  tone?: string;
  sub?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface-2/45 px-4 py-3">
      <div className="micro-label truncate">{label}</div>
      <div className={cn('mt-1 truncate font-mono text-[20px] leading-tight font-semibold tabular-nums', tone ?? 'text-ink')}>
        {value}
      </div>
      {sub && <div className="mt-0.5 truncate text-[11px] text-ink-3">{sub}</div>}
    </div>
  );
}

export function CommitReceipt({ result, at, onContinue }: CommitReceiptProps) {
  const firstAccount = result.accountsCreated[0];
  const accountsHref = firstAccount ? `/accounts/${firstAccount.id}` : '/accounts';

  return (
    <section
      aria-label="导入回执"
      data-testid="commit-receipt"
      className="overflow-hidden rounded-xl border border-profit-line bg-surface-1 animate-fade-in"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-profit-line/60 bg-profit-soft/35 px-5 py-4">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-profit-line bg-profit-soft text-profit"
          >
            <ReceiptText className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="micro-label text-profit/90">IMPORT RECEIPT · 导入回执</div>
            <h2 className="mt-0.5 text-[17px] font-semibold tracking-tight text-ink">导入完成，已写入账本</h2>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-2">
              <span className="font-mono tabular-nums">{formatDateTimeFull(at)}</span>
              <span className="text-ink-3">·</span>
              <span>
                回执编号 <span className="font-mono text-ink-2">#{shortGroupId(result.groupId)}</span>
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={accountsHref} className={LINK_BUTTON_MD}>
            <Wallet className="h-4 w-4" aria-hidden="true" />
            查看账号
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <Button
            variant="primary"
            size="md"
            onClick={onContinue}
            icon={<Plus className="h-4 w-4" aria-hidden="true" />}
          >
            继续导入
          </Button>
        </div>
      </div>

      <div className="space-y-4 px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          {result.files.map((batch) => (
            <span
              key={batch.id}
              className="inline-flex min-w-0 max-w-full items-center gap-2 rounded-md border border-line bg-surface-2/70 py-1 pr-2 pl-2.5 text-xs"
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
              <span className="max-w-[240px] truncate font-medium text-ink" title={batch.fileName}>
                {batch.fileName}
              </span>
              <ReportTypeBadge reportType={batch.reportType} />
            </span>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          <ReceiptTile
            label="导入文件"
            value={String(result.files.length)}
            sub={result.files.map((f) => f.fileName).join(' · ')}
          />
          <ReceiptTile
            label="新增资金流水"
            value={String(result.newCashEvents)}
            sub="Cash History 账本记录"
            tone={result.newCashEvents > 0 ? 'text-ink' : 'text-ink-3'}
          />
          <ReceiptTile
            label="新增交易明细"
            value={String(result.newTrades)}
            sub="Performance 交易记录"
            tone={result.newTrades > 0 ? 'text-ink' : 'text-ink-3'}
          />
          <ReceiptTile
            label="重复跳过"
            value={String(result.duplicateRows)}
            sub={result.duplicateRows > 0 ? '已存在于账本' : '没有重复记录'}
            tone={result.duplicateRows > 0 ? 'text-warning' : 'text-ink-2'}
          />
          <ReceiptTile
            label="净盈亏影响"
            value={formatMoney(result.netPnlCents, { sign: 'always' })}
            sub="计入账本的新记录"
            tone={signedToneClass(result.netPnlCents)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
          <span className="micro-label mr-1">新建账号</span>
          {result.accountsCreated.length === 0 ? (
            <span className="text-xs text-ink-3">本次导入未创建新账号，流水已写入所选 / 已关联账号。</span>
          ) : (
            result.accountsCreated.map((account) => (
              <Link
                key={account.id}
                to={`/accounts/${account.id}`}
                className={cn(LINK_BUTTON_SM, 'h-7 gap-1.5 px-2.5 text-[11px]')}
              >
                <Wallet className="h-3.5 w-3.5 text-profit" aria-hidden="true" />
                <span>{account.name}</span>
                <span className="font-mono text-ink-3 tabular-nums">
                  {formatMoney(account.sizeCents, { sign: 'never' })}
                </span>
                <ArrowUpRight className="h-3 w-3 text-ink-3" aria-hidden="true" />
              </Link>
            ))
          )}
          {result.accountsCreated.length > 0 && (
            <Badge tone="profit" size="sm" dot>
              已创建 {result.accountsCreated.length} 个账号并写入 Tradovate 别名
            </Badge>
          )}
        </div>
      </div>
    </section>
  );
}
