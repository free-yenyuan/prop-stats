/**
 * File: src/features/import/UnknownCashTypesPanel.tsx
 * Summary: Mapping editor for unknown Cash Change Type values (required before commit).
 * Last modified: 2026-12-21
 */
import { Badge, Panel, Select } from '@/components/ui';
import { formatMoney } from '@/lib/format';
import {
  CASH_EVENT_KIND_LABELS,
  type CashEventKind,
  type ImportUnknownCashType,
} from '@/lib/types';
import { CASH_KIND_MAPPING_ORDER } from './importTypes';

export interface UnknownCashTypesPanelProps {
  types: ImportUnknownCashType[];
  mappings: Record<string, CashEventKind>;
  onChange: (rawType: string, kind: CashEventKind | '') => void;
}

export function UnknownCashTypesPanel({ types, mappings, onChange }: UnknownCashTypesPanelProps) {
  if (types.length === 0) return null;
  const unmapped = types.filter((t) => !mappings[t.rawType]).length;

  return (
    <Panel
      padding="none"
      eyebrow="CASH CHANGE TYPE"
      title="未识别的资金类型"
      subtitle="Cash History 中出现了内置规则之外的 Cash Change Type，提交前必须逐项指定归类。"
      actions={
        unmapped > 0 ? (
          <Badge tone="warning" dot>
            {unmapped} 项待映射
          </Badge>
        ) : (
          <Badge tone="profit" dot>
            已全部映射
          </Badge>
        )
      }
      data-testid="unknown-cash-types-panel"
    >
      <div className="space-y-3 p-4 sm:p-5">
        <div className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface-1/60">
          {types.map((item) => {
            const mapped = mappings[item.rawType];
            return (
              <div
                key={item.rawType}
                className="grid gap-2.5 px-3 py-2.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(200px,260px)] sm:items-center sm:gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="max-w-full rounded border border-line bg-surface-2 px-1.5 py-0.5 font-mono text-xs break-all text-ink">
                      {item.rawType}
                    </code>
                    {mapped ? (
                      <Badge tone="profit" size="sm" dot>
                        已映射
                      </Badge>
                    ) : (
                      <Badge tone="warning" size="sm" dot>
                        必须映射
                      </Badge>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs text-ink-3 sm:justify-end">
                  <span>
                    <span className="font-mono text-ink-2 tabular-nums">{item.count}</span> 行
                  </span>
                  <span className="font-mono text-ink-2 tabular-nums">
                    {formatMoney(item.totalCents, { sign: 'always' })}
                  </span>
                </div>
                <Select
                  size="sm"
                  aria-label={`「${item.rawType}」的归类`}
                  value={mapped ?? ''}
                  placeholder="选择归类…"
                  onValueChange={(value) => onChange(item.rawType, value as CashEventKind | '')}
                  options={CASH_KIND_MAPPING_ORDER.map((kind) => ({
                    value: kind,
                    label: CASH_EVENT_KIND_LABELS[kind],
                  }))}
                />
              </div>
            );
          })}
        </div>
        <p className="text-[11px] leading-relaxed text-ink-3">
          选择「{CASH_EVENT_KIND_LABELS.ignore}」的行会计入跳过，不计入新增记录与盈亏；入金与资金划转只影响余额，不计入盈亏。
        </p>
      </div>
    </Panel>
  );
}
