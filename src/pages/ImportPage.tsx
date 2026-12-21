/**
 * File: src/pages/ImportPage.tsx
 * Summary: Tradovate import workspace (#/import): upload + live preview, external account
 *          resolution, unknown cash type mapping, commit receipt and import history.
 * Last modified: 2026-12-21
 */
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  FileSpreadsheet,
  ListChecks,
  Plus,
  ShieldCheck,
  Wallet,
  Waypoints,
} from 'lucide-react';
import { Badge, InlineError, PageHeader, Panel, Spinner } from '@/components/ui';
import { cn } from '@/lib/format';
import { CommitBar } from '@/features/import/CommitBar';
import { CommitReceipt } from '@/features/import/CommitReceipt';
import { ExternalAccountsPanel } from '@/features/import/ExternalAccountsPanel';
import { ImportHistory } from '@/features/import/ImportHistory';
import { PreviewFileCard, type NewAccountOption } from '@/features/import/PreviewFileCard';
import { PreviewSkeleton, PreviewSummary } from '@/features/import/PreviewSummary';
import { UnknownCashTypesPanel } from '@/features/import/UnknownCashTypesPanel';
import { SelectedFilesBar, UploadZone } from '@/features/import/UploadZone';
import { LINK_BUTTON_MD } from '@/features/import/ImportBits';
import { useImportWorkspace } from '@/features/import/useImportWorkspace';

function GuideItem({
  index,
  icon,
  title,
  children,
}: {
  index: string;
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 bg-surface-1/80 px-4 py-3.5">
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2 text-ink-2"
      >
        {icon}
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] text-accent tabular-nums">{index}</span>
          <h2 className="text-[13px] font-medium text-ink">{title}</h2>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-ink-3">{children}</p>
      </div>
    </div>
  );
}

function ImportGuide() {
  return (
    <Panel padding="none" tone="subtle" className="overflow-hidden" aria-label="导入说明">
      <div className="grid gap-px bg-line-subtle lg:grid-cols-3">
        <GuideItem index="01" icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />} title="接受两种 CSV 报表">
          支持 <span className="text-ink-2">Performance</span>（交易明细）与{' '}
          <span className="text-ink-2">Cash History</span>（资金流水），按表头识别报表类型，不依赖文件名；建议一次拖入多个文件。
        </GuideItem>
        <GuideItem index="02" icon={<Wallet className="h-4 w-4" aria-hidden="true" />} title="Cash History 是权威账本">
          Cash History 决定每日盈亏与账户余额；Performance 提供逐笔交易明细与对账。同一日期不会重复计入，余额链异常只会提示、不阻止导入。
        </GuideItem>
        <GuideItem index="03" icon={<ListChecks className="h-4 w-4" aria-hidden="true" />} title="提交前完成两件核对">
          为每个 Tradovate 外部账号指定归属（关联已有 / 新建 / 跳过）；未知的{' '}
          <span className="font-mono text-[11px] text-ink-2">Cash Change Type</span> 必须先映射归类，否则无法提交。
        </GuideItem>
      </div>
    </Panel>
  );
}

export default function ImportPage() {
  const ws = useImportWorkspace();
  const bootstrap = ws.bootstrap;
  const firms = bootstrap?.firms ?? [];
  const accountTypes = bootstrap?.accountTypes ?? [];
  const accounts = bootstrap?.accounts ?? [];
  const preview = ws.preview;

  const newAccountOptions = useMemo<NewAccountOption[]>(() => {
    if (!preview) return [];
    const out: NewAccountOption[] = [];
    for (const ext of preview.externalAccounts) {
      const draft = ws.resolutions[ext.externalId];
      if (draft?.mode === 'create') {
        out.push({
          externalId: ext.externalId,
          name: draft.create?.name.trim() || ext.suggestedName,
        });
      }
    }
    return out;
  }, [preview, ws.resolutions]);

  const summaryWarnings = useMemo(() => {
    if (!preview) return [];
    const list = [...preview.warnings, ...preview.files.flatMap((f) => f.warnings)];
    return Array.from(new Set(list)).filter((w) => !w.includes('完全相同'));
  }, [preview]);

  const noFirms = !ws.bootstrapLoading && Boolean(bootstrap) && firms.length === 0;
  const hasFiles = ws.files.length > 0;
  const showFirstLoad = hasFiles && !preview && !ws.previewError && (ws.previewLoading || ws.readingFiles);

  return (
    <div className="mx-auto w-full max-w-[1480px] pb-10">
      <PageHeader
        eyebrow="IMPORT · TRADOVATE CSV"
        title="导入 Tradovate"
        subtitle="上传 Performance 交易明细与 Cash History 资金流水，实时预览并核对归属后写入账本。每次提交都会生成一组导入记录，可整组撤销。"
        badge={
          <Badge tone="accent" size="sm" dot>
            CSV
          </Badge>
        }
        meta={
          <>
            <span>Performance · Cash History</span>
            <span className="text-ink-4">/</span>
            <span>按表头自动识别</span>
            <span className="text-ink-4">/</span>
            <span>可整组撤销</span>
          </>
        }
        actions={
          <Link to="/cash" className={LINK_BUTTON_MD}>
            <Wallet className="h-4 w-4" aria-hidden="true" />
            查看资金流水
          </Link>
        }
      />

      <div className="space-y-5">
        <ImportGuide />

        {ws.bootstrapError && (
          <InlineError
            title="无法加载机构与账号列表"
            message={ws.bootstrapError}
            onRetry={ws.reloadBootstrap}
            compact
          />
        )}

        {noFirms && (
          <div
            role="status"
            data-testid="no-firms-callout"
            className="flex flex-col gap-3 rounded-lg border border-warning-line bg-warning-soft/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <Building2 className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
              <div className="min-w-0 text-[13px] leading-relaxed text-ink-2">
                <span className="font-medium text-ink">还没有机构与账号类型。</span>
                导入时为 Tradovate 外部账号「新建账号」需要先有机构；已有账号仍可直接关联。也可以先到{' '}
                <Link to="/settings?new=firm" className="font-medium text-accent underline-offset-2 hover:underline">
                  设置
                </Link>{' '}
                创建机构与计划。
              </div>
            </div>
            <Link to="/settings?new=firm" className={cn(LINK_BUTTON_MD, 'self-start sm:self-auto')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              去创建机构
            </Link>
          </div>
        )}

        {ws.receipt && (
          <CommitReceipt result={ws.receipt.result} at={ws.receipt.at} onContinue={ws.clearFiles} />
        )}

        <Panel
          padding="none"
          eyebrow="IMPORT WORKSPACE"
          title="上传与预览"
          subtitle="把 CSV 拖入下方区域，或点击选择文件；预览会随文件、归属和类型映射的变化自动更新。"
          actions={
            <Badge tone={hasFiles ? 'accent' : 'neutral'} size="sm" mono>
              {ws.files.length} 个文件
            </Badge>
          }
          data-testid="import-workspace"
        >
          <div className="space-y-4 p-4 sm:p-5">
            <UploadZone onFiles={ws.addFiles} reading={ws.readingFiles} disabled={ws.committing} />

            <SelectedFilesBar
              files={ws.files}
              onRemove={ws.removeFile}
              onClear={ws.clearFiles}
              disabled={ws.committing}
            />

            {!hasFiles ? (
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-md border border-line-subtle bg-surface-1/50 px-3.5 py-2.5 text-xs text-ink-3">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  文件仅在本机读取与解析，不会上传网络
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Waypoints className="h-3.5 w-3.5" aria-hidden="true" />
                  上传后先预览，确认无误再写入账本
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                  同一批文件可随时清空重选
                </span>
              </div>
            ) : (
              <div className="space-y-4">
                {ws.isRefreshing && (
                  <div className="flex items-center gap-2 text-xs text-ink-3" role="status" aria-live="polite">
                    <Spinner size="xs" />
                    正在重新计算预览…
                  </div>
                )}

                {showFirstLoad && <PreviewSkeleton fileCount={ws.files.length} />}

                {preview && !ws.previewError && (
                  <div
                    className={cn(
                      'space-y-4 transition-opacity duration-150',
                      ws.isRefreshing && 'opacity-75',
                    )}
                    aria-busy={ws.isRefreshing || undefined}
                  >
                    <PreviewSummary
                      preview={preview}
                      fileCount={preview.files.length}
                      warnings={summaryWarnings}
                      fresh={ws.previewFresh}
                    />

                    {preview.files.length > 0 && (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="micro-label">文件明细 · {preview.files.length}</span>
                          <span className="text-[11px] text-ink-3">
                            识别结果按表头判定；每个文件的错误、警告与按日预览如下
                          </span>
                        </div>
                        {preview.files.map((file, index) => (
                          <PreviewFileCard
                            key={`${file.fileName}-${index}`}
                            file={file}
                            accounts={accounts}
                            newAccountOptions={newAccountOptions}
                            assignment={ws.performanceAssignments[file.fileName]}
                            onAssign={ws.setPerformanceAssignment}
                          />
                        ))}
                      </div>
                    )}

                    <ExternalAccountsPanel
                      externalAccounts={preview.externalAccounts}
                      resolutions={ws.resolutions}
                      firms={firms}
                      accountTypes={accountTypes}
                      accounts={accounts}
                      onSetResolution={ws.setResolution}
                    />

                    <UnknownCashTypesPanel
                      types={ws.unknownCashTypes}
                      mappings={ws.typeMappings}
                      onChange={ws.setTypeMapping}
                    />

                    <CommitBar
                      preview={preview}
                      canCommit={ws.canCommit}
                      committing={ws.committing}
                      refreshing={ws.previewLoading}
                      commitError={ws.commitError}
                      onCommit={() => void ws.commit()}
                      onClear={ws.clearFiles}
                    />
                  </div>
                )}

                {ws.previewError && (
                  <div className="space-y-3">
                    {ws.commitError && (
                      <InlineError title="导入未完成" message={ws.commitError} compact />
                    )}
                    <InlineError
                      title="预览生成失败"
                      message={ws.previewError}
                      onRetry={ws.retryPreview}
                    />
                  </div>
                )}

                {!preview && !ws.previewError && !showFirstLoad && (
                  <InlineError
                    title="预览尚未生成"
                    message="没有拿到预览结果，请重试以重新校验当前文件。"
                    onRetry={ws.retryPreview}
                  />
                )}
              </div>
            )}
          </div>
        </Panel>

        <ImportHistory
          groups={ws.history}
          loading={ws.historyLoading}
          error={ws.historyError}
          reload={ws.reloadHistory}
          rollingBackId={ws.rollingBackId}
          onRollback={ws.rollback}
        />
      </div>
    </div>
  );
}
