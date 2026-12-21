# PropStats Design System & UI Primitives

Single dark trading-terminal theme. Import shared primitives from `@/components/ui` (or relative paths `../components/ui`).

## 1. Design Tokens & Tailwind v4 Classes (`src/index.css`)

| Category | CSS Variable | Hex / Value | Tailwind Classes |
| --- | --- | --- | --- |
| Canvas | `--canvas` | `#090B0E` | `bg-canvas` |
| Sidebar | `--sidebar` | `#0C0F13` | `bg-sidebar` |
| Surface 1 (Panel) | `--surface-1` | `#0F141A` | `bg-surface-1` |
| Surface 2 (Raised / Control) | `--surface-2` | `#141B23` | `bg-surface-2` |
| Surface 3 (Active / Popover) | `--surface-3` | `#1A232E` | `bg-surface-3` |
| Surface 4 (Pressed) | `--surface-4` | `#222D3B` | `bg-surface-4` |
| Hairline borders | `--line-subtle` / `--line` / `--line-strong` | `4.5%` / `7.5%` / `14%` white | `border-line-subtle`, `border-line`, `border-line-strong`, `border-line-accent` |
| Ink scale | `--ink` / `--ink-2` / `--ink-3` / `--ink-4` | `#EEF2F6` / `#A6B0BD` / `#6F7B8A` / `#4D5765` | `text-ink` (`text-ink-1`), `text-ink-2`, `text-ink-3` (`text-ink-muted`), `text-ink-4` |
| Brand Accent | `--accent` | `#E6B45C` | `text-accent`, `bg-accent`, `bg-accent-soft`, `border-accent-line` |
| Profit | `--profit` | `#43D19A` | `text-profit`, `bg-profit`, `bg-profit-soft`, `border-profit-line` |
| Loss | `--loss` | `#FF6B6B` | `text-loss`, `bg-loss`, `bg-loss-soft`, `border-loss-line` |
| Warning | `--warning` | `#F2B65A` | `text-warning`, `bg-warning`, `bg-warning-soft`, `border-warning-line` |
| Info | `--info` | `#7FB4FF` | `text-info`, `bg-info`, `bg-info-soft`, `border-info-line` |

Typography & motion utilities:
- `font-sans` (Geist Variable + Noto Sans SC Variable), `font-mono` / `.num` / `.tabular-nums` (Geist Mono Variable with `tabular-nums`).
- `.micro-label`: `11px`, uppercase, `0.08em` letter-spacing, `text-ink-3`.
- `.transition-terminal`, `.animate-fade-in`, `.animate-sheet-in`, `.animate-drawer-left-in`, `.animate-modal-in`, `.animate-toast-in`, `.skeleton-shimmer`, `.terminal-backdrop`.
- Global `:focus-visible` 2px amber outline; all motion collapses under `prefers-reduced-motion: reduce`; thin custom dark scrollbars; native date picker tinted for dark surfaces.
- Fonts are bundled locally in `src/main.tsx` via `@fontsource-variable/*` (no network fonts). `public/favicon.ico` is the brand mark.

## 2. Exported UI Primitives (`src/components/ui/index.ts`)

- **`Button`**: `{ variant?: 'primary' | 'tonal' | 'secondary' | 'ghost' | 'danger' | 'outline'; size?: 'xs' | 'sm' | 'md' | 'lg'; loading?: boolean; icon?: ReactNode; rightIcon?: ReactNode; fullWidth?: boolean }` (defaults `type="button"`, `variant="primary"`). `tonal` is the quieter amber-tinted brand button (used for the top-bar 记一笔 so each page keeps one solid-amber primary CTA); add `variant="tonal"` to the `ButtonVariant` union.
- **`IconButton`**: `{ label?: string; variant?: ButtonVariant; size?: ButtonSize; loading?: boolean; active?: boolean; icon?: ReactNode }`.
- **`Panel`**: `{ title?: ReactNode; subtitle?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; footer?: ReactNode; padding?: 'none' | 'sm' | 'md' | 'lg'; noPadding?: boolean; tone?: 'default' | 'raised' | 'subtle' | 'accent' | 'danger' }`.
- **`PageHeader`**: `{ title: ReactNode; subtitle?: ReactNode; eyebrow?: ReactNode; badge?: ReactNode; backTo?: string; backLabel?: string; actions?: ReactNode; meta?: ReactNode }`.
- **`Badge`**: `{ tone?: 'neutral' | 'accent' | 'profit' | 'success' | 'loss' | 'danger' | 'warning' | 'info'; size?: 'sm' | 'md'; dot?: boolean; mono?: boolean; icon?: ReactNode }`.
- **`AccountStatusBadge`** (alias **`StatusBadge`**): `{ status: AccountStatus; size?: 'sm' | 'md'; showDot?: boolean }` (`eval` info blue, `funded` amber, `live` emerald, `blown` coral, `closed` slate).
- **`Sheet`**: `{ open: boolean; onClose?: () => void; onOpenChange?: (open: boolean) => void; title?: ReactNode; description?: ReactNode; header?: ReactNode; footer?: ReactNode; width?: 'sm' | 'md' | 'lg' | 'xl' }` (right drawer with focus trap, Escape, restore focus).
- **`Modal`**: `{ open: boolean; onClose?: () => void; title?: ReactNode; description?: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }`.
- **`ConfirmDialog`** + **`useConfirm()`**: `{ open: boolean; onClose?: () => void; onConfirm: () => void | Promise<void>; title: ReactNode; description?: ReactNode; consequences?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: 'danger' | 'warning' | 'default'; danger?: boolean; loading?: boolean }`.
- **`Field`**: `{ label?: ReactNode; htmlFor?: string; required?: boolean; hint?: ReactNode; error?: ReactNode; extra?: ReactNode; children: ReactNode }`. All inputs below also accept `label`, `hint`, `error`, `required`, `extra` directly.
- **`Input`**: `{ size?: 'sm' | 'md' | 'lg'; prefix?: ReactNode; suffix?: ReactNode; mono?: boolean; onValueChange?: (v: string) => void }`.
- **`MoneyInput`**: `{ value?: number | null; onChange?: (cents: number | null) => void; allowNegative?: boolean; allowZero?: boolean; placeholder?: string }` (parses via `parseMoneyToCents`; `valueCents` / `onChangeCents` aliases supported).
- **`PercentInput`**: `{ value?: number | null; onChange?: (bps: number | null) => void; presets?: number[]; placeholder?: string }` (displays `%`, emits `0..10000` bps via `parsePercentToBps`; `valueBps` / `onChangeBps` aliases supported).
- **`DateInput`**: `{ value?: string; onChange?: ChangeEventHandler; onValueChange?: (iso: string) => void }` (`YYYY-MM-DD`).
- **`Select`**: `{ options?: { value: string; label: string; disabled?: boolean }[]; placeholder?: string; onValueChange?: (v: string) => void }` (also accepts `<option>` children).
- **`Textarea`**: `{ rows?: number; mono?: boolean; onValueChange?: (v: string) => void }`.
- **`SegmentedControl<T>`**: `{ value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; count?: ReactNode; icon?: ReactNode }[]; size?: 'sm' | 'md'; fullWidth?: boolean }`.
- **`Tabs<T>`**: `{ value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: ReactNode; icon?: ReactNode }[]; rightSlot?: ReactNode }` (`tabs` / `options` aliases supported).
- **`EmptyState`**: `{ icon?: ReactNode; title: ReactNode; description?: ReactNode; action?: ReactNode; compact?: boolean }`.
- **`Skeleton`**: `{ lines?: number; width?: number | string; height?: number | string; className?: string }`.
- **`InlineError`**: `{ title?: ReactNode; message?: ReactNode; onRetry?: () => void; compact?: boolean }`.
- **`Spinner`**: `{ size?: 'xs' | 'sm' | 'md' | 'lg' | number; label?: string }`.
- **`Tooltip`** & **`InfoHint`**: `{ content: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }`.
- **`Logo`**: `{ size?: 'sm' | 'md' | 'lg' | number; showWordmark?: boolean; subtitle?: string; collapsed?: boolean }`.
- **`ToastProvider`** & **`useToast()`**: `const { toast, success, error, warning, info } = useToast();` supports `{ title, description?, tone?, action?: { label, onClick }, duration? }`. Toasts stack top-center below the 56px top bar (`top: 68px`, `z-[100]`, max 420px, pointer-events-none wrapper + interactive card, slide-down 180ms) so they never cover Sheet/Modal footer actions or close buttons at 1440/1024/768. Error/loss toasts use `role="alert"`, others `role="status"`; close button is labelled `关闭通知`.

## 3. Shell & Layout Components (`src/components/layout`)

- **`AppShell`**: 232px sidebar at ≥1120px, 64px icon rail at 820–1119px, drawer below 820px. Top bar holds route context, local date, `Ctrl K` palette trigger, 新建账号 link and 记一笔 menu (`记成本` → `/cash?new=cost`, `记出金` → `/cash?new=payout`, plus 新建账号/导入/新建机构). Mobile targets are ≥44px; desktop controls are ≥36px.
- **`CommandPalette`**: opened with `Ctrl/Cmd+K`; commands navigate to HashRouter routes (`#/`, `#/accounts`, `#/accounts/:id`, `#/cash`, `#/import`, `#/settings`) and quick actions (`/cash?new=cost`, `/cash?new=payout`, `/accounts?new=1`, `/settings?new=firm`, `/import`). The top-bar 记一笔 trigger is `variant="tonal"` (subtle amber border/tint + accent text), leaving solid-amber `primary` to each page's main CTA. Top-bar breadcrumbs show `parent > title` below `lg` and add the route subtitle from `lg` (1024px) up, so 768 never truncates the title or shows a chopped `ID · …`.
- **`CurrencySwitch`**: top-bar display-currency toggle (`USD` ⇄ `CNY`) backed by `src/lib/currency.ts` (`useDisplayCurrency` / `setDisplayCurrency`, persisted in `localStorage`). At `lg+` it renders a two-option segmented pill (`role="group"` 「显示货币」, `aria-pressed` per option, `$ USD` / `¥ CNY`); below `lg` it collapses to a single toggle showing the active `¥ CNY` / `$ USD` with `aria-label="切换显示货币，当前 USD"` (44px touch target under 820px). Titles and the shared description state 「仅折算显示，账本与录入仍以 USD 记账」, and when CNY is active show `1 USD = <rate> CNY` and that the rate is editable in 设置. `App.tsx` subscribes to `useDisplayCurrency()` and sets `data-display-currency` on its wrapper (and `<html>`) so every page, sheet and portal re-renders in place without losing page state or route filters.
- **`ErrorBoundary`**: wraps page routes; resets when the route path changes.

## 4. Data Hooks (`src/lib/query.tsx`, `src/lib/hooks.ts`)

- `useApiQuery(key, fetcher)` → `{ data, loading, error, reload, setData }` (shared in-memory cache; returns cached data immediately).
- `useApiMutation(fn)` → `{ mutate(args, { invalidate, onSuccess, onError }), loading }`.
- `invalidateQueries(prefixes)` / `useInvalidate()`; standard `QUERY_KEYS` and `LEDGER_INVALIDATION` cover `bootstrap`, `dashboard`, `accounts`, `account`, `cash`, `imports`, `manual-pnl`.
- `useDialogOverlay`, `useMediaQuery` in `src/lib/hooks.ts` power focus-trapped overlays.
