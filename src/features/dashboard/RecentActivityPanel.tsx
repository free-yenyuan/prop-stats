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
      return <FileUp className="h-4 w-4" aria-hidden="true" />;
    case 'payout':
      return <Banknote className="h-4 w-4" aria-hidden="true" />;
    case 'cost':
      return <ReceiptText className="h-4 w-4" aria-hidden="true" />;
    case 'manual_pnl':
      return <PenLine className="h-4 w-4" aria-hidden="true" />;
    case 'account':
    default:
      return <UserPlus className="h-4 w-4" aria-hidden="true" />;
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
}

export function RecentActivityPanel({ items }: RecentActivityPanelProps) {
  useDisplayCurrency();
  const visible = useMemo(() => items.slice(0, 4), [items]);

  return (
    <Panel
      title="最近动态"
      subtitle="最新 4 条记录 · 不随日期筛选变化"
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
      ) : (
        <div className="grid gap-2.5 lg:grid-cols-2">
          {visible.map((item) => {
            const target = activityTarget(item);
            const display = activityDisplay(item);
            const dateLabel = activityDateLabel(item.date);
            const dateTitle = activityDateTitle(item.date);

            const body = (
              <>
                <span
                  className={cn(
                    'mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                    KIND_SHELL[item.kind],
                  )}
                >
                  <ActivityIcon kind={item.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <div className="truncate text-[13px] font-medium text-ink">{item.title}</div>
                    <div
                      className={cn(
                        'shrink-0 font-mono text-[13px] font-medium whitespace-nowrap tabular-nums',
                        display.toneClass,
                      )}
                    >
                      {display.display}
                    </div>
                  </div>
                  <div className="mt-1 flex items-start justify-between gap-3">
                    <p className="line-clamp-2 min-w-0 text-[11px] leading-snug text-ink-3">
                      {item.detail || '—'}
                    </p>
                    <time
                      className="shrink-0 pt-px font-mono text-[11px] whitespace-nowrap tabular-nums text-ink-3"
                      dateTime={item.date}
                      title={dateTitle}
                    >
                      {dateLabel}
                    </time>
                  </div>
                </div>
                {target && (
                  <ChevronRight
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-ink-3 transition-colors group-hover:text-ink-2"
                    aria-hidden="true"
                  />
                )}
              </>
            );

            const itemClass =
              'group flex min-w-0 items-start gap-3 rounded-lg border border-line bg-surface-2/30 px-3.5 py-3 transition-terminal';

            return target ? (
              <Link
                key={item.id}
                to={target}
                className={cn(itemClass, 'hover:border-line-strong hover:bg-surface-2/60')}
              >
                {body}
              </Link>
            ) : (
              <div key={item.id} className={itemClass}>
                {body}
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
