import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Loader2 } from 'lucide-react';
import { AccountStatusBadge, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import {
  ACCOUNT_STATUS_DESCRIPTIONS,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_ORDER,
  type AccountStatus,
} from '@/lib/types';
import { cn } from '@/lib/format';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import { errMessage } from './utils';

export interface StatusMenuProps {
  accountId: string;
  accountName?: string;
  status: AccountStatus;
  size?: 'sm' | 'md';
  className?: string;
  onChanged?: (next: AccountStatus, previous: AccountStatus) => void;
}

const MENU_WIDTH = 280;
const VIEWPORT_PAD = 8;
/** Used only for the first paint before the real popover height can be measured. */
const ESTIMATED_MENU_HEIGHT = 306;

/**
 * Prominent, quick manual status switcher. Shared by the accounts table and
 * the account detail header. No forced transitions — every status is always
 * selectable, and each change is recorded by the API (`set_account_status`).
 *
 * Keyboard (WAI-ARIA menu button): Enter/Space/ArrowDown/ArrowUp on the trigger
 * opens the menu and moves focus to the checked option; ArrowUp/Down/Home/End
 * move between options; Enter/Space select; Escape closes and returns focus to
 * the trigger; Tab closes the menu (focus never lands behind an open menu).
 */
export function StatusMenu({
  accountId,
  accountName,
  status,
  size = 'sm',
  className,
  onChanged,
}: StatusMenuProps) {
  const toast = useToast();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndexRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [menuNode, setMenuNode] = useState<HTMLDivElement | null>(null);
  const [optimistic, setOptimistic] = useState<AccountStatus | null>(null);
  const [pending, setPending] = useState(false);

  const display = optimistic ?? status;

  // Drop the optimistic value once the authoritative prop catches up.
  useEffect(() => {
    setOptimistic(null);
  }, [status]);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuH = menuNode?.offsetHeight ?? ESTIMATED_MENU_HEIGHT;
    const placeAbove = rect.bottom + menuH + 10 > vh && rect.top - menuH - 10 > 0;
    let top = placeAbove ? rect.top - menuH - 6 : rect.bottom + 6;
    top = Math.max(VIEWPORT_PAD, Math.min(vh - menuH - VIEWPORT_PAD, top));
    const left = Math.max(VIEWPORT_PAD, Math.min(vw - MENU_WIDTH - VIEWPORT_PAD, rect.left));
    return { top, left };
  }, [menuNode]);

  const updatePosition = useCallback(() => {
    const next = computeCoords();
    if (!next) return;
    setCoords((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
  }, [computeCoords]);

  const closeMenu = useCallback((restoreFocus = true) => {
    // Focus the trigger before the portal unmounts so focus never falls to <body>.
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  const openMenu = useCallback(() => {
    activeIndexRef.current = Math.max(0, ACCOUNT_STATUS_ORDER.indexOf(display));
    setOpen(true);
  }, [display]);

  const focusItem = useCallback((key: 'next' | 'prev' | 'first' | 'last') => {
    const items = itemRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx: number;
    if (key === 'next') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % items.length;
    else if (key === 'prev') nextIdx = currentIdx < 0 ? items.length - 1 : (currentIdx - 1 + items.length) % items.length;
    else if (key === 'first') nextIdx = 0;
    else nextIdx = items.length - 1;
    items[nextIdx]?.focus({ preventScroll: true });
  }, []);

  // Position + outside-click/scroll handling while the menu is open. Re-runs
  // once the real popover node mounts (menuNode) to correct the initial estimate.
  useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }
    updatePosition();

    const handlePointerDown = (event: PointerEvent | MouseEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (menuNode?.contains(target) || triggerRef.current?.contains(target)) return;
      closeMenu(false);
    };
    const handleScrollOrResize = () => updatePosition();
    document.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [open, menuNode, updatePosition, closeMenu]);

  // Move focus into the menu once the portal node actually exists.
  useLayoutEffect(() => {
    if (!open || !menuNode || !menuNode.isConnected) return;
    const target = itemRefs.current[activeIndexRef.current] ?? itemRefs.current[0] ?? menuNode;
    target.focus({ preventScroll: true });
  }, [open, menuNode]);

  const applyStatus = useCallback(
    async (next: AccountStatus, previous: AccountStatus) => {
      setPending(true);
      setOptimistic(next);
      try {
        await api.setAccountStatus({ accountId, status: next });
        invalidateQueries(LEDGER_INVALIDATION);
        const namePrefix = accountName ? `${accountName} · ` : '';
        toast.success(`状态已切换为 ${ACCOUNT_STATUS_LABELS[next]}`, {
          description: `${namePrefix}原状态 ${ACCOUNT_STATUS_LABELS[previous]}`,
          action: {
            label: '撤销',
            onClick: () => {
              void (async () => {
                setOptimistic(previous);
                try {
                  await api.setAccountStatus({ accountId, status: previous });
                  invalidateQueries(LEDGER_INVALIDATION);
                  toast.info(`已撤销，状态恢复为 ${ACCOUNT_STATUS_LABELS[previous]}`);
                } catch (err) {
                  setOptimistic(null);
                  invalidateQueries(LEDGER_INVALIDATION);
                  toast.error('撤销失败', { description: errMessage(err) });
                }
              })();
            },
          },
        });
        onChanged?.(next, previous);
      } catch (err) {
        setOptimistic(null);
        toast.error('状态切换失败', {
          description: errMessage(err),
        });
      } finally {
        setPending(false);
      }
    },
    [accountId, accountName, onChanged, toast],
  );

  const selectStatus = (next: AccountStatus) => {
    const previous = display;
    closeMenu(true);
    if (next === previous || pending) return;
    void applyStatus(next, previous);
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab' && open) {
      // Close and let focus continue from the trigger to the adjacent control.
      closeMenu(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openMenu();
        return;
      }
      focusItem(event.key === 'ArrowDown' ? 'next' : 'prev');
      return;
    }
    if (open && (event.key === 'Home' || event.key === 'End')) {
      event.preventDefault();
      focusItem(event.key === 'Home' ? 'first' : 'last');
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    switch (event.key) {
      case 'Escape':
        event.preventDefault();
        event.stopPropagation();
        closeMenu(true);
        break;
      case 'Tab':
        // Never let focus move behind an open menu: close and return to trigger.
        event.preventDefault();
        closeMenu(true);
        break;
      case 'ArrowDown':
        event.preventDefault();
        focusItem('next');
        break;
      case 'ArrowUp':
        event.preventDefault();
        focusItem('prev');
        break;
      case 'Home':
        event.preventDefault();
        focusItem('first');
        break;
      case 'End':
        event.preventDefault();
        focusItem('last');
        break;
      default:
        break;
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-disabled={pending || undefined}
        aria-busy={pending || undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`切换账号状态，当前为 ${ACCOUNT_STATUS_LABELS[display]}`}
        onClick={() => {
          if (pending) return;
          if (open) closeMenu(true);
          else openMenu();
        }}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded-md border border-line bg-surface-1/70 pl-1 pr-1 transition-terminal',
          'hover:border-line-strong hover:bg-surface-2 active:bg-surface-3 aria-disabled:cursor-wait aria-disabled:opacity-80',
          'aria-expanded:border-line-strong aria-expanded:bg-surface-2',
          size === 'md' ? 'h-8' : 'h-7',
          className,
        )}
      >
        <AccountStatusBadge status={display} size={size} />
        {pending ? (
          <Loader2 className="h-3 w-3 animate-spin text-ink-3" aria-hidden="true" />
        ) : (
          <ChevronDown
            className={cn('h-3.5 w-3.5 text-ink-3 transition-terminal', open && 'rotate-180')}
            aria-hidden="true"
          />
        )}
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={setMenuNode}
            role="menu"
            aria-label="切换账号状态"
            tabIndex={-1}
            onKeyDown={handleMenuKeyDown}
            style={{ position: 'fixed', top: coords.top, left: coords.left, width: MENU_WIDTH, zIndex: 70 }}
            className="animate-fade-in rounded-lg border border-line-strong bg-surface-3 p-1.5 shadow-2xl outline-none"
          >
            <div className="px-2 pt-1 pb-1.5 text-[11px] font-medium tracking-wide text-ink-3">
              切换状态 · 立即生效并记录历史
            </div>
            {ACCOUNT_STATUS_ORDER.map((option, idx) => {
              const active = option === display;
              return (
                <button
                  key={option}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  tabIndex={-1}
                  onClick={() => selectStatus(option)}
                  className={cn(
                    'flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-left transition-terminal outline-none',
                    active
                      ? 'bg-accent-soft'
                      : 'hover:bg-white/[0.06] focus:bg-white/[0.08]',
                    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                  )}
                >
                  <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center">
                    {active && <Check className="h-3.5 w-3.5 text-accent" aria-hidden="true" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block text-[13px] font-medium leading-5',
                        active ? 'text-accent' : 'text-ink',
                      )}
                    >
                      {ACCOUNT_STATUS_LABELS[option]}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-snug text-ink-3">
                      {ACCOUNT_STATUS_DESCRIPTIONS[option]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
