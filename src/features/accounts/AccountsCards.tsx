import { Link } from 'react-router-dom';
import { Copy } from 'lucide-react';
import { IconButton } from '@/components/ui';
import type { AccountSummary } from '@/lib/types';
import { cn, formatDateDot, formatMoney, formatSplitRate } from '@/lib/format';
import { balanceStaleness, formatSignedMoney, pnlTextClass } from './utils';
import { FirmMark } from './FirmMark';
import { StatusMenu } from './StatusMenu';

export interface AccountsCardsProps {
  accounts: AccountSummary[];
  onOpen: (account: AccountSummary) => void;
  onDuplicate: (account: AccountSummary) => void;
}

/**
 * Stacked card/list fallback for the accounts table below 1024px (tablet /
 * mobile drawer widths) so every core metric stays readable without hidden
 * horizontal clipping. Mirrors the cash ledger's card fallback.
 */
export function AccountsCards({ accounts, onOpen, onDuplicate }: AccountsCardsProps) {
  return (
    <ul className="divide-y divide-line-subtle" aria-label="账号列表">
      {accounts.map((a) => {
        const s = a.summary;
        const staleness = balanceStaleness(a.latestBalanceDate, a.lastActivityDate);
        return (
          <li
            key={a.id}
            onClick={() => onOpen(a)}
            className="group cursor-pointer px-4 py-4 transition-terminal hover:bg-white/[0.025]"
          >
            <div className="flex items-start gap-3">
              <FirmMark name={a.firmName} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Link
                    to={`/accounts/${a.id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="min-w-0 truncate text-sm font-medium text-ink transition-terminal group-hover:text-accent focus-visible:text-accent"
                  >
                    {a.name}
                  </Link>
                  <span className="font-mono text-[11px] tabular-nums text-ink-3">
                    规模{' '}
                    <span className="text-ink-2">
                      {formatMoney(a.sizeCents, { sign: 'never' })}
                    </span>
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-ink-3">
                  <span>{a.firmName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{a.accountTypeName ?? '未设置类型'}</span>
                </div>
              </div>
              <div
                className="flex shrink-0 items-center gap-1"
                onClick={(e) => e.stopPropagation()}
              >
                <IconButton
                  size="sm"
                  variant="ghost"
                  label={`复制账号 ${a.name}`}
                  title={`复制账号 ${a.name}`}
                  icon={<Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                  onClick={(e) => {
                    e.stopPropagation();
                    onDuplicate(a);
                  }}
                  className="hover:border-accent-line hover:bg-accent-soft hover:text-accent"
                />
                <StatusMenu
                  accountId={a.id}
                  accountName={a.name}
                  status={a.status}
                  size="sm"
                />
              </div>
            </div>

            <dl className="mt-3.5 grid grid-cols-2 gap-x-4 gap-y-3.5 sm:pl-12">
              <div className="min-w-0">
                <dt className="micro-label">已落袋净收益</dt>
                <dd
                  className={cn(
                    'mt-0.5 font-mono text-base leading-6 font-semibold tabular-nums',
                    pnlTextClass(s.cashNetCents),
                  )}
                >
                  {formatSignedMoney(s.cashNetCents)}
                </dd>
                <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
                  <span className="whitespace-nowrap">
                    到账出金{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatMoney(s.paidOutCents)}
                    </span>
                  </span>{' '}
                  <span className="whitespace-nowrap">
                    − 直接成本{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatMoney(s.totalCostsCents)}
                    </span>
                  </span>
                </div>
              </div>

              <div className="min-w-0">
                <dt className="micro-label">分成前 → 分成后</dt>
                <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-1 font-mono text-[13px] leading-6 tabular-nums">
                  <span className={pnlTextClass(s.preSplitPnlCents)}>
                    {formatSignedMoney(s.preSplitPnlCents)}
                  </span>
                  <span className="text-ink-3" aria-hidden="true">
                    →
                  </span>
                  <span className={cn('font-medium', pnlTextClass(s.afterSplitPnlCents))}>
                    {formatSignedMoney(s.afterSplitPnlCents)}
                  </span>
                </dd>
                <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
                  交易净收益（不含成本）· 分成后按日计算
                </div>
              </div>

              <div className="min-w-0">
                <dt className="micro-label">分成比例 / 直接成本</dt>
                <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono text-base leading-6 font-medium text-ink tabular-nums">
                    {formatSplitRate(a.currentSplitBps)}
                  </span>
                  <span className="text-[11px] text-ink-3">
                    直接成本{' '}
                    <span className="font-mono text-ink-2 tabular-nums">
                      {formatMoney(s.totalCostsCents)}
                    </span>
                  </span>
                </dd>
                <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
                  成本 100% 由交易员承担，不参与分成
                </div>
              </div>

              <div className="min-w-0">
                <dt className="micro-label">Tradovate 余额 / 最近动态</dt>
                {a.latestBalanceCents !== null ? (
                  <>
                    <dd className="mt-0.5 font-mono text-base leading-6 font-medium text-ink tabular-nums">
                      {formatMoney(a.latestBalanceCents)}
                    </dd>
                    <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
                      截至{' '}
                      <span className="font-mono tabular-nums">
                        {formatDateDot(a.latestBalanceDate)}
                      </span>
                      {staleness.days !== null && staleness.days > 0
                        ? ` · ${staleness.days} 天前`
                        : ' · 今日'}
                      {staleness.stale && (
                        <span className="mt-0.5 block text-warning">
                          {staleness.behindActivity && a.lastActivityDate
                            ? `余额可能滞后：最近活动 ${formatDateDot(a.lastActivityDate)}`
                            : '余额快照已超过 3 天未更新'}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <dd className="mt-0.5 font-mono text-base leading-6 text-ink-3">—</dd>
                    <div className="mt-0.5 text-[11px] leading-snug text-ink-3">
                      {a.lastActivityDate ? (
                        <>
                          最近活动{' '}
                          <span className="font-mono tabular-nums">
                            {formatDateDot(a.lastActivityDate)}
                          </span>
                        </>
                      ) : (
                        '暂无活动'
                      )}
                    </div>
                  </>
                )}
              </div>
            </dl>
          </li>
        );
      })}
    </ul>
  );
}
