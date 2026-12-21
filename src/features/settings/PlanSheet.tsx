import { useState, type FormEvent } from 'react';
import { Check, Info, Undo2 } from 'lucide-react';
import {
  Button,
  InlineError,
  Input,
  PercentInput,
  Select,
  Sheet,
} from '@/components/ui';
import { api } from '@/lib/api';
import { formatSplitRate } from '@/lib/format';
import { LEDGER_INVALIDATION, useApiMutation } from '@/lib/query';
import type { AccountType, Firm, SaveAccountTypeInput } from '@/lib/types';

export interface PlanSheetProps {
  open: boolean;
  /** null = create a new account type; otherwise edit this plan. */
  plan: AccountType | null;
  /** Preselected firm when creating from a firm group. */
  defaultFirmId: string | null;
  firms: Firm[];
  onClose: () => void;
  onSaved: (plan: AccountType, mode: 'create' | 'edit') => void;
}

export function PlanSheet({
  open,
  plan,
  defaultFirmId,
  firms,
  onClose,
  onSaved,
}: PlanSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="md"
      title={plan ? '编辑账号类型' : '新建账号类型'}
      description={
        plan
          ? '修改名称、分成覆盖或排序；留空分成表示跟随公司默认。'
          : '账号类型用于区分不同账户规格（如 Eval 50K、Funded 100K），可按类型覆盖分成比例。'
      }
    >
      <PlanForm
        key={plan?.id ?? `new:${defaultFirmId ?? ''}`}
        plan={plan}
        defaultFirmId={defaultFirmId}
        firms={firms}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Sheet>
  );
}

interface PlanFormProps {
  plan: AccountType | null;
  defaultFirmId: string | null;
  firms: Firm[];
  onClose: () => void;
  onSaved: (plan: AccountType, mode: 'create' | 'edit') => void;
}

interface FieldErrors {
  firmId?: string;
  name?: string;
  splitBps?: string;
  sortOrder?: string;
}

function PlanForm({ plan, defaultFirmId, firms, onClose, onSaved }: PlanFormProps) {
  const isEdit = Boolean(plan);
  const initialFirmId = (() => {
    if (plan?.firmId && firms.some((f) => f.id === plan.firmId)) return plan.firmId;
    if (defaultFirmId && firms.some((f) => f.id === defaultFirmId)) return defaultFirmId;
    return firms[0]?.id ?? '';
  })();

  const [firmId, setFirmId] = useState(initialFirmId);
  const [name, setName] = useState(plan?.name ?? '');
  const [splitBps, setSplitBps] = useState<number | null>(plan?.splitBps ?? null);
  const [sortOrderText, setSortOrderText] = useState(plan ? String(plan.sortOrder) : '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const save = useApiMutation<SaveAccountTypeInput, AccountType>((input) => api.saveAccountType(input));
  const selectedFirm = firms.find((firm) => firm.id === firmId);

  const clearError = (key: keyof FieldErrors) => {
    setErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev));
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: FieldErrors = {};
    if (!firmId || !firms.some((firm) => firm.id === firmId)) next.firmId = '请选择所属机构';
    const trimmedName = name.trim();
    if (!trimmedName) next.name = '请填写账号类型名称';
    else if (trimmedName.length > 50) next.name = '名称不能超过 50 个字符';
    if (splitBps !== null && (!Number.isInteger(splitBps) || splitBps < 0 || splitBps > 10000)) {
      next.splitBps = '分成比例必须在 0% 到 100% 之间';
    }
    const trimmedSort = sortOrderText.trim();
    let sortOrder: number | undefined;
    if (trimmedSort) {
      if (!/^\d+$/.test(trimmedSort) || !Number.isSafeInteger(Number(trimmedSort))) {
        next.sortOrder = '排序须为非负整数（可留空）';
      } else {
        sortOrder = Number(trimmedSort);
      }
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitError(null);
    const input: SaveAccountTypeInput = {
      id: plan?.id ?? null,
      firmId,
      name: trimmedName,
      splitBps: splitBps ?? null,
      ...(sortOrder !== undefined ? { sortOrder } : {}),
    };
    const saved = await save.mutate(input, {
      invalidate: LEDGER_INVALIDATION,
      onError: (message) => setSubmitError(message),
    });
    if (saved) onSaved(saved, isEdit ? 'edit' : 'create');
  };

  return (
    <form id="plan-form" noValidate onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {submitError && <InlineError compact message={submitError} />}

        <Select
          label="所属机构"
          required
          value={firmId}
          onValueChange={(value) => {
            setFirmId(value);
            clearError('firmId');
          }}
          placeholder="请选择机构"
          options={firms.map((firm) => ({
            value: firm.id,
            label: `${firm.name}（默认 ${formatSplitRate(firm.defaultSplitBps)}）`,
          }))}
          disabled={isEdit || firms.length === 0}
          hint={
            isEdit
              ? '账号类型创建后不可更换所属机构。'
              : '该账号类型归属于所选机构，并显示在该机构分组下。'
          }
          error={errors.firmId}
        />

        <Input
          label="账号类型名称"
          required
          value={name}
          onValueChange={(value) => {
            setName(value);
            clearError('name');
          }}
          placeholder="例如：Funded 50K、Eval 100K"
          maxLength={50}
          error={errors.name}
          autoComplete="off"
        />

        <div className="space-y-2">
          <PercentInput
            label="分成比例（可选）"
            value={splitBps}
            onChange={(value) => {
              setSplitBps(value);
              clearError('splitBps');
            }}
            placeholder={
              selectedFirm ? String(Number((selectedFirm.defaultSplitBps / 100).toFixed(2))) : '跟随公司默认'
            }
            hint={
              splitBps === null
                ? selectedFirm
                  ? `留空 = 跟随公司默认 ${formatSplitRate(selectedFirm.defaultSplitBps)}（公司修改默认时随之变化）。`
                  : '留空 = 跟随公司默认。'
                : selectedFirm
                  ? `固定按 ${formatSplitRate(splitBps)} 覆盖公司默认 ${formatSplitRate(selectedFirm.defaultSplitBps)}。`
                  : `固定按 ${formatSplitRate(splitBps)} 分成。`
            }
            error={errors.splitBps}
          />
          {splitBps !== null && selectedFirm && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              icon={<Undo2 className="h-3 w-3" aria-hidden="true" />}
              onClick={() => {
                setSplitBps(null);
                clearError('splitBps');
              }}
            >
              留空，跟随公司默认 {formatSplitRate(selectedFirm.defaultSplitBps)}
            </Button>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-2/45 px-3.5 py-2.5">
          <span className="text-xs text-ink-3">当前生效规则</span>
          {splitBps === null ? (
            <span className="text-xs font-medium text-ink-2">
              跟随公司默认{' '}
              <span className="font-mono tabular-nums text-ink">
                {selectedFirm ? formatSplitRate(selectedFirm.defaultSplitBps) : '—'}
              </span>
            </span>
          ) : (
            <span className="text-xs font-medium text-accent">
              自定义覆盖 <span className="font-mono tabular-nums">{formatSplitRate(splitBps)}</span>
            </span>
          )}
        </div>

        <Input
          label="排序（可选）"
          value={sortOrderText}
          onValueChange={(value) => {
            setSortOrderText(value);
            clearError('sortOrder');
          }}
          inputMode="numeric"
          placeholder="留空自动排在末尾"
          hint="数字越小越靠前，仅影响列表展示顺序。"
          error={errors.sortOrder}
          autoComplete="off"
        />

        <p className="flex items-start gap-2 rounded-md border border-line-subtle bg-surface-2/30 px-3.5 py-2.5 text-[11.5px] leading-relaxed text-ink-3">
          <Info className="mt-0.5 h-3 w-3 shrink-0 text-ink-3" aria-hidden="true" />
          <span>
            修改账号类型的默认分成同样不会改写已有账号；已有账号需在「同步默认分成到现有账号」中按生效日期更新。
          </span>
        </p>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5 border-t border-line pt-4">
        <Button variant="ghost" onClick={onClose} disabled={save.loading}>
          取消
        </Button>
        <Button
          type="submit"
          variant="primary"
          loading={save.loading}
          icon={<Check className="h-4 w-4" aria-hidden="true" />}
        >
          {isEdit ? '保存修改' : '创建账号类型'}
        </Button>
      </div>
    </form>
  );
}
