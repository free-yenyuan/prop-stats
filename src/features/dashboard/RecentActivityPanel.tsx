import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Banknote,
  ChevronRight,
  FileUp,
  PenLine,
  ReceiptText,
  UserPlus,
} from 'lucide-react';
import { EmptyState, Panel } from '@/components/ui';
import {
  cn,
  formatDateCN,
  formatDateShort,
  formatDateTimeFull,
  formatDateTimeShort,
} from '@/lib/format';
import { useDisplayCurrency } from '@/lib/currency';
import type { ActivityItem } from '@/lib/types';
import { ActionLink } from './parts';
import { activityDisplay } from './dashboard-utils';

const KIND_SHELL: Record<ActivityItem['kind'], string> = {
  import: 'border-info-line bg-info-soft text-info',
  payout: 'border-profit-line bg-profit-soft text-profit',
  cost: 'border-warning-line bg-warning-soft text-warning',
  manual_pnl: 'border-accent-line bg-accent-soft text-accent',
  account: 'border-line-strong bg-surface-2 text-ink-2',
};

function ActivityIcon({ kind }: { kind: ActivityItem['kind'] }) {
  switch (kind) {
    case 'import':
      return <FileUp className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'payout':
      return <Banknote className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'cost':
      return <ReceiptText className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'manual_pnl':
      return <PenLine className="h-3.5 w-3.5" aria-hidden="true" />;
    case 'account':
    default:
      return <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />;
  }
}

function activityTarget(item: ActivityItem): string | null {
  if (item.kind === 'import') return '/import';
  if (item.kind === 'payout' || item.kind === 'cost') return '/cash';
  if (item.accountId) return `/accounts/${item.accountId}`;
  return null;
}

function activityDateLabel(value: string): string {
  return value.includes('T') ? formatDateTimeShort(value) : formatDateShort(value);
}

function activityDateTitle(value: string): string {
  return value.includes('T') ? formatDateTimeFull(value) : formatDateCN(value);
}

export interface RecentActivityPanelProps {
  items: ActivityItem[];
  className?: string;
}

export function RecentActivityPanel({ items, className }: RecentActivityPanelProps) {
  useDisplayCurrency();
  const visible = useMemo(() => items.slice(0, 4), [items]);

  return (
    <Panel
      padding="none"
      className={cn('flex h-full min-w-0 flex-col', className)}
      bodyClassName="flex flex-1 flex-col"
      title="最近动态"
      subtitle="最新 4 条 · 不随区间变化"
      actions={
        <ActionLink
          to="/cash"
          variant="ghost"
          size="sm"
          trailingIcon={<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          全部
        </ActionLink>
      }
    >
      {visible.length === 0 ? (
        <div className="p-4">
          <EmptyState
            compact
            icon={<Activity className="h-4 w-4" aria-hidden="true" />}
            title="暂无最近动态"
            description="导入 Tradovate 流水、登记成本与出金，或记录手工收益后，这里会出现最新记录。"
            action={
              <ActionLink to="/import" variant="secondary" size="sm">
                导入 Tradovate
              </ActionLink>
            }
          />
        </div>
      ) : (
        <ul className="divide-y divide-line-subtle">
          {visible.map((item) => {
            const target = activityTarget(item);
            const display = activityDisplay(item);
            const dateLabel = activityDateLabel(item.date);
            const dateTitle = activityDateTitle(item.date);

            const body = (
              <>
                <span
                  className={cn(
                    'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border',
                    KIND_SHELL[item.kind],
                  )}
                >
                  <ActivityIcon kind={item.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className="min-w-0 text-[12.5px] leading-snug font-medium break-words whitespace-normal text-ink text-balance"
                      title={item.title}
                    >
                      {item.title}
                    </div>
                    <div
                      className={cn(
                        'shrink-0 font-mono text-[12.5px] leading-snug font-medium whitespace-nowrap tabular-nums',
                        display.toneClass,
                      )}
                    >
                      {display.display}
                    </div>
                  </div>
                  <div className="mt-0.5 flex items-start justify-between gap-2">
                    <p
                      className="line-clamp-2 min-w-0 text-[11px] leading-snug text-ink-3"
                      title={item.detail}
                    >
                      {item.detail || '—'}
                    </p>
                    <time
                      className="shrink-0 font-mono text-[11px] whitespace-nowrap tabular-nums text-ink-3"
                      dateTime={item.date}
                      title={dateTitle}
                    >
                      {dateLabel}
                    </time>
                  </div>
                </div>
                {target && (
                  <ChevronRight
                    className="h-3.5 w-3.5 shrink-0 text-ink-3 transition-colors group-hover:text-ink-2"
                    aria-hidden="true"
                  />
                )}
              </>
            );

            const itemClass =
              'group flex min-w-0 items-center gap-2.5 px-4 py-2.5 transition-terminal';

            return (
              <li key={item.id}>
                {target ? (
                  <Link
                    to={target}
                    className={cn(itemClass, 'hover:bg-white/[0.025] focus-visible:bg-white/[0.035]')}
                  >
                    {body}
                  </Link>
                ) : (
                  <div className={itemClass}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-auto flex items-center justify-between gap-2 border-t border-line px-4 py-2.5 text-[11px] text-ink-3">
        <span>共 {items.length} 条记录</span>
        <Link
          to="/cash"
          className="inline-flex items-center gap-1 font-medium text-ink-2 transition-terminal hover:text-accent"
        >
          资金流水
          <ChevronRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>
    </Panel>
  );
}
