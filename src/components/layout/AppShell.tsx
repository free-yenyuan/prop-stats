import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronRight,
  FileSpreadsheet,
  LayoutDashboard,
  Menu,
  Plus,
  PlusCircle,
  Search,
  Settings2,
  Upload,
  WalletCards,
  X,
} from 'lucide-react';
import { cn, formatDateDot } from '../../lib/format';
import { useDialogOverlay, useMediaQuery } from '../../lib/hooks';
import { Button, IconButton } from '../ui/Button';
import { Logo } from '../ui/Logo';
import { Tooltip } from '../ui/Tooltip';
import { CommandPalette } from './CommandPalette';
import { CurrencySwitch } from './CurrencySwitch';
import { ErrorBoundary } from './ErrorBoundary';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  matchPrefix?: string;
}

const PRIMARY_NAV: ReadonlyArray<NavItem> = [
  {
    to: '/',
    label: '总览',
    icon: <LayoutDashboard className="h-[17px] w-[17px]" aria-hidden="true" />,
  },
  {
    to: '/accounts',
    label: '账号',
    matchPrefix: '/accounts',
    icon: <WalletCards className="h-[17px] w-[17px]" aria-hidden="true" />,
  },
  {
    to: '/cash',
    label: '资金流水',
    matchPrefix: '/cash',
    icon: <ArrowLeftRight className="h-[17px] w-[17px]" aria-hidden="true" />,
  },
  {
    to: '/import',
    label: '导入记录',
    matchPrefix: '/import',
    icon: <FileSpreadsheet className="h-[17px] w-[17px]" aria-hidden="true" />,
  },
];

function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.to === '/') return pathname === '/';
  if (item.matchPrefix) {
    return pathname === item.matchPrefix || pathname.startsWith(`${item.matchPrefix}/`);
  }
  return pathname === item.to;
}

const WEEKDAYS_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

function getLocalDateLabel(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const weekday = WEEKDAYS_CN[now.getDay()];
  return `${formatDateDot(`${y}-${m}-${d}`)} ${weekday}`;
}

interface RouteContextMeta {
  section: string;
  subtitle: string;
  parentTo?: string;
  parentLabel?: string;
}

function resolveRouteContext(pathname: string): RouteContextMeta {
  if (pathname === '/') {
    return {
      section: '总览',
      subtitle: '真实落袋收益、现金 ROI 与分成前后盈亏',
    };
  }
  if (pathname === '/accounts') {
    return {
      section: '账号',
      subtitle: 'Prop 账户生命周期、分成比例与累计表现',
    };
  }
  if (pathname.startsWith('/accounts/')) {
    const rawId = decodeURIComponent(pathname.slice('/accounts/'.length));
    return {
      section: '账号详情',
      subtitle: rawId ? `ID · ${rawId}` : '单账户盈亏、分成历史与交易明细',
      parentTo: '/accounts',
      parentLabel: '账号',
    };
  }
  if (pathname === '/cash') {
    return {
      section: '资金流水',
      subtitle: '全部成本支出与出金到账现金账本',
    };
  }
  if (pathname === '/import') {
    return {
      section: '导入记录',
      subtitle: 'Tradovate Cash History 与 Performance 报表解析',
    };
  }
  if (pathname === '/settings') {
    return {
      section: '设置',
      subtitle: 'Prop Firm 机构、账号类型与默认分成规则',
    };
  }
  return {
    section: 'PropStats',
    subtitle: '账户收益管理',
  };
}

function QuickAddMenu({ touch = false }: { touch?: boolean }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const menuId = useId();
  const location = useLocation();

  const focusItem = (index: number) => {
    const links = itemRefs.current.filter((el): el is HTMLAnchorElement => el !== null);
    if (links.length === 0) return;
    links[(index + links.length) % links.length]?.focus();
  };

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    // Move focus into the menu so arrow keys work immediately after opening.
    const raf = window.requestAnimationFrame(() => focusItem(0));
    const handlePointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [open]);

  const closeMenu = (restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  };

  const handleTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) setOpen(true);
      else focusItem(event.key === 'ArrowUp' ? -1 : 0);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      closeMenu(true);
    }
  };

  const handleMenuKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const links = itemRefs.current.filter((el): el is HTMLAnchorElement => el !== null);
    if (links.length === 0) return;
    const currentIdx = links.indexOf(document.activeElement as HTMLAnchorElement);

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusItem(currentIdx < 0 ? 0 : currentIdx + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusItem(currentIdx < 0 ? -1 : currentIdx - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusItem(-1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'Tab') {
      event.preventDefault();
      closeMenu(true);
    }
  };

  const quickEntries = [
    {
      to: '/accounts?new=pnl',
      label: '记每日盈亏（Copytrade）',
      desc: '支持同日同盈亏一次同步录入多个账号',
      icon: <ArrowLeftRight className="h-4 w-4 text-profit" aria-hidden="true" />,
    },
    {
      to: '/cash?new=cost',
      label: '记成本',
      desc: '报名、激活、重置、月费或退款',
      icon: <ArrowUpRight className="h-4 w-4 text-loss" aria-hidden="true" />,
    },
    {
      to: '/cash?new=payout',
      label: '记出金',
      desc: '记录出金申请或实际到账净额',
      icon: <ArrowDownLeft className="h-4 w-4 text-profit" aria-hidden="true" />,
    },
    {
      to: '/accounts?new=1',
      label: '新建账号',
      desc: '添加 Eval / Funded / Live 账号',
      icon: <PlusCircle className="h-4 w-4 text-accent" aria-hidden="true" />,
      dividerBefore: true,
    },
    {
      to: '/import',
      label: '导入 Tradovate',
      desc: '上传 Cash History / Performance CSV',
      icon: <Upload className="h-4 w-4 text-info" aria-hidden="true" />,
    },
    {
      to: '/settings?new=firm',
      label: '新建机构',
      desc: '配置 Prop Firm 与默认分成',
      icon: <Building2 className="h-4 w-4 text-ink-2" aria-hidden="true" />,
    },
  ];

  return (
    <div ref={wrapRef} className="relative">
      <Button
        ref={triggerRef}
        variant="primary"
        size="sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? closeMenu(false) : setOpen(true))}
        onKeyDown={handleTriggerKeyDown}
        className={cn('h-8 px-3', touch && 'min-h-11')}
        icon={<Plus className="h-3.5 w-3.5 stroke-[2.4]" aria-hidden="true" />}
        rightIcon={
          <ChevronDown
            className={cn('h-3.5 w-3.5 transition-terminal', open && 'rotate-180')}
            aria-hidden="true"
          />
        }
      >
        记一笔
      </Button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="快捷记录菜单"
          onKeyDown={handleMenuKeyDown}
          className="absolute right-0 z-40 mt-2 w-64 origin-top-right rounded-lg border border-line-strong bg-surface-2 p-1.5 shadow-2xl animate-modal-in"
        >
          {quickEntries.map((entry, idx) => (
            <div key={entry.to}>
              {entry.dividerBefore && <div className="my-1 border-t border-line" />}
              <Link
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                role="menuitem"
                to={entry.to}
                onClick={() => closeMenu(false)}
                className="flex items-start gap-2.5 rounded-md px-2.5 py-2 text-left transition-terminal hover:bg-surface-3 focus-visible:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/80 focus-visible:ring-inset"
              >
                <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-1">
                  {entry.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium text-ink">{entry.label}</span>
                  <span className="block truncate text-[11px] text-ink-3">{entry.desc}</span>
                </span>
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface SidebarContentProps {
  collapsed: boolean;
  pathname: string;
  touch?: boolean;
  onNavigate?: () => void;
  onCloseMobile?: () => void;
}

function SidebarContent({
  collapsed,
  pathname,
  touch = false,
  onNavigate,
  onCloseMobile,
}: SidebarContentProps) {
  const settingsActive = pathname === '/settings';

  const renderNavLink = (item: NavItem) => {
    const active = isNavActive(pathname, item);
    const linkNode = (
      <Link
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'group relative flex items-center rounded-md font-medium select-none transition-terminal',
          collapsed
            ? 'mx-auto h-10 w-10 justify-center'
            : touch
              ? 'h-11 gap-2.5 px-3 text-[14px]'
              : 'h-9 gap-2.5 px-3 text-[13.5px]',
          active
            ? 'bg-surface-2 text-ink border border-line-strong'
            : 'border border-transparent text-ink-2 hover:bg-white/[0.04] hover:text-ink active:bg-white/[0.07]',
        )}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-r bg-accent"
          />
        )}
        <span
          className={cn(
            'inline-flex shrink-0 items-center justify-center transition-terminal',
            active ? 'text-accent' : 'text-ink-3 group-hover:text-ink-2',
          )}
        >
          {item.icon}
        </span>
        <span className={collapsed ? 'sr-only' : 'truncate'}>{item.label}</span>
      </Link>
    );

    if (collapsed) {
      return (
        <Tooltip key={item.to} content={item.label} side="right" className="w-full justify-center">
          {linkNode}
        </Tooltip>
      );
    }
    return linkNode;
  };

  return (
    <div className="flex h-full flex-col justify-between bg-sidebar text-ink">
      {/* Brand + Main Nav */}
      <div>
        <div
          className={cn(
            'flex h-14 items-center border-b border-line',
            collapsed ? 'justify-center px-2' : 'justify-between px-4',
          )}
        >
          <Link
            to="/"
            onClick={onNavigate}
            aria-label="PropStats 首页"
            className="min-w-0 rounded-md transition-terminal hover:opacity-95"
          >
            <Logo size="md" showWordmark={!collapsed} collapsed={collapsed} />
          </Link>
          {onCloseMobile && (
            <IconButton
              size="md"
              variant="ghost"
              label="关闭导航菜单"
              data-dialog-close="true"
              onClick={onCloseMobile}
              icon={<X className="h-4 w-4" />}
              className="min-h-11 min-w-11"
            />
          )}
        </div>

        <nav
          aria-label="主导航"
          className={cn(
            'mt-3',
            collapsed ? 'space-y-1 px-2' : touch ? 'space-y-1.5 px-2.5' : 'space-y-1 px-2.5',
          )}
        >
          {!collapsed && <div className="micro-label px-2.5 pb-1">工作台</div>}
          {PRIMARY_NAV.map(renderNavLink)}
        </nav>
      </div>

      {/* Bottom Settings + Local Ledger Status */}
      <div className={cn('border-t border-line py-3 space-y-2', collapsed ? 'px-2' : 'px-2.5')}>
        {renderNavLink({
          to: '/settings',
          label: '设置',
          matchPrefix: '/settings',
          icon: (
            <Settings2
              className={cn('h-[17px] w-[17px]', settingsActive && 'text-accent')}
              aria-hidden="true"
            />
          ),
        })}

        {collapsed ? (
          <Tooltip content="本地账本 · 自动保存" side="right" className="w-full justify-center">
            <div
              role="status"
              tabIndex={0}
              aria-label="本地账本 · 自动保存"
              title="本地账本 · 自动保存"
              className="mx-auto inline-flex h-8 w-12 cursor-help items-center justify-center gap-1 rounded-md border border-line-subtle bg-surface-1/55 text-[11px] leading-none font-medium text-ink-3 transition-terminal hover:border-line hover:bg-surface-1 hover:text-ink-2"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-profit" aria-hidden="true" />
              <span aria-hidden="true">本地</span>
            </div>
          </Tooltip>
        ) : (
          <div className="flex items-center gap-2 rounded-md border border-line bg-surface-1/75 px-3 py-2">
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="h-2 w-2 rounded-full bg-profit" />
            </span>
            <span className="truncate text-xs text-ink-2">本地账本 · 自动保存</span>
          </div>
        )}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const isTabletOrUp = useMediaQuery('(min-width: 820px)', true);
  const isMobile = !isTabletOrUp;
  // Obsidian Chronometer: 56px milled icon spine on desktop/tablet; drawer on <820px
  const isIconRail = isTabletOrUp;

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname, location.search]);

  // Reset scroll on route changes (keep position when only query params change,
  // e.g. opening a sheet via `?new=cost`).
  useEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (!isMobile && mobileNavOpen) {
      setMobileNavOpen(false);
    }
  }, [isMobile, mobileNavOpen]);

  // Global Ctrl/Cmd + K shortcut for command palette
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  useDialogOverlay({
    open: mobileNavOpen,
    onClose: () => setMobileNavOpen(false),
    containerRef: mobileDrawerRef,
  });

  const routeMeta = useMemo(() => resolveRouteContext(location.pathname), [location.pathname]);
  const dateLabel = useMemo(() => getLocalDateLabel(), []);

  return (
    <div className="flex min-h-screen w-full bg-canvas text-ink">
      {/* Desktop / Tablet Persistent 56px Milled Icon Spine */}
      {!isMobile && (
        <aside
          aria-label="侧边导航栏"
          className={cn(
            'sticky top-0 h-screen shrink-0 border-r border-line bg-sidebar transition-[width] duration-150',
            isIconRail ? 'w-14' : 'w-[220px]',
          )}
        >
          <SidebarContent collapsed={isIconRail} pathname={location.pathname} />
        </aside>
      )}

      {/* Mobile Navigation Drawer (< 820px) */}
      {isMobile && mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            aria-hidden="true"
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 animate-fade-in bg-black/70"
          />
          <aside
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="导航菜单"
            tabIndex={-1}
            className="relative z-10 h-full w-[240px] border-r border-line-strong bg-sidebar shadow-2xl outline-none animate-drawer-left-in"
          >
            <SidebarContent
              collapsed={false}
              pathname={location.pathname}
              touch
              onNavigate={() => setMobileNavOpen(false)}
              onCloseMobile={() => setMobileNavOpen(false)}
            />
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        {/* Top Command Strip */}
        <header className="sticky top-0 z-30 flex h-[52px] shrink-0 items-center justify-between gap-3 border-b border-line bg-canvas/95 px-4 backdrop-blur-xs sm:px-6 lg:px-7">
          {/* Left: Mobile Trigger + Compact Breadcrumb */}
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {isMobile && (
              <IconButton
                size="md"
                variant="secondary"
                label="打开导航菜单"
                onClick={() => setMobileNavOpen(true)}
                icon={<Menu className="h-4 w-4" />}
                className="min-h-11 min-w-11"
              />
            )}

            <nav aria-label="当前位置" className="flex min-w-0 items-center gap-2">
              <span className="hidden font-mono text-[11px] font-semibold tracking-[0.14em] text-ink-3 uppercase md:inline">
                PROPSTATS
              </span>
              <span
                aria-hidden="true"
                className="hidden font-mono text-[11px] text-ink-4 md:inline"
              >
                //
              </span>
              {routeMeta.parentTo && routeMeta.parentLabel && (
                <>
                  <Link
                    to={routeMeta.parentTo}
                    className="shrink-0 text-[13px] font-medium text-ink-3 transition-terminal hover:text-ink"
                  >
                    {routeMeta.parentLabel}
                  </Link>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
                </>
              )}
              <span className="shrink-0 whitespace-nowrap text-[13.5px] font-semibold tracking-tight text-ink">
                {routeMeta.section}
              </span>
              <span
                className="hidden font-mono text-[11px] text-ink-3 tabular-nums xl:inline-block ml-1.5"
                aria-label="本地日期"
              >
                {dateLabel}
              </span>
            </nav>
          </div>

          {/* Center: Raycast-style Milled Command Well */}
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="打开命令面板 (Ctrl+K)"
            className={cn(
              'hidden h-8 w-full max-w-[300px] cursor-pointer items-center justify-between gap-2 rounded-[5px] border border-line bg-surface-1 px-3 text-xs whitespace-nowrap text-ink-3 transition-terminal hover:border-line-strong hover:bg-surface-2 hover:text-ink-2 lg:inline-flex',
            )}
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
              <span className="truncate">搜索页面、账号或快捷操作…</span>
            </span>
            <kbd className="shrink-0 rounded-[3px] border border-line bg-surface-2 px-1.5 py-px font-mono text-[11px] text-ink-2">
              Ctrl K
            </kbd>
          </button>

          {/* Right: Display Currency + Mobile Search + Import CSV + Primary Quick Add */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <CurrencySwitch touch={isMobile} />

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="打开命令面板 (Ctrl+K)"
              className={cn(
                'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[5px] border border-line bg-surface-1 px-2.5 text-xs whitespace-nowrap text-ink-2 transition-terminal hover:border-line-strong hover:bg-surface-2 hover:text-ink lg:hidden',
                isMobile && 'min-h-11',
              )}
            >
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-3" aria-hidden="true" />
              <kbd className="hidden shrink-0 rounded border border-line bg-surface-2 px-1.5 py-px font-mono text-[11px] text-ink-2 sm:inline">
                Ctrl K
              </kbd>
            </button>

            <Link
              to="/import"
              className={cn(
                'hidden h-8 items-center gap-1.5 rounded-[5px] border border-line bg-transparent px-3 text-xs font-medium text-ink-2 transition-terminal hover:border-line-strong hover:bg-surface-2 hover:text-ink md:inline-flex',
                isMobile && 'min-h-11',
              )}
            >
              <Upload className="h-3.5 w-3.5 text-ink-3" aria-hidden="true" />
              <span>导入 CSV</span>
            </Link>

            <QuickAddMenu touch={isMobile} />
          </div>
        </header>

        {/* Main Workspace */}
        <main className="terminal-backdrop min-w-0 flex-1">
          <div className="mx-auto w-full max-w-[1480px] px-4 py-4 sm:px-6 sm:py-5 lg:px-7 lg:py-5">
            <ErrorBoundary resetKey={location.pathname}>{children}</ErrorBoundary>
          </div>
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
