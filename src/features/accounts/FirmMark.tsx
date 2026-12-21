import { cn, firmAccent } from '@/lib/format';

export interface FirmMarkProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/** Compact deterministic firm monogram used in lists and the account header. */
export function FirmMark({ name, size = 'md', className }: FirmMarkProps) {
  const accent = firmAccent(name || 'firm');
  const letter = (name.trim()[0] ?? '?').toUpperCase();
  const sizeClass =
    size === 'sm'
      ? 'h-7 w-7 rounded-[5px] text-[11px]'
      : size === 'lg'
        ? 'h-11 w-11 rounded-lg text-base'
        : 'h-9 w-9 rounded-md text-sm';

  return (
    <span
      aria-hidden="true"
      style={{
        color: accent,
        backgroundColor: `${accent}1c`,
        borderColor: `${accent}4d`,
      }}
      className={cn(
        'inline-flex shrink-0 items-center justify-center border font-mono font-semibold select-none',
        sizeClass,
        className,
      )}
    >
      {letter}
    </span>
  );
}
