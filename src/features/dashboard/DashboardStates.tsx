import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button, Skeleton } from '@/components/ui';

export interface DashboardSkeletonProps {
  includeFilter?: boolean;
}

export function DashboardSkeleton({ includeFilter = false }: DashboardSkeletonProps) {
  return (
    <div role="status" aria-live="polite" aria-label="正在加载总览数据" className="space-y-3.5">
      <span className="sr-only">正在加载总览数据…</span>

      {includeFilter && (
        <div
          aria-hidden="true"
          className="mb-3.5 flex flex-wrap items-center gap-x-2.5 gap-y-2"
        >
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-8 w-[292px] max-w-full rounded-md" />
          <Skeleton className="ml-auto h-3 w-40 max-w-full" />
        </div>
      )}

      <div aria-hidden="true" className="space-y-3.5">
        {/* Unified statement hero: cash truth + ROI + trading ladder */}
        <div className="overflow-hidden rounded-lg border border-line bg-surface-1">
          <div className="grid lg:grid-cols-12">
            <div className="p-5 sm:p-6 lg:col-span-7">
              <div className="flex items-center justify-between gap-3">
                <Skeleton className="h-3 w-40" />
                <Skeleton className="h-5 w-14 rounded-md" />
              </div>
              <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
                <div className="min-w-[200px] flex-1">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="mt-2 h-12 w-56 max-w-full" />
                  <Skeleton className="mt-2 h-3 w-48 max-w-full" />
                </div>
                <div className="min-w-[150px] border-l border-line pl-4 sm:pl-5">
                  <Skeleton className="h-3 w-28" />
                  <Skeleton className="mt-2 h-7 w-24" />
                  <Skeleton className="mt-2 h-3 w-40 max-w-full" />
                </div>
              </div>
              <div className="mt-3.5 flex items-center justify-between gap-4 border-y border-line py-3">
                <Skeleton className="h-3 w-56 max-w-full" />
                <Skeleton className="h-3 w-36 max-w-full" />
              </div>
              <div className="mt-3 grid grid-cols-3 gap-4">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index}>
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="mt-2 h-4 w-24 max-w-full" />
                    <Skeleton className="mt-2 h-2.5 w-14" />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col border-t border-line p-5 sm:p-6 lg:col-span-5 lg:border-t-0 lg:border-l">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-44" />
                <Skeleton className="h-5 w-16 rounded-md" />
              </div>
              <div className="mt-3 space-y-1">
                {Array.from({ length: 4 }).map((_, index) => (
                  <div
                    key={index}
                    className="flex items-center justify-between gap-4 border-b border-line-subtle py-2"
                  >
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between gap-4 border-t border-line pt-2.5">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="h-4 w-24" />
              </div>
              <div className="mt-2 flex items-center justify-between gap-4 py-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
              <Skeleton className="h-[62px] w-full rounded-md" />
              <div className="mt-auto pt-4">
                <Skeleton className="h-3 w-full" />
                <Skeleton className="mt-2 h-3 w-44" />
              </div>
            </div>
          </div>
        </div>

        {/* Cumulative chart + daily P&L tape */}
        <div className="grid items-stretch gap-3.5 lg:grid-cols-12">
          <div className="min-w-0 rounded-lg border border-line bg-surface-1 p-5 lg:col-span-8">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-2 h-3 w-44" />
              </div>
              <Skeleton className="h-8 w-[292px] max-w-full rounded-md" />
            </div>
            <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
              <div>
                <Skeleton className="h-3 w-28" />
                <Skeleton className="mt-2 h-8 w-44 max-w-full" />
              </div>
              <div className="flex items-center gap-4">
                <div>
                  <Skeleton className="ml-auto h-3 w-16" />
                  <Skeleton className="mt-2 h-4 w-20" />
                </div>
                <Skeleton className="h-5 w-20 rounded-md" />
              </div>
            </div>
            <Skeleton className="mt-3 h-3 w-72 max-w-full" />
            <Skeleton className="mt-4 h-[252px] w-full rounded-md sm:h-[288px]" />
          </div>

          <div className="min-w-0 rounded-lg border border-line bg-surface-1 p-5 lg:col-span-4">
            <div>
              <Skeleton className="h-4 w-28" />
              <Skeleton className="mt-2 h-3 w-48 max-w-full" />
            </div>
            <div className="mt-4 border-b border-line pb-3">
              <Skeleton className="h-3 w-48 max-w-full" />
              <Skeleton className="mt-2 h-3 w-56 max-w-full" />
            </div>
            <div className="mt-3 space-y-0.5">
              {Array.from({ length: 8 }).map((_, index) => (
                <div key={index} className="flex items-center justify-between gap-3 py-2">
                  <div className="w-12 shrink-0">
                    <Skeleton className="h-3 w-10" />
                    <Skeleton className="mt-1.5 h-2.5 w-7" />
                  </div>
                  <Skeleton className="h-2.5 flex-1 rounded-[2px]" />
                  <div className="w-[96px] shrink-0">
                    <Skeleton className="ml-auto h-2.5 w-16" />
                    <Skeleton className="mt-1.5 ml-auto h-3 w-20" />
                  </div>
                </div>
              ))}
            </div>
            <Skeleton className="mx-auto mt-3 h-8 w-full rounded-md" />
          </div>
        </div>

        {/* Accounts + compact firm strip / activity feed */}
        <div className="grid items-stretch gap-3.5 lg:grid-cols-12">
          <div className="min-w-0 rounded-lg border border-line bg-surface-1 p-5 lg:col-span-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="mt-2 h-3 w-64 max-w-full" />
              </div>
              <Skeleton className="h-8 w-20 rounded-md" />
            </div>
            <div className="mt-4 space-y-0.5">
              {Array.from({ length: 2 }).map((_, index) => (
                <div key={index} className="flex flex-wrap items-center justify-between gap-4 py-3">
                  <div className="min-w-[180px] flex-1">
                    <Skeleton className="h-3.5 w-28 max-w-full" />
                    <Skeleton className="mt-2 h-2.5 w-36 max-w-full" />
                  </div>
                  <div className="flex items-center gap-5">
                    <div>
                      <Skeleton className="h-2.5 w-16" />
                      <Skeleton className="mt-1.5 h-3.5 w-20" />
                    </div>
                    <div>
                      <Skeleton className="h-2.5 w-20" />
                      <Skeleton className="mt-1.5 h-3.5 w-28" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-line bg-surface-1 lg:col-span-4">
            <div className="flex items-start justify-between gap-3 p-5 pb-3">
              <div>
                <Skeleton className="h-4 w-20" />
                <Skeleton className="mt-2 h-3 w-48 max-w-full" />
              </div>
              <Skeleton className="h-8 w-14 rounded-md" />
            </div>
            <div className="divide-y divide-line-subtle">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="flex items-center gap-2.5 px-5 py-2.5">
                  <Skeleton className="h-7 w-7 shrink-0 rounded-md" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton className="h-3 w-28 max-w-full" />
                      <Skeleton className="h-3 w-16" />
                    </div>
                    <Skeleton className="mt-1.5 h-2.5 w-40 max-w-full" />
                  </div>
                </div>
              ))}
            </div>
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
      className="rounded-lg border border-loss-line bg-surface-1 p-6 sm:p-8"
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
