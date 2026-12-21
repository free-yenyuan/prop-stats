import { useMemo, useState } from 'react';
import { ListOrdered, Upload } from 'lucide-react';
import { Button, EmptyState, InfoHint, Panel } from '@/components/ui';
import type { AccountDetail } from '@/lib/types';
import { cn, formatDuration } from '@/lib/format';
import { useMediaQuery } from '@/lib/hooks';
import { formatSignedMoney, formatTradeTime, pnlTextClass } from '../utils';

export interface TradesTabProps {
  detail: AccountDetail;
  onImport: () => void;
}

const PAGE_SIZE = 50;

export function TradesTab({ detail, onImport }: TradesTabProps) {
  const { account, trades } = detail;
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Buy/sell prices are secondary; hide them under 1024 so no column is cut.
  const showPrices = useMediaQuery('(min-width: 1024px)', true);

  const stats = useMemo(() => {
    const total = trades.length;
    const wins = trades.filter((t) => t.pnlCents > 0).length;
    const losses = trades.filter((t) => t.pnlCents < 0).length;
    const flat = total - wins - losses;
    const matched = trades.filter((t) => t.matchedLedger).length;
    const winRate = total > 0 ? (wins / total) * 100 : 0;
    return { total, wins, losses, flat, matched, unmatched: total - matched, winRate };
  }, [trades]);

  const visible = trades.slice(0, limit);

  const thBase = 'whitespace-nowrap px-2.5 py-2.5 text-[11px] font-medium tracking-wide text-ink-3';
  const thNum = `${thBase} text-right`;
  const tdNum = 'whitespace-nowrap px-2.5 py-2 text-right font-mono text-xs tabular-nums';

  return (
    <Panel
      padding="none"
      title="交易记录"
      subtitle="来自 Tradovate Performance 明细；仅当某交易日未被已提交现金流覆盖时，才以交易明细估算当日盈亏。"
      actions={
        <Button
          variant="secondary"
          size="sm"
          icon={<Upload className="h-3.5 w-3.5" aria-hidden="true" />}
          onClick={onImport}
        >
          导入 Tradovate
        </Button>
      }
    >
      {trades.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<ListOrdered className="h-4 w-4" aria-hidden="true" />}
            title="暂无交易记录"
            description="使用右上角「导入 Tradovate」导入 Performance.csv 后，可查看逐笔交易、持仓时长、胜率与流水匹配情况。"
          />
        </div>
      ) : (
        <>
          {/* Stats strip */}
          <div className="grid grid-cols-2 gap-px border-b border-line bg-line-subtle sm:grid-cols-4">
            <div className="bg-surface-1 px-4 py-3">
              <div className="micro-label">交易笔数</div>
              <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {stats.total}
              </div>
              <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                盈利 <span className="font-mono text-profit tabular-nums">{stats.wins}</span> · 亏损{' '}
                <span className="font-mono text-loss tabular-nums">{stats.losses}</span> · 持平{' '}
                <span className="font-mono text-ink-2 tabular-nums">{stats.flat}</span>
              </div>
            </div>
            <div className="bg-surface-1 px-4 py-3">
              <div className="micro-label">胜率</div>
              <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {stats.winRate.toFixed(1)}%
              </div>
              <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                盈利笔数 / 总交易笔数（盈亏 &gt; 0）
              </div>
            </div>
            <div className="bg-surface-1 px-4 py-3">
              <div className="micro-label">交易盈亏合计（分成前）</div>
              <div
                className={cn(
                  'mt-1 font-mono text-lg font-semibold tabular-nums',
                  pnlTextClass(account.summary.grossTradePnlCents),
                )}
              >
                {formatSignedMoney(account.summary.grossTradePnlCents)}
              </div>
              <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                交易明细 P&amp;L 合计（未扣佣金）
              </div>
            </div>
            <div className="bg-surface-1 px-4 py-3">
              <div className="micro-label">流水匹配</div>
              <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                {stats.matched}
                <span className="text-sm font-normal text-ink-3"> / {stats.total}</span>
              </div>
              <div className="mt-0.5 text-[11px] leading-4 text-ink-3">
                已匹配 {stats.matched} · 未匹配 {stats.unmatched}
              </div>
            </div>
          </div>

          <table className="w-full table-fixed text-[13px]">
            <caption className="sr-only">
              交易记录：平仓时间、合约、数量、买入价、卖出价、盈亏、持仓时长与流水匹配
            </caption>
            <colgroup>
              <col style={{ width: 126 }} />
              <col style={{ width: 96 }} />
              <col style={{ width: 56 }} />
              {showPrices && <col style={{ width: 96 }} />}
              {showPrices && <col style={{ width: 96 }} />}
              <col style={{ width: 100 }} />
              <col style={{ width: 80 }} />
              <col style={{ width: 110 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-line bg-surface-2/50">
                <th scope="col" className={`${thBase} text-left`}>
                  平仓时间
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  合约
                </th>
                <th scope="col" className={thNum}>
                  数量
                </th>
                {showPrices && (
                  <th scope="col" className={thNum}>
                    买入价
                  </th>
                )}
                {showPrices && (
                  <th scope="col" className={thNum}>
                    卖出价
                  </th>
                )}
                <th scope="col" className={thNum}>
                  盈亏
                </th>
                <th scope="col" className={thNum}>
                  持仓时长
                </th>
                <th scope="col" className={`${thBase} text-left`}>
                  <span className="inline-flex items-center gap-1">
                    流水匹配
                    <InfoHint
                      label="流水匹配说明"
                      content="未匹配表示该笔交易未在 Cash History 的 Trade Paired 事件中找到同合约、同平仓时间、同盈亏的记录；零盈亏为盈亏 $0.00 的交易。已匹配且非零盈亏的行不再重复标记。未匹配交易若落在未覆盖日期，将作为交易估算参与当日盈亏。"
                    />
                  </span>
                </th>
              </tr>
            </thead>
            <tbody>
              {visible.map((t) => (
                <tr
                  key={t.id}
                  className="border-b border-line-subtle transition-terminal last:border-0 hover:bg-white/[0.025]"
                >
                  <td className="whitespace-nowrap px-2.5 py-2 font-mono text-xs tabular-nums text-ink-2">
                    {formatTradeTime(t.exitAt)}
                  </td>
                  <td className="whitespace-nowrap px-2.5 py-2">
                    <span className="inline-flex items-center rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                      {t.symbol}
                    </span>
                  </td>
                  <td className={cn(tdNum, 'text-ink-2')}>{t.qty}</td>
                  {showPrices && (
                    <td className={cn(tdNum, 'text-ink-2')}>{t.buyPrice || '—'}</td>
                  )}
                  {showPrices && (
                    <td className={cn(tdNum, 'text-ink-2')}>{t.sellPrice || '—'}</td>
                  )}
                  <td className={cn(tdNum, 'font-medium', pnlTextClass(t.pnlCents))}>
                    {formatSignedMoney(t.pnlCents)}
                  </td>
                  <td className={cn(tdNum, 'text-ink-2')}>{formatDuration(t.durationSec)}</td>
                  <td className="whitespace-nowrap px-2.5 py-2">
                    {!t.matchedLedger ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] leading-4 text-warning">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-warning"
                          aria-hidden="true"
                        />
                        未匹配
                      </span>
                    ) : t.pnlCents === 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] leading-4 text-ink-3">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full bg-ink-3"
                          aria-hidden="true"
                        />
                        零盈亏
                      </span>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-line-strong bg-surface-2/70">
                <td
                  colSpan={showPrices ? 5 : 3}
                  className="px-2.5 py-2.5 text-xs font-medium text-ink-2"
                >
                  合计 · 显示 {visible.length} / {stats.total} 笔
                </td>
                <td
                  className={cn(
                    tdNum,
                    'py-2.5 text-[13px] font-semibold',
                    pnlTextClass(account.summary.grossTradePnlCents),
                  )}
                >
                  {formatSignedMoney(account.summary.grossTradePnlCents)}
                </td>
                <td className={cn(tdNum, 'py-2.5 text-ink-2')}>
                  胜率 {stats.winRate.toFixed(1)}%
                </td>
                <td className="px-2.5 py-2.5 text-[11px] leading-4 text-ink-2">
                  已匹配 {stats.matched} · 未匹配 {stats.unmatched}
                </td>
              </tr>
            </tfoot>
          </table>

          {trades.length > limit && (
            <div className="flex flex-col items-center gap-1.5 border-t border-line px-4 py-3.5">
              <Button variant="secondary" size="sm" onClick={() => setLimit((n) => n + 100)}>
                再显示 {Math.min(100, trades.length - limit)} 笔
              </Button>
              <span className="font-mono text-[11px] text-ink-3 tabular-nums">
                已显示 {visible.length} / {stats.total} 笔
              </span>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}
