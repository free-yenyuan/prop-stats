import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/format';

export interface MoreActionItem {
  id: string;
  label: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  onSelect: () => void;
}

export interface MoreActionsMenuProps {
  items: ReadonlyArray<MoreActionItem>;
  /** Visible trigger text (also the accessible name); defaults to 更多. */
  label?: string;
  menuLabel?: string;
  className?: string;
}

const MENU_WIDTH = 212;
const VIEWPORT_PAD = 8;
const ESTIMATED_ITEM_HEIGHT = 38;

/**
 * Overflow "更多" menu for the account-detail header, following the same
 * keyboard + portal pattern as StatusMenu (role=menu / menuitem, Arrow keys,
 * Home/End, Enter/Space, Escape restores focus, Tab never leaves it orphaned).
 */
export function MoreActionsMenu({
  items,
  label = '更多',
  menuLabel = '更多账号操作',
  className,
}: MoreActionsMenuProps) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndexRef = useRef(0);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const [menuNode, setMenuNode] = useState<HTMLDivElement | null>(null);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuH = menuNode?.offsetHeight ?? items.length * ESTIMATED_ITEM_HEIGHT + 12;
    const placeAbove = rect.bottom + menuH + 10 > vh && rect.top - menuH - 10 > 0;
    let top = placeAbove ? rect.top - menuH - 6 : rect.bottom + 6;
    top = Math.max(VIEWPORT_PAD, Math.min(vh - menuH - VIEWPORT_PAD, top));
    const left = Math.max(
      VIEWPORT_PAD,
      Math.min(vw - MENU_WIDTH - VIEWPORT_PAD, rect.right - MENU_WIDTH),
    );
    return { top, left };
  }, [items.length, menuNode]);

  const updatePosition = useCallback(() => {
    const next = computeCoords();
    if (!next) return;
    setCoords((prev) => (prev && prev.top === next.top && prev.left === next.left ? prev : next));
  }, [computeCoords]);

  const closeMenu = useCallback((restoreFocus = true) => {
    if (restoreFocus) triggerRef.current?.focus({ preventScroll: true });
    setOpen(false);
  }, []);

  const openMenu = useCallback((focusLast = false) => {
    activeIndexRef.current = focusLast ? Math.max(0, items.length - 1) : 0;
    setOpen(true);
  }, [items.length]);

  const focusItem = useCallback((key: 'next' | 'prev' | 'first' | 'last') => {
    const nodes = itemRefs.current.filter((el): el is HTMLButtonElement => el !== null);
    if (nodes.length === 0) return;
    const currentIdx = nodes.indexOf(document.activeElement as HTMLButtonElement);
    let nextIdx: number;
    if (key === 'next') nextIdx = currentIdx < 0 ? 0 : (currentIdx + 1) % nodes.length;
    else if (key === 'prev') nextIdx = currentIdx < 0 ? nodes.length - 1 : (currentIdx - 1 + nodes.length) % nodes.length;
    else if (key === 'first') nextIdx = 0;
    else nextIdx = nodes.length - 1;
    nodes[nextIdx]?.focus({ preventScroll: true });
  }, []);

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

  useLayoutEffect(() => {
    if (!open || !menuNode || !menuNode.isConnected) return;
    const target = itemRefs.current[activeIndexRef.current] ?? itemRefs.current[0] ?? menuNode;
    target.focus({ preventScroll: true });
  }, [open, menuNode]);

  const activate = (item: MoreActionItem) => {
    closeMenu(true);
    item.onSelect();
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === 'Tab' && open) {
      closeMenu(false);
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) {
        openMenu(event.key === 'ArrowUp');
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
      <Button
        ref={triggerRef}
        variant="secondary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        onClick={() => {
          if (open) closeMenu(true);
          else openMenu();
        }}
        onKeyDown={handleTriggerKeyDown}
        icon={<MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />}
        rightIcon={
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-terminal', open && 'rotate-180')}
            aria-hidden="true"
          />
        }
        className={className}
      >
        {label}
      </Button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={setMenuNode}
            role="menu"
            aria-label={menuLabel}
            tabIndex={-1}
            onKeyDown={handleMenuKeyDown}
            style={{ position: 'fixed', top: coords.top, left: coords.left, width: MENU_WIDTH, zIndex: 70 }}
            className="animate-fade-in rounded-lg border border-line-strong bg-surface-3 p-1.5 shadow-2xl outline-none"
          >
            {items.map((item, idx) => (
              <button
                key={item.id}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => activate(item)}
                className={cn(
                  'flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition-terminal outline-none',
                  item.tone === 'danger'
                    ? 'text-loss hover:bg-loss-soft focus:bg-loss-soft'
                    : 'text-ink hover:bg-white/[0.06] focus:bg-white/[0.08]',
                  'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
                )}
              >
                {item.icon && (
                  <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center" aria-hidden="true">
                    {item.icon}
                  </span>
                )}
                <span className="min-w-0 flex-1">{item.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
