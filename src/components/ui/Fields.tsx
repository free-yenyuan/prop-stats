import {
  forwardRef,
  useEffect,
  useId,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn, parseMoneyToCents, parsePercentToBps } from '../../lib/format';

export type ControlSize = 'sm' | 'md' | 'lg';

export interface FieldProps {
  label?: ReactNode;
  htmlFor?: string;
  required?: boolean;
  hint?: ReactNode;
  description?: ReactNode;
  error?: ReactNode;
  extra?: ReactNode;
  rightLabel?: ReactNode;
  className?: string;
  children: ReactNode;
}

export function Field({
  label,
  htmlFor,
  required = false,
  hint,
  description,
  error,
  extra,
  rightLabel,
  className,
  children,
}: FieldProps) {
  const helper = hint ?? description;
  const rightSlot = extra ?? rightLabel;

  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {(label || rightSlot) && (
        <div className="flex items-center justify-between gap-2">
          {label ? (
            <label
              htmlFor={htmlFor}
              className="text-xs font-medium tracking-wide text-ink-2 select-none"
            >
              {label}
              {required && <span className="ml-1 text-accent">*</span>}
            </label>
          ) : (
            <span />
          )}
          {rightSlot && <div className="text-xs text-ink-3">{rightSlot}</div>}
        </div>
      )}
      {children}
      {error ? (
        <p role="alert" className="text-xs leading-snug text-loss">
          {error}
        </p>
      ) : (
        helper && <p className="text-xs leading-snug text-ink-3">{helper}</p>
      )}
    </div>
  );
}

const CONTROL_SIZE_CLASSES: Record<ControlSize, string> = {
  sm: 'h-8 text-xs',
  md: 'h-9 text-[13px]',
  lg: 'h-10 text-sm',
};

const BASE_CONTROL_SHELL =
  'w-full rounded-md border bg-surface-2 text-ink placeholder:text-ink-3/75 transition-terminal ' +
  'hover:border-line-strong focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/35';

interface FieldChromeProps {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  extra?: ReactNode;
  fieldClassName?: string;
}

function maybeWrapField(
  controlId: string,
  chrome: FieldChromeProps,
  node: ReactNode,
): ReactNode {
  if (!chrome.label && !chrome.hint && !chrome.error && !chrome.extra) {
    return node;
  }
  return (
    <Field
      label={chrome.label}
      htmlFor={controlId}
      hint={chrome.hint}
      error={chrome.error}
      required={chrome.required}
      extra={chrome.extra}
      className={chrome.fieldClassName}
    >
      {node}
    </Field>
  );
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'prefix'>,
    FieldChromeProps {
  size?: ControlSize;
  prefix?: ReactNode;
  suffix?: ReactNode;
  mono?: boolean;
  onValueChange?: (value: string) => void;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    id,
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    size = 'md',
    prefix,
    suffix,
    mono = false,
    disabled,
    className,
    onChange,
    onValueChange,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  const control = (
    <div
      className={cn(
        'flex items-center',
        BASE_CONTROL_SHELL,
        CONTROL_SIZE_CLASSES[size],
        error ? 'border-loss focus-within:border-loss focus-within:ring-loss/35' : 'border-line',
        disabled && 'cursor-not-allowed opacity-55',
        className,
      )}
    >
      {prefix && (
        <span className="inline-flex shrink-0 items-center pl-3 text-xs text-ink-3 select-none">
          {prefix}
        </span>
      )}
      <input
        ref={ref}
        id={controlId}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={handleChange}
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent px-3 text-ink outline-none placeholder:text-ink-3/70 focus-visible:outline-none disabled:cursor-not-allowed',
          Boolean(prefix) && 'pl-2',
          Boolean(suffix) && 'pr-2',
          mono && 'font-mono tabular-nums',
        )}
        {...rest}
      />
      {suffix && (
        <span className="inline-flex shrink-0 items-center pr-3 text-xs text-ink-3 select-none">
          {suffix}
        </span>
      )}
    </div>
  );

  return maybeWrapField(controlId, { label, hint, error, required, extra, fieldClassName }, control);
});

/* ------------------------------------------------------------------ */
/* MoneyInput (integer USD cents via parseMoneyToCents)                */
/* ------------------------------------------------------------------ */

function centsToEditString(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || !Number.isFinite(cents)) return '';
  return (cents / 100).toFixed(2);
}

export interface MoneyInputProps extends FieldChromeProps {
  id?: string;
  name?: string;
  /** Value in integer USD cents. */
  value?: number | null;
  /** Alias for `value` in integer USD cents. */
  valueCents?: number | null;
  /** Emits parsed integer cents, or `null` when empty/unparseable. */
  onChange?: (cents: number | null) => void;
  /** Alias for `onChange`. */
  onChangeCents?: (cents: number | null) => void;
  allowNegative?: boolean;
  allowZero?: boolean;
  currencySymbol?: string;
  placeholder?: string;
  size?: ControlSize;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
}

export const MoneyInput = forwardRef<HTMLInputElement, MoneyInputProps>(function MoneyInput(
  {
    id,
    name,
    value,
    valueCents,
    onChange,
    onChangeCents,
    allowNegative = false,
    allowZero = true,
    currencySymbol = '$',
    placeholder = '0.00',
    size = 'md',
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    disabled,
    autoFocus,
    className,
    onBlur,
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const resolvedCents = valueCents !== undefined ? valueCents : (value ?? null);
  const emit = (next: number | null) => {
    onChange?.(next);
    onChangeCents?.(next);
  };

  const [draft, setDraft] = useState<string>(() => centsToEditString(resolvedCents));
  const [focused, setFocused] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(centsToEditString(resolvedCents));
      setFormatError(null);
    }
  }, [resolvedCents, focused]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    if (!raw.trim()) {
      setFormatError(null);
      emit(null);
      return;
    }

    const parsed = parseMoneyToCents(raw);
    if (parsed === null) {
      setFormatError('请输入有效金额（最多两位小数）');
      emit(null);
      return;
    }
    if (!allowNegative && parsed < 0) {
      setFormatError('金额不能为负数');
      emit(null);
      return;
    }
    if (!allowZero && parsed === 0) {
      setFormatError('金额须大于 0');
      emit(null);
      return;
    }

    setFormatError(null);
    emit(parsed);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setFormatError(null);
      setDraft('');
    } else {
      const parsed = parseMoneyToCents(trimmed);
      if (
        parsed !== null &&
        (allowNegative || parsed >= 0) &&
        (allowZero || parsed !== 0)
      ) {
        setFormatError(null);
        setDraft(centsToEditString(parsed));
      }
    }
    onBlur?.(e);
  };

  const displayedError = error ?? formatError ?? undefined;

  const control = (
    <div
      className={cn(
        'flex items-center',
        BASE_CONTROL_SHELL,
        CONTROL_SIZE_CLASSES[size],
        displayedError
          ? 'border-loss focus-within:border-loss focus-within:ring-loss/35'
          : 'border-line',
        disabled && 'cursor-not-allowed opacity-55',
        className,
      )}
    >
      <span className="inline-flex shrink-0 items-center pl-3 font-mono text-xs text-ink-3 select-none">
        {currencySymbol}
      </span>
      <input
        ref={ref}
        id={controlId}
        name={name}
        type="text"
        inputMode={allowNegative ? 'text' : 'decimal'}
        value={draft}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        autoFocus={autoFocus}
        aria-invalid={Boolean(displayedError) || undefined}
        onFocus={() => setFocused(true)}
        onBlur={handleBlur}
        onChange={handleInputChange}
        className="h-full min-w-0 flex-1 bg-transparent px-2 font-mono text-ink tabular-nums outline-none placeholder:text-ink-3/65 focus-visible:outline-none disabled:cursor-not-allowed"
      />
      <span className="inline-flex shrink-0 items-center pr-3 font-mono text-[11px] text-ink-3 select-none">
        USD
      </span>
    </div>
  );

  return maybeWrapField(
    controlId,
    { label, hint, error: displayedError, required, extra, fieldClassName },
    control,
  );
});

/* ------------------------------------------------------------------ */
/* PercentInput (displays %, emits integer bps 0..10000)               */
/* ------------------------------------------------------------------ */

function bpsToEditString(bps: number | null | undefined): string {
  if (bps === null || bps === undefined || !Number.isFinite(bps)) return '';
  return String(Number((bps / 100).toFixed(2)));
}

export interface PercentInputProps extends FieldChromeProps {
  id?: string;
  name?: string;
  /** Value in basis points (e.g. 9000 = 90%). */
  value?: number | null;
  /** Alias for `value` in basis points. */
  valueBps?: number | null;
  /** Emits parsed integer basis points (0..10000) or `null`. */
  onChange?: (bps: number | null) => void;
  /** Alias for `onChange`. */
  onChangeBps?: (bps: number | null) => void;
  /** Optional quick-pick presets in basis points (e.g. `[8000, 9000, 10000]`). */
  presets?: ReadonlyArray<number>;
  placeholder?: string;
  size?: ControlSize;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
}

export const PercentInput = forwardRef<HTMLInputElement, PercentInputProps>(function PercentInput(
  {
    id,
    name,
    value,
    valueBps,
    onChange,
    onChangeBps,
    presets,
    placeholder = '90',
    size = 'md',
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    disabled,
    autoFocus,
    className,
    onBlur,
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;
  const resolvedBps = valueBps !== undefined ? valueBps : (value ?? null);
  const emit = (next: number | null) => {
    onChange?.(next);
    onChangeBps?.(next);
  };

  const [draft, setDraft] = useState<string>(() => bpsToEditString(resolvedBps));
  const [focused, setFocused] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);

  useEffect(() => {
    if (!focused) {
      setDraft(bpsToEditString(resolvedBps));
      setFormatError(null);
    }
  }, [resolvedBps, focused]);

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setDraft(raw);

    if (!raw.trim()) {
      setFormatError(null);
      emit(null);
      return;
    }

    const parsed = parsePercentToBps(raw);
    if (parsed === null) {
      setFormatError('请输入 0 ~ 100 之间的比例（最多两位小数）');
      emit(null);
      return;
    }

    setFormatError(null);
    emit(parsed);
  };

  const handleBlur = (e: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setFormatError(null);
      setDraft('');
    } else {
      const parsed = parsePercentToBps(trimmed);
      if (parsed !== null) {
        setFormatError(null);
        setDraft(bpsToEditString(parsed));
      }
    }
    onBlur?.(e);
  };

  const displayedError = error ?? formatError ?? undefined;

  const control = (
    <div className="space-y-1.5">
      <div
        className={cn(
          'flex items-center',
          BASE_CONTROL_SHELL,
          CONTROL_SIZE_CLASSES[size],
          displayedError
            ? 'border-loss focus-within:border-loss focus-within:ring-loss/35'
            : 'border-line',
          disabled && 'cursor-not-allowed opacity-55',
          className,
        )}
      >
        <input
          ref={ref}
          id={controlId}
          name={name}
          type="text"
          inputMode="decimal"
          value={draft}
          placeholder={placeholder}
          required={required}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-invalid={Boolean(displayedError) || undefined}
          onFocus={() => setFocused(true)}
          onBlur={handleBlur}
          onChange={handleInputChange}
          className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-ink tabular-nums outline-none placeholder:text-ink-3/65 focus-visible:outline-none disabled:cursor-not-allowed"
        />
        <span className="inline-flex shrink-0 items-center pr-3 font-mono text-xs text-ink-3 select-none">
          %
        </span>
      </div>
      {presets && presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          {presets.map((presetBps) => {
            const active = resolvedBps === presetBps;
            const text = bpsToEditString(presetBps);
            return (
              <button
                key={presetBps}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setDraft(text);
                  setFormatError(null);
                  emit(presetBps);
                }}
                className={cn(
                  'cursor-pointer rounded border px-2 py-0.5 font-mono text-[11px] tabular-nums transition-terminal',
                  active
                    ? 'border-accent-line bg-accent-soft text-accent'
                    : 'border-line bg-surface-1 text-ink-3 hover:border-line-strong hover:text-ink-2',
                )}
              >
                {text}%
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  return maybeWrapField(
    controlId,
    { label, hint, error: displayedError, required, extra, fieldClassName },
    control,
  );
});

/* ------------------------------------------------------------------ */
/* DateInput (YYYY-MM-DD)                                              */
/* ------------------------------------------------------------------ */

export interface DateInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size'>,
    FieldChromeProps {
  size?: ControlSize;
  onValueChange?: (isoDate: string) => void;
}

export const DateInput = forwardRef<HTMLInputElement, DateInputProps>(function DateInput(
  {
    id,
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    size = 'md',
    disabled,
    className,
    onChange,
    onValueChange,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  const control = (
    <div
      className={cn(
        'flex items-center',
        BASE_CONTROL_SHELL,
        CONTROL_SIZE_CLASSES[size],
        error ? 'border-loss focus-within:border-loss focus-within:ring-loss/35' : 'border-line',
        disabled && 'cursor-not-allowed opacity-55',
        className,
      )}
    >
      <input
        ref={ref}
        id={controlId}
        type="date"
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={handleChange}
        className="h-full min-w-0 flex-1 bg-transparent px-3 font-mono text-ink tabular-nums outline-none focus-visible:outline-none disabled:cursor-not-allowed"
        {...rest}
      />
    </div>
  );

  return maybeWrapField(controlId, { label, hint, error, required, extra, fieldClassName }, control);
});

/* ------------------------------------------------------------------ */
/* Select                                                              */
/* ------------------------------------------------------------------ */

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'size'>,
    FieldChromeProps {
  size?: ControlSize;
  options?: ReadonlyArray<SelectOption>;
  placeholder?: string;
  onValueChange?: (value: string) => void;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    id,
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    size = 'md',
    options,
    placeholder,
    disabled,
    className,
    children,
    onChange,
    onValueChange,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;

  const handleChange = (e: ChangeEvent<HTMLSelectElement>) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  const control = (
    <div
      className={cn(
        'relative flex items-center',
        BASE_CONTROL_SHELL,
        CONTROL_SIZE_CLASSES[size],
        error ? 'border-loss focus-within:border-loss focus-within:ring-loss/35' : 'border-line',
        disabled && 'cursor-not-allowed opacity-55',
        className,
      )}
    >
      <select
        ref={ref}
        id={controlId}
        required={required}
        disabled={disabled}
        aria-invalid={Boolean(error) || undefined}
        onChange={handleChange}
        className="h-full w-full cursor-pointer appearance-none bg-transparent pr-8 pl-3 text-ink outline-none focus-visible:outline-none disabled:cursor-not-allowed [&>option]:bg-[#141B23] [&>option]:text-[#EEF2F6]"
        {...rest}
      >
        {placeholder !== undefined && (
          <option value="" disabled={required}>
            {placeholder}
          </option>
        )}
        {options
          ? options.map((opt) => (
              <option key={opt.value} value={opt.value} disabled={opt.disabled}>
                {opt.label}
              </option>
            ))
          : children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-ink-3"
        aria-hidden="true"
      />
    </div>
  );

  return maybeWrapField(controlId, { label, hint, error, required, extra, fieldClassName }, control);
});

/* ------------------------------------------------------------------ */
/* Textarea                                                            */
/* ------------------------------------------------------------------ */

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    FieldChromeProps {
  mono?: boolean;
  onValueChange?: (value: string) => void;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    id,
    label,
    hint,
    error,
    required,
    extra,
    fieldClassName,
    rows = 3,
    mono = false,
    disabled,
    className,
    onChange,
    onValueChange,
    ...rest
  },
  ref,
) {
  const autoId = useId();
  const controlId = id ?? autoId;

  const handleChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
    onChange?.(e);
    onValueChange?.(e.target.value);
  };

  const control = (
    <textarea
      ref={ref}
      id={controlId}
      rows={rows}
      required={required}
      disabled={disabled}
      aria-invalid={Boolean(error) || undefined}
      onChange={handleChange}
      className={cn(
        'w-full resize-y rounded-md border bg-surface-2 px-3 py-2 text-[13px] leading-relaxed text-ink placeholder:text-ink-3/70 transition-terminal outline-none',
        'hover:border-line-strong focus:border-accent focus:ring-1 focus:ring-accent/35 focus-visible:outline-none',
        error ? 'border-loss focus:border-loss focus:ring-loss/35' : 'border-line',
        mono && 'font-mono tabular-nums',
        disabled && 'cursor-not-allowed opacity-55',
        className,
      )}
      {...rest}
    />
  );

  return maybeWrapField(controlId, { label, hint, error, required, extra, fieldClassName }, control);
});
