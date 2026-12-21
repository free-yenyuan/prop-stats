import { useState, type FormEvent } from 'react';
import { ArrowRight, Info, RefreshCw } from 'lucide-react';
import {
  Badge,
  Button,
  DateInput,
  InlineError,
  Select,
  Sheet,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateCN, formatSplitRate, todayISO } from '@/lib/format';
import { invalidateQueries, useApiMutation } from '@/lib/query';
import type {
  AccountBasic,
  AccountType,
  Firm,
  SplitSource,
  SyncSplitDefaultsInput,
} from '@/lib/types';

export interface SyncSplitResult {
  updated: number;
  firmName: string;
  effectiveFrom: string;
}

export interface SyncSplitSheetProps {
  open: boolean;
  firms: Firm[];
  accountTypes: AccountType[];
  accounts: AccountBasic[];
  defaultFirmId?: string | null;
  onClose: () => void;
  onSynced: (result: SyncSplitResult) => void;
}

const SYNC_INVALIDATION = ['bootstrap', 'accounts', 'dashboard', 'account', 'cash'];
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function SyncSplitSheet({
  open,
  firms,
  accountTypes,
  accounts,
  defaultFirmId,
  onClose,
  onSynced,
}: SyncSplitSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="lg"
      title="同步默认分成到现有账号"
      description="为未使用「单账号自定义」的账号按生效日期追加一条新的分成比例记录；生效日期之前的历史仍按旧比例计算。"
    >
      <SyncForm
        key={defaultFirmId ?? 'sync'}
        firms={firms}
        accountTypes={accountTypes}
        accounts={accounts}
        defaultFirmId={defaultFirmId}
        onClose={onClose}
        onSynced={onSynced}
      />
    </Sheet>
  );
}

interface SyncFormProps {
  firms: Firm[];
  accountTypes: AccountType[];
  accounts: AccountBasic[];
  defaultFirmId?: string | null;
  onClose: () => void;
  onSynced: (result: SyncSplitResult) => void;
}

interface SyncErrors {
  firmId?: string;
  effectiveFrom?: string;
}

function SyncForm({ firms, accountTypes, accounts, defaultFirmId, onClose, onSynced }: SyncFormProps) {
  const initialFirmId =
    defaultFirmId && firms.some((firm) => firm.id === defaultFirmId)
      ? defaultFirmId
      : firms[0]?.id ?? '';

  const [firmId, setFirmId] = useState(initialFirmId);
  const [effectiveFrom, setEffectiveFrom] = useState(todayISO());
  const [errors, setErrors] = useState<SyncErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const sync = useApiMutation<SyncSplitDefaultsInput, { updated: number }>((input) =>
    api.syncSplitDefaults(input),
  );

  const firm = firms.find((item) => item.id === firmId);
  const firmAccounts = accounts
    .filter((account) => account.firmId === firmId)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));

  const previewRows = firmAccounts.map((account) => {
    const plan = account.accountTypeId
      ? accountTypes.find((type) => type.id === account.accountTypeId)
      : undefined;
    const hasPlanOverride = Boolean(plan && plan.splitBps !== null);
    const targetBps = hasPlanOverride ? (plan?.splitBps as number) : firm?.defaultSplitBps ?? 0;
    const targetSource: SplitSource = hasPlanOverride ? 'account_type' : 'firm_default';
    const isOverride = account.currentSplitSource === 'account_override';
    const unchanged =
      !isOverride &&
      account.currentSplitBps === targetBps &&
      account.currentSplitSource === targetSource;
    return {
      account,
      isOverride,
      unchanged,
      targetBps,
      targetLabel: hasPlanOverride ? `账号类型「${plan?.name}」` : '公司默认',
    };
  });

  const overrideCount = previewRows.filter((row) => row.isOverride).length;
  const pendingCount = previewRows.filter((row) => !row.isOverride && !row.unchanged).length;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: SyncErrors = {};
    if (!firmId || !firms.some((item) => item.id === firmId)) next.firmId = '请选择要同步的机构';
    if (!effectiveFrom || !ISO_DATE_RE.test(effectiveFrom)) next.effectiveFrom = '请选择生效日期';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitError(null);
    const result = await sync.mutate(
      { firmId, effectiveFrom },
      {
        invalidate: SYNC_INVALIDATION,
        onError: (message) => setSubmitError(message),
      },
    );
    if (result) {
      onSynced({
        updated: result.updated,
        firmName: firm?.name ?? '',
        effectiveFrom,
      });
    }
  };

  return (
    <form id="sync-split-form" noValidate onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {submitError && <InlineError compact message={submitError} />}

        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="选择机构"
            required
            value={firmId}
            onValueChange={(value) => {
              setFirmId(value);
              setErrors((prev) => ({ ...prev, firmId: undefined }));
              if (submitError) setSubmitError(null);
            }}
            placeholder="请选择机构"
            options={firms.map((item) => ({
              value: item.id,
              label: `${item.name}（${accounts.filter((a) => a.firmId === item.id).length} 个账号）`,
            }))}
            disabled={firms.length === 0}
            error={errors.firmId}
          />
          <DateInput
            label="生效日期"
            required
            value={effectiveFrom}
            onValueChange={(value) => {
              setEffectiveFrom(value);
              setErrors((prev) => ({ ...prev, effectiveFrom: undefined }));
              if (submitError) setSubmitError(null);
            }}
            hint="自该日期（含）起按新比例计算，此前的日期不受影响。"
            error={errors.effectiveFrom}
          />
        </div>

        <div className="flex items-start gap-2.5 rounded-lg border border-warning-line/55 bg-warning-soft/25 px-3.5 py-3 text-xs leading-relaxed text-ink-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p className="font-medium text-ink">确认同步</p>
            <p>
              将为{firm ? `「${firm.name}」` : '所选机构'}下未使用「单账号自定义」的账号写入自{' '}
              <span className="font-mono text-ink">{effectiveFrom ? formatDateCN(effectiveFrom) : '（生效日期）'}</span>{' '}
              起生效的新分成比例：账号类型有单独覆盖时按类型比例，否则按公司默认{' '}
              <span className="font-mono text-ink">
                {firm ? formatSplitRate(firm.defaultSplitBps) : '—'}
              </span>
              。
            </p>
            <p className="text-ink-3">
              若账号在该日期已有分成记录会被覆盖；使用「单账号自定义」的账号（{overrideCount} 个）保持不变。同步不会改写生效日期之前的历史盈亏。
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-surface-1">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
            <span className="micro-label">账号预览</span>
            <span className="text-[11.5px] text-ink-3">
              共 {firmAccounts.length} 个账号 ·{' '}
              <span className="font-mono text-ink-2">{pendingCount}</span> 个将写入新比例
              {overrideCount > 0 ? ` · ${overrideCount} 个自定义跳过` : ''}
            </span>
          </div>
          {firmAccounts.length === 0 ? (
            <p className="px-3.5 py-4 text-xs leading-relaxed text-ink-3">
              该机构下暂无账号。同步不会产生任何变更。
            </p>
          ) : (
            <ul className="max-h-[248px] divide-y divide-line-subtle overflow-y-auto">
              {previewRows.map(({ account, isOverride, unchanged, targetBps, targetLabel }) => (
                <li
                  key={account.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12.5px] text-ink">{account.name}</div>
                    <div className="mt-0.5 truncate text-[11px] text-ink-3">
                      {account.accountTypeName ?? '无账号类型'} · 当前{' '}
                      <span className="font-mono tabular-nums">{formatSplitRate(account.currentSplitBps)}</span>
                      {isOverride ? ' · 单账号自定义' : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {isOverride ? (
                      <Badge tone="neutral" size="sm">
                        不受影响
                      </Badge>
                    ) : unchanged ? (
                      <Badge tone="neutral" size="sm">
                        已一致
                      </Badge>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1.5 font-mono text-[12px] tabular-nums text-ink-2"
                        title={`目标：${targetLabel} ${formatSplitRate(targetBps)}`}
                      >
                        {formatSplitRate(account.currentSplitBps)}
                        <ArrowRight className="h-3 w-3 text-ink-4" aria-hidden="true" />
                        <span className="font-medium text-accent">{formatSplitRate(targetBps)}</span>
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-[11.5px] leading-relaxed text-ink-3">
          实际更新数量以保存结果为准：已与目标一致（比例与来源都相同）的账号以及「单账号自定义」账号不会被计入。
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={sync.loading}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={sync.loading}
          icon={<RefreshCw className="h-4 w-4" aria-hidden="true" />}
        >
          确认同步
        </Button>
      </div>
    </form>
  );
}
