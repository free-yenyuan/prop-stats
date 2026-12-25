import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Building2,
  CornerDownLeft,
  FileSpreadsheet,
  LayoutDashboard,
  PlusCircle,
  Search,
  Settings2,
  WalletCards,
} from 'lucide-react';
import { cn } from '../../lib/format';
import { useDialogOverlay } from '../../lib/hooks';

export interface CommandItem {
  id: string;
  group: 'actions' | 'navigation';
  label: string;
  description: string;
  to: string;
  /** Optional short action badge; navigation rows intentionally show no route fragment. */
  routeBadge?: string;
  keywords: string;
  icon: ReactNode;
  tone?: 'default' | 'profit' | 'loss' | 'accent';
}

const COMMAND_ITEMS: ReadonlyArray<CommandItem> = [
  {
    id: 'act-new-cost',
    group: 'actions',
    label: '记成本',
    description: '记录报名费、激活费、重置费、月费或费用返还',
    to: '/cash?new=cost',
    routeBadge: '成本支出',
    keywords: '记成本 费用 支出 报名 激活 重置 月费 退款 cost fee expense purchase reset refund 记一笔',
    icon: <ArrowUpRight className="h-4 w-4 text-loss" aria-hidden="true" />,
    tone: 'loss',
  },
  {
    id: 'act-new-payout',
    group: 'actions',
    label: '记出金',
    description: '记录出金申请金额与实际到账净额',
    to: '/cash?new=payout',
    routeBadge: '出金回款',
    keywords: '记出金 提现 回款 到账 分成 落袋 payout withdraw withdrawal cash 记一笔',
    icon: <ArrowDownLeft className="h-4 w-4 text-profit" aria-hidden="true" />,
    tone: 'profit',
  },
  {
    id: 'act-new-pnl',
    group: 'actions',
    label: '记每日盈亏（Copytrade）',
    description: '手工录入当日分成前盈亏，支持一次同步勾选多个账号',
    to: '/accounts?new=pnl',
    routeBadge: '批量记收益',
    keywords: '记收益 每日盈亏 手工收益 copytrade 跟单 批量 pnl manual',
    icon: <ArrowLeftRight className="h-4 w-4 text-profit" aria-hidden="true" />,
    tone: 'profit',
  },
  {
    id: 'act-new-account',
    group: 'actions',
    label: '新建账号',
    description: '新增 Eval / Funded / Live 交易账户与初始分成',
    to: '/accounts?new=1',
    routeBadge: '新增账户',
    keywords: '新建账号 添加账户 开户 create new account eval funded live',
    icon: <PlusCircle className="h-4 w-4 text-accent" aria-hidden="true" />,
    tone: 'accent',
  },
  {
    id: 'act-new-firm',
    group: 'actions',
    label: '新建机构',
    description: '添加 Prop Firm 机构及默认分成比例',
    to: '/settings?new=firm',
    routeBadge: '机构配置',
    keywords: '新建机构 添加公司 平台 prop firm apex topstep ftmo create firm',
    icon: <Building2 className="h-4 w-4 text-accent" aria-hidden="true" />,
    tone: 'accent',
  },
  {
    id: 'act-import-csv',
    group: 'actions',
    label: '导入 Tradovate',
    description: '上传并校验 Cash History 与 Performance CSV 报表',
    to: '/import',
    routeBadge: 'CSV 导入',
    keywords: '导入 Tradovate 上传 报表 CSV cash history performance import upload',
    icon: <FileSpreadsheet className="h-4 w-4 text-info" aria-hidden="true" />,
  },
  {
    id: 'nav-dashboard',
    group: 'navigation',
    label: '总览',
    description: '查看已落袋净收益、现金 ROI、分成前后对比与每日盈亏',
    to: '/',
    keywords: '总览 仪表盘 首页 概览 ROI roi 回报 收益 dashboard overview home pnl',
    icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'nav-accounts',
    group: 'navigation',
    label: '账号',
    description: '管理所有 Prop 账号状态切换、分成比例与单账号明细',
    to: '/accounts',
    keywords: '账号 账户 列表 状态 爆仓 accounts list status eval funded live',
    icon: <WalletCards className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'nav-cash',
    group: 'navigation',
    label: '资金流水',
    description: '核对全部成本支出与出金记录，追踪真实落袋现金流',
    to: '/cash',
    keywords: '资金流水 账本 成本 出金 现金流 cash ledger flow costs payouts',
    icon: <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'nav-import',
    group: 'navigation',
    label: '导入记录',
    description: '导入 Tradovate 报表、查看历史导入批次或执行回滚',
    to: '/import',
    keywords: '导入记录 历史 批次 回滚 Tradovate imports history batches rollback',
    icon: <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />,
  },
  {
    id: 'nav-settings',
    group: 'navigation',
    label: '设置',
    description: '维护 Prop Firm 机构、账号类型与默认分成规则',
    to: '/settings',
    keywords: '设置 配置 机构 账号类型 分成 settings firms plans split',
    icon: <Settings2 className="h-4 w-4" aria-hidden="true" />,
  },
];

function scoreCommand(item: CommandItem, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;

  const label = item.label.toLowerCase();
  const desc = item.description.toLowerCase();
  const haystack = `${label} ${desc} ${item.keywords.toLowerCase()} ${item.to.toLowerCase()}`;

  const tokens = q.split(/\s+/).filter(Boolean);
  let total = 0;

  for (const token of tokens) {
    if (label === token) {
      total += 120;
    } else if (label.startsWith(token)) {
      total += 90;
    } else if (label.includes(token)) {
      total += 70;
    } else if (haystack.includes(token)) {
      total += 40;
    } else {
      // Ordered character subsequence fallback (fuzzy-ish)
      let qi = 0;
      for (let i = 0; i < label.length && qi < token.length; i += 1) {
        if (label[i] === token[qi]) qi += 1;
      }
      if (qi === token.length) {
        total += 20;
      } else {
        return 0;
      }
    }
  }

  return total;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  useDialogOverlay({
    open,
    onClose,
    containerRef: dialogRef,
    initialFocusSelector: '[data-command-input="true"]',
  });

  const filtered = useMemo(() => {
    const scored = COMMAND_ITEMS.map((item) => ({
      item,
      score: scoreCommand(item, query),
    })).filter((entry) => entry.score > 0);

    if (query.trim()) {
      scored.sort((a, b) => b.score - a.score);
    }

    const actions = scored.filter((s) => s.item.group === 'actions').map((s) => s.item);
    const navigation = scored.filter((s) => s.item.group === 'navigation').map((s) => s.item);
    const flat = [...actions, ...navigation];
    return { actions, navigation, flat };
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    const current = filtered.flat[activeIndex];
    if (!current) return;
    const el = itemRefs.current[current.id];
    el?.scrollIntoView?.({ block: 'nearest' });
  }, [activeIndex, filtered.flat]);

  const executeItem = (item: CommandItem) => {
    onClose();
    navigate(item.to);
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const count = filtered.flat.length;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (count > 0) setActiveIndex((idx) => (idx + 1) % count);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (count > 0) setActiveIndex((idx) => (idx - 1 + count) % count);
    } else if (event.key === 'Home') {
      if (count > 0) {
        event.preventDefault();
        setActiveIndex(0);
      }
    } else if (event.key === 'End') {
      if (count > 0) {
        event.preventDefault();
        setActiveIndex(count - 1);
      }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = filtered.flat[activeIndex];
      if (target) executeItem(target);
    }
  };

  if (!open || typeof document === 'undefined') return null;

  const activeItem = filtered.flat[activeIndex];

  const renderGroup = (title: string, items: CommandItem[], indexOffset: number) => {
    if (items.length === 0) return null;
    return (
      <div className="py-1.5">
        <div className="micro-label px-3 py-1.5">{title}</div>
        <div role="group" aria-label={title} className="space-y-0.5 px-1.5">
          {items.map((item, localIdx) => {
            const globalIdx = indexOffset + localIdx;
            const active = globalIdx === activeIndex;
            return (
              <button
                key={item.id}
                id={`cmd-opt-${item.id}`}
                ref={(el) => {
                  itemRefs.current[item.id] = el;
                }}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => setActiveIndex(globalIdx)}
                onClick={() => executeItem(item)}
                className={cn(
                  'relative flex w-full cursor-pointer items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left transition-terminal',
                  active ? 'bg-surface-3 text-ink' : 'text-ink-2 hover:bg-surface-2/80 hover:text-ink',
                )}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 bottom-1.5 left-0 w-[2px] rounded-r bg-accent"
                  />
                )}
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                      active
                        ? 'border-line-strong bg-surface-2 text-ink'
                        : 'border-line bg-surface-1 text-ink-2',
                    )}
                  >
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-ink">{item.label}</div>
                    <div className="truncate text-xs text-ink-3">{item.description}</div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {item.routeBadge && (
                    <span
                      className={cn(
                        'rounded border px-1.5 py-0.5 font-mono text-[11px]',
                        active
                          ? 'border-accent-line bg-accent-soft text-accent'
                          : 'border-line bg-surface-1 text-ink-3',
                      )}
                    >
                      {item.routeBadge}
                    </span>
                  )}
                  {active && (
                    <CornerDownLeft className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[11vh] sm:pt-[14vh]">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 animate-fade-in bg-black/72"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="命令面板"
        tabIndex={-1}
        className="relative z-10 flex w-full max-w-[560px] flex-col overflow-hidden rounded-xl border border-line-strong bg-surface-1 text-ink shadow-2xl outline-none animate-modal-in"
      >
        {/* Search bar */}
        <div className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <input
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="propstats-command-listbox"
            aria-activedescendant={activeItem ? `cmd-opt-${activeItem.id}` : undefined}
            aria-label="搜索导航与快捷操作"
            data-command-input="true"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="输入命令或页面，例如：记成本、记出金、导入 Tradovate、新建账号…"
            className="h-6 min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-3 focus-visible:outline-none"
          />
        </div>

        {/* Results */}
        <div
          id="propstats-command-listbox"
          role="listbox"
          aria-label="命令列表"
          className="max-h-[460px] overflow-y-auto divide-y divide-line-subtle"
        >
          {filtered.flat.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <div className="text-sm font-medium text-ink-2">未找到匹配的命令</div>
              <p className="mt-1 text-xs text-ink-3">
                尝试搜索「总览」「账号」「记成本」「记出金」或「Tradovate」
              </p>
            </div>
          ) : (
            <>
              {renderGroup('快捷操作', filtered.actions, 0)}
              {renderGroup('页面导航', filtered.navigation, filtered.actions.length)}
            </>
          )}
        </div>

        {/* Footer key hints (single Esc hint) */}
        <div className="flex items-center gap-3.5 border-t border-line bg-surface-2/55 px-4 py-2 text-[11px] text-ink-3">
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-line-strong bg-surface-1 px-1 py-px font-mono text-[11px] text-ink-2">
              ↑↓
            </kbd>
            <span>选择</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-line-strong bg-surface-1 px-1 py-px font-mono text-[11px] text-ink-2">
              ↵
            </kbd>
            <span>执行</span>
          </span>
          <span className="inline-flex items-center gap-1">
            <kbd className="rounded border border-line-strong bg-surface-1 px-1 py-px font-mono text-[11px] text-ink-2">
              Esc
            </kbd>
            <span>关闭</span>
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
