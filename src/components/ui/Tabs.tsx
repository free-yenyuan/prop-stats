import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../../lib/format';

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: ReactNode;
  count?: number | ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<SegmentedOption<T>>;
  size?: 'sm' | 'md';
  fullWidth?: boolean;
  ariaLabel?: string;
  className?: string;
}

export function SegmentedControl<T extends string = string>({
  value,
  onChange,
  options,
  size = 'md',
  fullWidth = false,
  ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  const buttonsRef = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabledIndices = options
      .map((opt, idx) => (opt.disabled ? -1 : idx))
      .filter((idx) => idx >= 0);
    if (enabledIndices.length === 0) return;
    const pos = enabledIndices.indexOf(index);
    if (pos === -1) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = enabledIndices[(pos + 1) % enabledIndices.length];
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (event.key === 'Home') {
      nextIndex = enabledIndices[0];
    } else if (event.key === 'End') {
      nextIndex = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const target = options[nextIndex];
      onChange(target.value);
      buttonsRef.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-md border border-line bg-surface-1 p-0.5',
        fullWidth && 'flex w-full',
        className,
      )}
    >
      {options.map((opt, idx) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            ref={(el) => {
              buttonsRef.current[idx] = el;
            }}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={opt.disabled}
            tabIndex={active ? 0 : -1}
            onClick={() => !opt.disabled && onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, idx)}
            className={cn(
              'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[5px] font-medium whitespace-nowrap select-none transition-terminal',
              size === 'sm' ? 'h-7 px-2.5 text-xs' : 'h-8 px-3 text-[13px]',
              fullWidth && 'flex-1',
              active
                ? 'border border-line-strong bg-surface-3 text-ink'
                : 'border border-transparent text-ink-2 hover:text-ink',
              opt.disabled && 'cursor-not-allowed opacity-40',
            )}
          >
            {opt.icon && <span className="inline-flex shrink-0 items-center">{opt.icon}</span>}
            <span>{opt.label}</span>
            {opt.count !== undefined && (
              <span
                className={cn(
                  'rounded px-1 py-px font-mono text-[11px] tabular-nums',
                  active ? 'bg-white/10 text-ink' : 'bg-white/[0.04] text-ink-3',
                )}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface TabItem<T extends string = string> {
  value: T;
  label: ReactNode;
  count?: number | ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface TabsProps<T extends string = string> {
  value: T;
  onChange: (value: T) => void;
  items?: ReadonlyArray<TabItem<T>>;
  tabs?: ReadonlyArray<TabItem<T>>;
  options?: ReadonlyArray<TabItem<T>>;
  rightSlot?: ReactNode;
  actions?: ReactNode;
  size?: 'sm' | 'md';
  ariaLabel?: string;
  className?: string;
}

export function Tabs<T extends string = string>({
  value,
  onChange,
  items,
  tabs,
  options,
  rightSlot,
  actions,
  size = 'md',
  ariaLabel,
  className,
}: TabsProps<T>) {
  const list = items ?? tabs ?? options ?? [];
  const trailing = rightSlot ?? actions;
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const enabled = list
      .map((item, idx) => (item.disabled ? -1 : idx))
      .filter((idx) => idx >= 0);
    if (enabled.length === 0) return;
    const pos = enabled.indexOf(index);
    if (pos === -1) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') nextIndex = enabled[(pos + 1) % enabled.length];
    else if (event.key === 'ArrowLeft') nextIndex = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (event.key === 'Home') nextIndex = enabled[0];
    else if (event.key === 'End') nextIndex = enabled[enabled.length - 1];

    if (nextIndex !== null) {
      event.preventDefault();
      onChange(list[nextIndex].value);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-line',
        className,
      )}
    >
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-0 items-center gap-1 overflow-x-auto"
      >
        {list.map((item, idx) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                tabRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              onClick={() => !item.disabled && onChange(item.value)}
              onKeyDown={(e) => handleKeyDown(e, idx)}
              className={cn(
                'relative inline-flex cursor-pointer items-center gap-1.5 px-3 font-medium whitespace-nowrap select-none transition-terminal',
                size === 'sm' ? 'h-9 text-xs' : 'h-10 text-[13px]',
                active ? 'text-ink' : 'text-ink-3 hover:text-ink-2',
                item.disabled && 'cursor-not-allowed opacity-40',
              )}
            >
              {item.icon && <span className="inline-flex shrink-0 items-center">{item.icon}</span>}
              <span>{item.label}</span>
              {item.count !== undefined && (
                <span
                  className={cn(
                    'rounded-[4px] border px-1.5 py-px font-mono text-[11px] tabular-nums',
                    active
                      ? 'border-accent-line bg-accent-soft text-accent'
                      : 'border-line bg-surface-2 text-ink-3',
                  )}
                >
                  {item.count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className=" absolute right-1 bottom-0 left-1 h-[2px] rounded-t-full bg-accent"
                />
              )}
            </button>
          );
        })}
      </div>
      {trailing && <div className="flex shrink-0 items-center gap-2 py-1">{trailing}</div>}
    </div>
  );
}
