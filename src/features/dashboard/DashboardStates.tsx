import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Skeleton } from '@/components/ui';

export interface DashboardSkeletonProps {
  includeFilter?: boolean;
}

export function DashboardSkeleton({ includeFilter = false }: DashboardSkeletonProps) {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载总览数据" className="space-y-4">
      <span className="sr-only">正在加载总览数据…</span>

      {includeFilter && (
        <div
          aria-hidden="true"
          className="flex flex-col gap-3 rounded-lg border border-line bg-surface-1 px-4 py-3 lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-8 w-[292px] max-w-full rounded-md" />
          </div>
          <Skeleton className="h-3 w-44" />
        </div>
      )}

      <div aria-hidden="true" className="space-y-4">
        {/* Cash truth + payback */}
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="rounded-lg border border-line bg-surface-1 p-5 sm:p-6 lg:col-span-7 xl:col-span-8">
            <div className="flex items-center justify-between gap-3">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-3 w-28" />
            </div>
            <Skeleton className="mt-6 h-3 w-20" />
            <Skeleton className="mt-3 h-11 w-64 max-w-full sm:h-12" />
            <Skeleton className="mt-4 h-3 w-full max-w-md" />
            <Skeleton className="mt-2 h-3 w-2/3 max-w-sm" />
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="rounded-lg border border-line bg-surface-1 px-4 py-3">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="mt-3 h-5 w-28 max-w-full" />
                  <Skeleton className="mt-2 h-2.5 w-24" />
                </div>
              ))}
            </div>
            <Skeleton className="mt-4 h-3 w-3/4 max-w-md" />
          </div>

          <div className="rounded-lg border border-line bg-surface-1 p-5 lg:col-span-5 xl:col-span-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Skeleton className="h-2.5 w-24" />
                <Skeleton className="mt-2 h-4 w-20" />
              </div>
              <Skeleton className="h-4 w-4 rounded-full" />
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <Skeleton className="h-6 w-36 max-w-full" />
              <Skeleton className="h-5 w-12" />
            </div>
            <Skeleton className="mt-3 h-3 w-full" />
            <Skeleton className="mt-2 h-3 w-4/5" />
            <Skeleton className="mt-6 h-2 w-full rounded-full" />
            <div className="mt-3 flex items-center justify-between gap-3">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="mt-6 h-10 w-full rounded-md" />
          </div>
        </div>

        {/* Trading performance */}
        <div className="rounded-lg border border-line bg-surface-1 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-3 w-24" />
          </div>
          <div className="mt-5 grid gap-6 xl:grid-cols-12 xl:gap-8">
            <div className="xl:col-span-7">
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-[108px] rounded-lg" />
                <Skeleton className="h-[108px] rounded-lg" />
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Skeleton className="h-[52px] rounded-md" />
                <Skeleton className="h-[52px] rounded-md" />
              </div>
            </div>
            <div className="xl:col-span-5">
              <Skeleton className="h-[204px] rounded-lg" />
            </div>
          </div>
        </div>

        {/* Cumulative chart */}
        <div className="rounded-lg border border-line bg-surface-1 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="mt-2 h-3 w-40" />
            </div>
            <Skeleton className="h-8 w-[292px] max-w-full rounded-md" />
          </div>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-8 w-44 max-w-full" />
            </div>
            <div className="flex items-center gap-5">
              <div>
                <Skeleton className="ml-auto h-3 w-16" />
                <Skeleton className="mt-2 h-4 w-20" />
              </div>
              <Skeleton className="h-5 w-20 rounded-md" />
            </div>
          </div>
          <Skeleton className="mt-2 h-3 w-72 max-w-full" />
          <Skeleton className="mt-5 h-[232px] w-full rounded-md sm:h-[282px]" />
        </div>

        {/* Daily P&L */}
        <div className="rounded-lg border border-line bg-surface-1 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="mt-2 h-3 w-56" />
            </div>
            <Skeleton className="h-5 w-20 rounded-md" />
          </div>
          <div className="mt-5 grid gap-7 xl:grid-cols-12 xl:gap-8">
            <div className="xl:col-span-5">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="mt-4 h-[252px] w-full rounded-lg" />
              <Skeleton className="mt-3 h-3 w-52 max-w-full" />
            </div>
            <div className="xl:col-span-7">
              <div className="flex items-center justify-between">
                <Skeleton className="h-3 w-36" />
                <Skeleton className="h-3 w-28" />
              </div>
              <div className="mt-3 overflow-hidden rounded-lg border border-line">
                {Array.from({ length: 6 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-4 border-b border-line-subtle px-3 py-3 last:border-0"
                  >
                    <Skeleton className="h-3 w-12" />
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-5 w-14 rounded-md" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Accounts watchlist + firms */}
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="rounded-lg border border-line bg-surface-1 p-5 xl:col-span-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-2 h-3 w-64 max-w-full" />
              </div>
              <Skeleton className="h-8 w-24 rounded-md" />
            </div>
            <div className="mt-4 overflow-hidden rounded-lg border border-line">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-4 border-b border-line-subtle px-4 py-3.5 last:border-0"
                >
                  <div className="min-w-0 flex-1">
                    <Skeleton className="h-3.5 w-28 max-w-full" />
                    <Skeleton className="mt-2 h-2.5 w-36 max-w-full" />
                  </div>
                  <Skeleton className="h-5 w-14 rounded-md" />
                  <Skeleton className="h-3 w-10" />
                  <Skeleton className="h-3 w-32" />
                  <Skeleton className="h-3 w-16" />
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-line bg-surface-1 p-5 xl:col-span-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-2 h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20 rounded-md" />
            </div>
            <div className="mt-4 space-y-3">
              {Array.from({ length: 2 }).map((_, index) => (
                <div key={index} className="rounded-lg border border-line bg-surface-2/35 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <Skeleton className="h-3.5 w-32 max-w-full" />
                      <Skeleton className="mt-2 h-2.5 w-24" />
                    </div>
                    <div className="text-right">
                      <Skeleton className="ml-auto h-2.5 w-20" />
                      <Skeleton className="mt-2 h-4 w-24" />
                    </div>
                  </div>
                  <Skeleton className="mt-4 h-1.5 w-full rounded-full" />
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-full" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Recent activity */}
        <div className="rounded-lg border border-line bg-surface-1 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Skeleton className="h-4 w-20" />
              <Skeleton className="mt-2 h-3 w-64 max-w-full" />
            </div>
            <Skeleton className="h-8 w-24 rounded-md" />
          </div>
          <div className="mt-4 grid gap-2.5 lg:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="flex items-start gap-3 rounded-lg border border-line bg-surface-2/30 px-3.5 py-3"
              >
                <Skeleton className="h-8 w-8 shrink-0 rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-3">
                    <Skeleton className="h-3.5 w-32 max-w-full" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <Skeleton className="mt-2 h-2.5 w-48 max-w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export interface DashboardErrorProps {
  message?: string | null;
  onRetry: () => void;
}

export function DashboardError({ message, onRetry }: DashboardErrorProps) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-loss-line bg-surface-1 p-6 sm:p-8"
    >
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-loss-line bg-loss-soft text-loss">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-ink">总览数据加载失败</h2>
            <p className="mt-1 max-w-xl text-[13px] leading-relaxed text-ink-2">
              {message || '无法读取本地账本，请检查服务状态后重试。'}
            </p>
          </div>
        </div>
        <Button
          variant="secondary"
          size="md"
          onClick={onRetry}
          icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
        >
          重试
        </Button>
      </div>
    </div>
  );
}
