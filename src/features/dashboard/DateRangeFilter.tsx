import { useCallback, useMemo, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { DateInput, SegmentedControl, type SegmentedOption } from '@/components/ui';
import { todayISO } from '@/lib/format';
import {
  DATE_PRESET_OPTIONS,
  formatRangeLabel,
  rangeForPreset,
  type DatePreset,
} from './dashboard-utils';

export interface DashboardDateRange {
  preset: DatePreset;
  from: string | null;
  to: string | null;
  today: string;
  customFrom: string;
  customTo: string;
  customError: string | null;
  activeLabel: string;
  setPreset: (preset: DatePreset) => void;
  setCustomFrom: (value: string) => void;
  setCustomTo: (value: string) => void;
}

const PRESET_OPTIONS: ReadonlyArray<SegmentedOption<DatePreset>> = DATE_PRESET_OPTIONS;

export function useDashboardDateRange(): DashboardDateRange {
  const [today] = useState(() => todayISO());
  const [preset, setPresetState] = useState<DatePreset>('all');
  const [customFrom, setCustomFromState] = useState('');
  const [customTo, setCustomToState] = useState('');
  const [appliedCustom, setAppliedCustom] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const [customError, setCustomError] = useState<string | null>(null);

  const presetRange = useMemo(
    () => rangeForPreset(preset === 'custom' ? 'all' : preset, today),
    [preset, today],
  );
  const from = preset === 'custom' ? appliedCustom.from : presetRange.from;
  const to = preset === 'custom' ? appliedCustom.to : presetRange.to;

  const setPreset = useCallback(
    (next: DatePreset) => {
      if (next === 'custom') {
        setCustomError(null);
        if (!customFrom && !customTo) {
          // Carry the currently active bounds into the custom inputs.
          const active = rangeForPreset(preset === 'custom' ? 'all' : preset, today);
          const nextFrom = active.from ?? '';
          const nextTo = active.to ?? '';
          setCustomFromState(nextFrom);
          setCustomToState(nextTo);
          setAppliedCustom({ from: nextFrom || null, to: nextTo || null });
        }
      } else {
        setCustomError(null);
      }
      setPresetState(next);
    },
    [customFrom, customTo, preset, today],
  );

  const applyCustom = useCallback((nextFrom: string, nextTo: string) => {
    if (nextFrom && nextTo && nextFrom > nextTo) {
      setCustomFromState(nextFrom);
      setCustomToState(nextTo);
      setCustomError('开始日期不能晚于结束日期，当前仍显示上一次有效区间。');
      return;
    }
    setCustomError(null);
    setCustomFromState(nextFrom);
    setCustomToState(nextTo);
    setAppliedCustom({ from: nextFrom || null, to: nextTo || null });
  }, []);

  const setCustomFrom = useCallback(
    (value: string) => applyCustom(value, customTo),
    [applyCustom, customTo],
  );
  const setCustomTo = useCallback(
    (value: string) => applyCustom(customFrom, value),
    [applyCustom, customFrom],
  );

  const activeLabel = useMemo(() => {
    if (preset === 'custom' && !from && !to) return '未限定日期';
    return formatRangeLabel(from, to);
  }, [preset, from, to]);

  return {
    preset,
    from,
    to,
    today,
    customFrom,
    customTo,
    customError,
    activeLabel,
    setPreset,
    setCustomFrom,
    setCustomTo,
  };
}

export interface DateRangeFilterProps {
  range: DashboardDateRange;
}

export function DateRangeFilter({ range }: DateRangeFilterProps) {
  return (
    <section aria-label="日期筛选" className="mb-3.5">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className="micro-label inline-flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          区间
        </span>
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl<DatePreset>
            ariaLabel="统计区间预设"
            value={range.preset}
            onChange={range.setPreset}
            options={PRESET_OPTIONS}
            size="sm"
          />
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          {range.preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-ink-3">从</span>
              <div className="w-[132px] shrink-0">
                <DateInput
                  id="dashboard-custom-from"
                  aria-label="自定义开始日期"
                  size="sm"
                  value={range.customFrom}
                  onChange={(event) => range.setCustomFrom(event.target.value)}
                />
              </div>
              <span className="text-[11px] text-ink-3">至</span>
              <div className="w-[132px] shrink-0">
                <DateInput
                  id="dashboard-custom-to"
                  aria-label="自定义结束日期"
                  size="sm"
                  value={range.customTo}
                  onChange={(event) => range.setCustomTo(event.target.value)}
                />
              </div>
            </div>
          )}
          <div className="flex items-baseline gap-1.5 text-[11px]" aria-live="polite">
            <span className="micro-label">当前</span>
            <span className="font-mono tabular-nums text-ink-2">{range.activeLabel}</span>
          </div>
        </div>
      </div>
      {range.customError && (
        <p role="alert" className="mt-1.5 text-[11px] leading-snug text-loss">
          {range.customError}
        </p>
      )}
    </section>
  );
}
