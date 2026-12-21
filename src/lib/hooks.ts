import { useEffect, useId, useRef, useState, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** Stack of active modal/sheet overlay IDs so Escape only closes the topmost overlay. */
const overlayStack: string[] = [];
let scrollLockCount = 0;
let savedOverflow = '';

function pushOverlay(id: string): void {
  const idx = overlayStack.indexOf(id);
  if (idx !== -1) overlayStack.splice(idx, 1);
  overlayStack.push(id);
}

function removeOverlay(id: string): void {
  const idx = overlayStack.indexOf(id);
  if (idx !== -1) overlayStack.splice(idx, 1);
}

function isTopmostOverlay(id: string): boolean {
  return overlayStack.length > 0 && overlayStack[overlayStack.length - 1] === id;
}

/**
 * Manages focus trap, focus restoration, topmost Escape key, and body scroll lock
 * for accessible dialogs, sheets, and command palettes.
 */
export function useDialogOverlay(options: {
  open: boolean;
  onClose: () => void;
  containerRef: RefObject<HTMLElement | null>;
  initialFocusSelector?: string;
}): void {
  const { open, onClose, containerRef, initialFocusSelector } = options;
  const overlayId = useId();
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    pushOverlay(overlayId);
    if (scrollLockCount === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    scrollLockCount += 1;

    const focusInitial = () => {
      const root = containerRef.current;
      if (!root) return;
      if (initialFocusSelector) {
        const preferred = root.querySelector<HTMLElement>(initialFocusSelector);
        if (preferred) {
          preferred.focus();
          return;
        }
      }
      const autoFocusTarget = root.querySelector<HTMLElement>('[data-autofocus="true"], [autofocus]');
      if (autoFocusTarget) {
        autoFocusTarget.focus();
        return;
      }
      const candidates = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
        (el) => el.dataset.dialogClose !== 'true',
      );
      if (candidates.length > 0) {
        candidates[0].focus();
        return;
      }
      const anyFocusable = root.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (anyFocusable) {
        anyFocusable.focus();
        return;
      }
      root.focus();
    };

    const rafId = window.requestAnimationFrame(focusInitial);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isTopmostOverlay(overlayId)) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab') {
        const root = containerRef.current;
        if (!root) return;
        const focusables = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement,
        );
        if (focusables.length === 0) {
          event.preventDefault();
          root.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;

        if (event.shiftKey) {
          if (!active || !root.contains(active) || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!active || !root.contains(active) || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown, true);
      removeOverlay(overlayId);
      scrollLockCount = Math.max(0, scrollLockCount - 1);
      if (scrollLockCount === 0) {
        document.body.style.overflow = savedOverflow;
      }
      if (previouslyFocused && document.contains(previouslyFocused)) {
        try {
          previouslyFocused.focus();
        } catch {
          // Ignore focus errors if element became disabled/unmounted
        }
      }
    };
  }, [open, overlayId, containerRef, initialFocusSelector]);
}

/** SSR & JSDOM-safe responsive media query hook. */
export function useMediaQuery(query: string, fallback = false): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return fallback;
    }
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [query]);

  return matches;
}
