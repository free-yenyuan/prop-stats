import type { ReactNode } from 'react';
import {
  BarChart3,
  Building2,
  Database,
  Landmark,
  ReceiptText,
  ShieldCheck,
  Sparkles,
  Upload,
} from 'lucide-react';
import { Button } from '@/components/ui';
import { cn } from '@/lib/format';
import { ActionLink } from './parts';

interface LedgerIntro {
  step: string;
  title: string;
  tag: string;
  description: string;
  icon: ReactNode;
  iconClass: string;
}

const LEDGERS: LedgerIntro[] = [
  {
    step: '01',
    title: '交易账本',
    tag: 'Trading',
    description:
      '记录 Tradovate Cash History（权威）与 Performance 成交（仅用于未覆盖日期的估算），同时呈现分成前交易净盈亏与分成后交易净收益。',
    icon: <BarChart3 className="h-4 w-4" aria-hidden="true" />,
    iconClass: 'border-info-line bg-info-soft text-info',
  },
  {
    step: '02',
    title: '成本账本',
    tag: 'Costs',
    description:
      '购买、激活、重置、月费、数据与平台费、其他费用及费用返还；成本 100% 由交易员承担，不参与分成。',
    icon: <ReceiptText className="h-4 w-4" aria-hidden="true" />,
    iconClass: 'border-warning-line bg-warning-soft text-warning',
  },
  {
    step: '03',
    title: '现金账本',
    tag: 'Cash',
    description:
      '登记出金申请与实际到账；只有「已到账」按实际到账净额计入已落袋，待处理出金单列在途，不再乘分成。',
    icon: <Landmark className="h-4 w-4" aria-hidden="true" />,
    iconClass: 'border-profit-line bg-profit-soft text-profit',
  },
];

export interface DashboardOnboardingProps {
  seeding: boolean;
  onSeedDemo: () => void;
}

export function DashboardOnboarding({ seeding, onSeedDemo }: DashboardOnboardingProps) {
  return (
    <section
      aria-labelledby="dashboard-onboarding-title"
      className="grid gap-4 xl:grid-cols-12"
    >
      <div className="relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface-1 p-6 sm:p-8 xl:col-span-7">
        <div aria-hidden="true" className="terminal-backdrop pointer-events-none absolute inset-0 opacity-80" />
        <div className="relative flex flex-1 flex-col">
          <div className="inline-flex self-start items-center gap-1.5 rounded-md border border-accent-line bg-accent-soft px-2.5 py-1 text-[11px] font-medium tracking-wide text-accent">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            开始使用 PropStats
          </div>

          <h2
            id="dashboard-onboarding-title"
            className="mt-4 max-w-xl text-[26px] leading-[1.2] font-semibold tracking-tight text-ink sm:text-[32px]"
          >
            把交易盈亏、成本与出金，
            <br className="hidden sm:block" />
            记成一本<span className="text-accent">清楚的账</span>。
          </h2>

          <p className="mt-3 max-w-xl text-[13.5px] leading-relaxed text-ink-2">
            账本目前是空的。先新建机构，或导入 Tradovate 的 Cash History / Performance CSV；也可以载入一份示例数据，直接体验总览、账号与资金流水如何联动。
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <ActionLink
              to="/settings?new=firm"
              variant="primary"
              icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
            >
              新建机构
            </ActionLink>
            <Button
              variant="secondary"
              size="md"
              onClick={onSeedDemo}
              loading={seeding}
              icon={<Database className="h-4 w-4" aria-hidden="true" />}
            >
              载入示例数据
            </Button>
            <ActionLink
              to="/import"
              variant="outline"
              icon={<Upload className="h-4 w-4" aria-hidden="true" />}
            >
              导入 Tradovate
            </ActionLink>
          </div>

          <p className="mt-3 text-xs leading-relaxed text-ink-3">
            示例数据只会在你点击后写入本地账本，不会自动填充；三条账本共用同一套日期区间。
          </p>

          <div className="mt-auto pt-7">
            <div className="grid gap-2 border-t border-line pt-5 text-xs text-ink-3 sm:grid-cols-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-accent">01</span>
                <span>新建机构与账号</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-accent">02</span>
                <span>记录成本 / 出金</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-accent">03</span>
                <span>导入流水并核对</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-4 xl:col-span-5">
        <div className="rounded-xl border border-line bg-surface-1 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="micro-label">三条账本 · 一套口径</div>
            <span className="font-mono text-[10px] tracking-wide text-ink-3">LOCAL LEDGER</span>
          </div>

          <div className="mt-4 space-y-2.5">
            {LEDGERS.map((ledger) => (
              <div
                key={ledger.step}
                className="rounded-lg border border-line bg-surface-2/35 p-3.5 transition-colors hover:border-line-strong"
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border',
                      ledger.iconClass,
                    )}
                  >
                    {ledger.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="font-mono text-[10px] text-ink-3">{ledger.step}</span>
                      <h3 className="text-[13px] font-semibold text-ink">{ledger.title}</h3>
                      <span className="font-mono text-[10px] tracking-wider text-ink-3 uppercase">
                        {ledger.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-ink-3">{ledger.description}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-accent-line bg-surface-1 p-5 sm:p-6">
          <div className="flex items-center gap-2 text-accent">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <div className="micro-label text-accent">现金真相公式</div>
          </div>
          <div className="mt-2 font-mono text-[13px] leading-relaxed tracking-tight text-ink">
            已落袋净收益 = 实际到账出金 − 已支付成本
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">
            出金按实际到账净额计入，不再乘分成；成本 100% 由交易员承担；亏损日同样按分成比例折算。
          </p>
        </div>
      </div>
    </section>
  );
}
