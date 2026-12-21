/**
 * File: src/pages/ImportPage.tsx
 * Summary: Tradovate import workspace (#/import): upload + live preview, external account
 *          resolution, in-page firm creation, unknown cash type mapping, commit receipt,
 *          import history and rollback.
 * Last modified: 2026-12-21
 */
import { useId, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Info,
  ListChecks,
  Plus,
  Wallet,
} from 'lucide-react';
import { Badge, Button, InlineError, PageHeader, Panel, Spinner, useToast } from '@/components/ui';
import { cn } from '@/lib/format';
import { FirmSheet } from '@/features/settings/FirmSheet';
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

function RuleItem({
  index,
  icon,
  title,
  children,
}: {
  index: string;
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-start gap-3 bg-surface-1 px-4 py-3.5">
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
        <p className="mt-1 text-xs leading-relaxed text-ink-2">{children}</p>
      </div>
    </div>
  );
}

/** Collapsed-by-default rules disclosure so the dropzone stays near the top of the page. */
function ImportRules() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section
      aria-label="导入规则"
      className="overflow-hidden rounded-lg border border-line-subtle bg-surface-1/55"
      data-testid="import-rules"
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-terminal hover:bg-white/[0.03] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent"
      >
        <span className="inline-flex min-w-0 items-center gap-2 text-xs font-medium text-ink-2">
          <Info className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <span className="shrink-0">导入规则</span>
          <span className="hidden truncate font-normal text-ink-3 sm:inline">
            · 按表头识别两种报表 · Cash History 为权威账本 · 未知资金类型需映射
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-3">
          {open ? '收起' : '展开'}
          {open ? (
            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </span>
      </button>
      {open && (
        <div id={panelId} className="grid gap-px border-t border-line-subtle bg-line-subtle lg:grid-cols-3">
          <RuleItem index="01" icon={<FileSpreadsheet className="h-4 w-4" aria-hidden="true" />} title="接受两种 CSV 报表">
            按表头识别 <span className="text-ink">Performance</span>（交易明细）与{' '}
            <span className="text-ink">Cash History</span>（资金流水），不依赖文件名；支持一次拖入多个文件。
          </RuleItem>
          <RuleItem index="02" icon={<Wallet className="h-4 w-4" aria-hidden="true" />} title="Cash History 是权威账本">
            决定每日盈亏与账户余额；Performance 仅补充交易明细与对账，同一日期不会重复计入。余额链异常只提示、不阻止导入。
          </RuleItem>
          <RuleItem index="03" icon={<ListChecks className="h-4 w-4" aria-hidden="true" />} title="提交前核对归属与映射">
            为每个 Tradovate 外部账号指定归属（关联已有 / 新建 / 跳过）；未知的{' '}
            <span className="font-mono text-[11px] text-ink">Cash Change Type</span> 必须先映射归类，否则无法提交。
          </RuleItem>
        </div>
      )}
    </section>
  );
}

export default function ImportPage() {
  const ws = useImportWorkspace();
  const toast = useToast();
  const [firmSheetOpen, setFirmSheetOpen] = useState(false);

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
        subtitle="上传 Tradovate 的 Performance 与 Cash History CSV，核对归属与类型后写入账本。"
        badge={
          <Badge tone="accent" size="sm" dot>
            CSV
          </Badge>
        }
        meta={
          <>
            <span>按表头自动识别</span>
            <span className="text-ink-3" aria-hidden="true">
              /
            </span>
            <span>Cash History 为权威账本</span>
            <span className="text-ink-3" aria-hidden="true">
              /
            </span>
            <span>每次导入可整组撤销</span>
          </>
        }
        actions={
          <Link to="/cash" className={LINK_BUTTON_MD}>
            <Wallet className="h-4 w-4" aria-hidden="true" />
            查看资金流水
          </Link>
        }
      />

      <div className="space-y-4">
        <ImportRules />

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
                为 Tradovate 外部账号「新建账号」需要先有机构；可在此直接创建，已选文件、预览与归属都会保留。已有账号仍可直接关联。
              </div>
            </div>
            <Button
              variant="secondary"
              size="md"
              icon={<Plus className="h-4 w-4" aria-hidden="true" />}
              onClick={() => setFirmSheetOpen(true)}
              className="shrink-0 self-start sm:self-auto"
            >
              新建机构
            </Button>
          </div>
        )}

        {ws.receipt && (
          <CommitReceipt result={ws.receipt.result} at={ws.receipt.at} onContinue={ws.clearFiles} />
        )}

        <Panel
          padding="none"
          eyebrow="IMPORT WORKSPACE"
          title="上传与预览"
          subtitle="上传后自动识别并预览；归属或映射调整后会重新校验。"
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

            {hasFiles && (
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
                          <span className="text-xs text-ink-3">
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
                      onCreateFirm={() => setFirmSheetOpen(true)}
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

      <FirmSheet
        open={firmSheetOpen}
        firm={null}
        onClose={() => setFirmSheetOpen(false)}
        onSaved={(firm) => {
          const fillsPendingCreate = Object.values(ws.resolutions).some(
            (draft) => draft.mode === 'create' && draft.create && !draft.create.firmId,
          );
          ws.applyCreatedFirm(firm);
          setFirmSheetOpen(false);
          toast.success('机构已创建', {
            description: fillsPendingCreate
              ? `已自动选为「新建账号」的所属机构：${firm.name}`
              : `机构「${firm.name}」已可用于新建账号。`,
          });
        }}
      />
    </div>
  );
}
