/**
 * File: src/features/import/ExternalAccountsPanel.tsx
 * Summary: Resolution editor for Tradovate external accounts found in Cash History files
 *          (link existing account / create new account inline / skip).
 * Last modified: 2026-12-21
 */
import { Link } from 'react-router-dom';
import { Building2, Link2, Plus, RotateCcw, SkipForward } from 'lucide-react';
import { Badge, Button, DateInput, Input, MoneyInput, Panel, PercentInput, SegmentedControl, Select } from '@/components/ui';
import { cn, formatSplitRate } from '@/lib/format';
import {
  ACCOUNT_STATUS_DESCRIPTIONS,
  ACCOUNT_STATUS_LABELS,
  ACCOUNT_STATUS_ORDER,
  type AccountBasic,
  type AccountStatus,
  type AccountType,
  type Firm,
  type ImportExternalAccount,
} from '@/lib/types';
import { formatPeriod, type CreateAccountDraft, type ResolutionDraft, type ResolutionDrafts, type ResolutionMode } from './importTypes';

export interface ExternalAccountsPanelProps {
  externalAccounts: ImportExternalAccount[];
  resolutions: ResolutionDrafts;
  firms: Firm[];
  accountTypes: AccountType[];
  accounts: AccountBasic[];
  onSetResolution: (externalId: string, draft: ResolutionDraft | undefined) => void;
  /** Open the in-page "新建机构" sheet without leaving the import workspace. */
  onCreateFirm: () => void;
}

function defaultCreateDraft(ext: ImportExternalAccount, firms: Firm[]): CreateAccountDraft {
  return {
    name: ext.suggestedName,
    firmId: firms[0]?.id ?? '',
    accountTypeId: '',
    sizeCents: null,
    initialSplitBps: null,
    openedOn: '',
    status: 'funded',
  };
}

function isResolved(ext: ImportExternalAccount, draft: ResolutionDraft | undefined): boolean {
  if (!draft) return Boolean(ext.existingAccountId);
  if (draft.mode === 'existing') return Boolean(draft.existingAccountId);
  if (draft.mode === 'create') {
    const c = draft.create;
    return Boolean(c && c.name.trim() && c.firmId && c.sizeCents && c.sizeCents > 0);
  }
  return true;
}

export function ExternalAccountsPanel({
  externalAccounts,
  resolutions,
  firms,
  accountTypes,
  accounts,
  onSetResolution,
  onCreateFirm,
}: ExternalAccountsPanelProps) {
  if (externalAccounts.length === 0) return null;
  const unresolvedCount = externalAccounts.filter((ext) => !isResolved(ext, resolutions[ext.externalId])).length;

  return (
    <Panel
      padding="none"
      eyebrow="EXTERNAL ACCOUNTS"
      title="Tradovate 外部账号归属"
      subtitle="Cash History 的 Account 列；每个外部账号需要关联已有账号、新建账号或跳过，变更会立即更新预览。"
      actions={
        unresolvedCount > 0 ? (
          <Badge tone="warning" dot>
            {unresolvedCount} 个待归属
          </Badge>
        ) : (
          <Badge tone="profit" dot>
            全部已归属
          </Badge>
        )
      }
      data-testid="external-accounts-panel"
    >
      <div className="space-y-3 p-4 sm:p-5">
        {externalAccounts.map((ext) => {
          const draft = resolutions[ext.externalId];
          const hasAlias = Boolean(ext.existingAccountId);
          const showLinked = hasAlias && !draft;

          const updateCreate = (patch: Partial<CreateAccountDraft>) => {
            const base = draft?.create ?? defaultCreateDraft(ext, firms);
            onSetResolution(ext.externalId, {
              mode: 'create',
              existingAccountId: draft?.existingAccountId,
              create: { ...base, ...patch },
            });
          };

          const handleModeChange = (mode: ResolutionMode) => {
            if (mode === 'existing') {
              onSetResolution(ext.externalId, {
                mode: 'existing',
                existingAccountId: draft?.existingAccountId || ext.existingAccountId || '',
                create: draft?.create,
              });
            } else if (mode === 'create') {
              onSetResolution(ext.externalId, {
                mode: 'create',
                existingAccountId: draft?.existingAccountId,
                create: draft?.create ?? defaultCreateDraft(ext, firms),
              });
            } else {
              onSetResolution(ext.externalId, { mode: 'skip' });
            }
          };

          const create = draft?.create ?? defaultCreateDraft(ext, firms);
          const firmTypes = accountTypes.filter((t) => t.firmId === create.firmId);
          const noFirms = firms.length === 0;

          return (
            <div
              key={ext.externalId}
              data-testid={`external-account-${ext.externalId}`}
              className={cn(
                'rounded-lg border transition-terminal',
                showLinked
                  ? 'border-line bg-surface-1/70'
                  : !isResolved(ext, draft)
                    ? 'border-warning-line/80 bg-surface-2/40'
                    : 'border-line-strong bg-surface-2/40',
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[13px] font-medium break-all text-ink">{ext.externalId}</span>
                    {showLinked ? (
                      <Badge tone="profit" size="sm" dot>
                        已关联
                      </Badge>
                    ) : !draft ? (
                      <Badge tone="warning" size="sm" dot>
                        未归属
                      </Badge>
                    ) : draft.mode === 'create' ? (
                      <Badge tone="accent" size="sm" dot>
                        将新建账号
                      </Badge>
                    ) : draft.mode === 'skip' ? (
                      <Badge tone="neutral" size="sm" dot>
                        将跳过
                      </Badge>
                    ) : null}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-ink-3">
                    <span>Tradovate 账号 ID</span>
                    <span>
                      <span className="font-mono text-ink-2 tabular-nums">{ext.rowCount}</span> 行
                    </span>
                    <span>
                      期间 <span className="font-mono tabular-nums">{formatPeriod(ext.periodStart, ext.periodEnd)}</span>
                    </span>
                    <span className="font-mono">{ext.currency}</span>
                    {!showLinked && !draft && (
                      <span>
                        建议名称 <span className="text-ink-2">{ext.suggestedName}</span>
                      </span>
                    )}
                  </div>
                </div>

                {showLinked && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-ink">
                      <Link2 className="h-3.5 w-3.5 text-profit" aria-hidden="true" />
                      {ext.existingAccountName}
                    </span>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() =>
                        onSetResolution(ext.externalId, {
                          mode: 'existing',
                          existingAccountId: ext.existingAccountId ?? '',
                        })
                      }
                    >
                      更改
                    </Button>
                  </div>
                )}
              </div>

              {!showLinked && (
                <div className="space-y-3 border-t border-line px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <SegmentedControl<ResolutionMode>
                      size="sm"
                      ariaLabel={`${ext.externalId} 的归属方式`}
                      value={(draft?.mode ?? '') as ResolutionMode}
                      onChange={handleModeChange}
                      options={[
                        { value: 'existing', label: '关联已有账号', icon: <Link2 className="h-3.5 w-3.5" aria-hidden="true" /> },
                        { value: 'create', label: '新建账号', icon: <Plus className="h-3.5 w-3.5" aria-hidden="true" /> },
                        { value: 'skip', label: '跳过', icon: <SkipForward className="h-3.5 w-3.5" aria-hidden="true" /> },
                      ]}
                    />
                    {hasAlias && draft && (
                      <Button
                        variant="ghost"
                        size="xs"
                        icon={<RotateCcw className="h-3 w-3" />}
                        onClick={() => onSetResolution(ext.externalId, undefined)}
                      >
                        恢复为已关联（{ext.existingAccountName}）
                      </Button>
                    )}
                  </div>

                  {!draft && (
                    <p className="text-xs leading-relaxed text-ink-3">
                      请选择处理方式：关联到已有账号、在提交时新建账号，或跳过该账号的全部流水。
                    </p>
                  )}

                  {draft?.mode === 'existing' && (
                    <div className="max-w-xl space-y-2">
                      {accounts.length > 0 ? (
                        <Select
                          size="sm"
                          label="关联到已有账号"
                          required
                          placeholder="选择已有账号…"
                          value={draft.existingAccountId ?? ''}
                          onValueChange={(value) =>
                            onSetResolution(ext.externalId, { ...draft, existingAccountId: value })
                          }
                          options={accounts.map((a) => ({
                            value: a.id,
                            label: `${a.name} · ${a.firmName}`,
                          }))}
                          hint="该 Tradovate 账号的流水与交易会写入所选账号，并记住此关联。"
                        />
                      ) : (
                        <div className="rounded-md border border-line bg-surface-1/70 px-3 py-2.5 text-xs leading-relaxed text-ink-2">
                          当前还没有可关联的已有账号。
                          <Link
                            to="/accounts?new=1"
                            className="ml-1 font-medium text-accent underline-offset-2 hover:underline"
                          >
                            前往新建账号
                          </Link>
                          ，或改为「新建账号」随本次导入一并创建。
                        </div>
                      )}
                    </div>
                  )}

                  {draft?.mode === 'create' && (
                    <div className="space-y-3">
                      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        <Input
                          size="sm"
                          label="账号名称"
                          required
                          value={create.name}
                          placeholder="例如 Apex 50K"
                          onValueChange={(value) => updateCreate({ name: value })}
                          error={!create.name.trim() ? '请填写账号名称' : undefined}
                        />
                        <Select
                          size="sm"
                          label="所属机构"
                          required
                          placeholder={noFirms ? '暂无机构' : '选择机构'}
                          value={create.firmId}
                          disabled={noFirms}
                          onValueChange={(value) => updateCreate({ firmId: value, accountTypeId: '' })}
                          options={firms.map((f) => ({ value: f.id, label: f.name }))}
                          error={noFirms ? '请先创建机构' : !create.firmId ? '请选择机构' : undefined}
                        />
                        <Select
                          size="sm"
                          label="账号类型 / 计划（可选）"
                          placeholder="不指定（可选）"
                          value={create.accountTypeId}
                          disabled={!create.firmId || firmTypes.length === 0}
                          onValueChange={(value) => updateCreate({ accountTypeId: value })}
                          options={firmTypes.map((t) => ({
                            value: t.id,
                            label:
                              t.splitBps !== null
                                ? `${t.name} · ${formatSplitRate(t.splitBps)}`
                                : `${t.name} · 机构默认分成`,
                          }))}
                          hint={
                            !create.firmId
                              ? '先选择机构'
                              : firmTypes.length === 0
                                ? '该机构暂无账号类型'
                                : '留空则沿用机构默认分成'
                          }
                        />
                        <MoneyInput
                          size="sm"
                          label="账号规模"
                          required
                          allowZero={false}
                          placeholder="50000.00"
                          value={create.sizeCents}
                          onChange={(cents) => updateCreate({ sizeCents: cents })}
                          hint="名义规模（美元），提交前必填"
                        />
                        <PercentInput
                          size="sm"
                          label="初始分成（可选）"
                          placeholder="默认"
                          value={create.initialSplitBps}
                          onChange={(bps) => updateCreate({ initialSplitBps: bps })}
                          hint="留空沿用机构 / 计划默认分成"
                        />
                        <DateInput
                          size="sm"
                          label="开户日期（可选）"
                          value={create.openedOn}
                          onChange={(event) => updateCreate({ openedOn: event.target.value })}
                          hint="留空使用文件内最早交易日"
                        />
                        <Select
                          size="sm"
                          label="初始状态"
                          value={create.status}
                          onValueChange={(value) => updateCreate({ status: value as AccountStatus })}
                          options={ACCOUNT_STATUS_ORDER.map((status) => ({
                            value: status,
                            label: ACCOUNT_STATUS_LABELS[status],
                          }))}
                          hint={ACCOUNT_STATUS_DESCRIPTIONS[create.status]}
                        />
                      </div>

                      {noFirms && (
                        <div
                          role="status"
                          className="flex flex-col gap-2.5 rounded-md border border-warning-line bg-warning-soft/45 px-3 py-2.5 text-xs leading-relaxed text-ink-2 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-start gap-2">
                            <Building2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
                            <span>
                              新建账号前需要先有机构。可在本页直接创建，已选文件、预览与归属不会丢失；也可以选择「关联已有账号」。
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="xs"
                            icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                            onClick={onCreateFirm}
                            className="shrink-0 self-start sm:self-auto"
                          >
                            新建机构
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  {draft?.mode === 'skip' && (
                    <p className="text-xs leading-relaxed text-ink-3">
                      将跳过该 Tradovate 账号的全部 <span className="font-mono text-ink-2">{ext.rowCount}</span> 行资金流水；
                      不写入账本，也不创建账号或别名。依赖该账号的 Performance 文件需要另行指定目标账号。
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <p className="text-[11px] leading-relaxed text-ink-3">
          新建的账号会在提交导入时与流水一并创建，并自动写入 Tradovate 外部账号别名；已有关联可在提交后继续沿用。
        </p>
      </div>
    </Panel>
  );
}
