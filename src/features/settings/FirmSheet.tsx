import { useState, type FormEvent } from 'react';
import { Check, Info } from 'lucide-react';
import { Button, InlineError, Input, PercentInput, Sheet, Textarea } from '@/components/ui';
import { api } from '@/lib/api';
import { formatSplitRate } from '@/lib/format';
import { LEDGER_INVALIDATION, useApiMutation } from '@/lib/query';
import type { Firm, SaveFirmInput } from '@/lib/types';

export interface FirmSheetProps {
  open: boolean;
  /** null = create a new firm; otherwise edit this firm. */
  firm: Firm | null;
  onClose: () => void;
  onSaved: (firm: Firm, mode: 'create' | 'edit') => void;
}

export function FirmSheet({ open, firm, onClose, onSaved }: FirmSheetProps) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      width="md"
      title={firm ? '编辑机构' : '新建机构'}
      description={
        firm
          ? '修改机构名称、默认分成比例或备注；已有账号不会自动改变，除非执行同步。'
          : '机构是账号与账号类型的归属主体，默认分成用于之后新建的账号与账号类型。'
      }
    >
      <FirmForm key={firm?.id ?? 'new'} firm={firm} onClose={onClose} onSaved={onSaved} />
    </Sheet>
  );
}

interface FirmFormProps {
  firm: Firm | null;
  onClose: () => void;
  onSaved: (firm: Firm, mode: 'create' | 'edit') => void;
}

interface FieldErrors {
  name?: string;
  defaultSplitBps?: string;
}

function FirmForm({ firm, onClose, onSaved }: FirmFormProps) {
  const [name, setName] = useState(firm?.name ?? '');
  const [splitBps, setSplitBps] = useState<number | null>(firm?.defaultSplitBps ?? 9000);
  const [notes, setNotes] = useState(firm?.notes ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const save = useApiMutation<SaveFirmInput, Firm>((input) => api.saveFirm(input));
  const isEdit = Boolean(firm);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next: FieldErrors = {};
    const trimmedName = name.trim();
    if (!trimmedName) next.name = '请填写机构名称';
    else if (trimmedName.length > 60) next.name = '机构名称不能超过 60 个字符';
    if (splitBps === null) next.defaultSplitBps = '请输入默认分成比例（0 ~ 100）';
    else if (!Number.isInteger(splitBps) || splitBps < 0 || splitBps > 10000) {
      next.defaultSplitBps = '分成比例必须在 0% 到 100% 之间';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitError(null);
    const saved = await save.mutate(
      {
        id: firm?.id ?? null,
        name: trimmedName,
        defaultSplitBps: splitBps as number,
        notes: notes.trim(),
      },
      {
        invalidate: LEDGER_INVALIDATION,
        onError: (message) => setSubmitError(message),
      },
    );
    if (saved) onSaved(saved, isEdit ? 'edit' : 'create');
  };

  return (
    <form id="firm-form" noValidate onSubmit={handleSubmit} className="flex min-h-full flex-col">
      <div className="flex-1 space-y-4">
        {submitError && <InlineError compact message={submitError} />}

        <Input
          label="机构名称"
          required
          value={name}
          onValueChange={(value) => {
            setName(value);
            if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
            if (submitError) setSubmitError(null);
          }}
          placeholder="例如：Apex Trader Funding"
          maxLength={60}
          error={errors.name}
          autoComplete="off"
        />

        <PercentInput
          label="默认分成比例"
          required
          value={splitBps}
          onChange={(value) => {
            setSplitBps(value);
            if (errors.defaultSplitBps) setErrors((prev) => ({ ...prev, defaultSplitBps: undefined }));
            if (submitError) setSubmitError(null);
          }}
          presets={[8000, 8500, 9000, 10000]}
          placeholder="90"
          hint={
            splitBps !== null
              ? `交易者分成 ${formatSplitRate(splitBps)}：盈利日按 ${formatSplitRate(splitBps)} 计入，亏损日同比例折算。`
              : '填写 0 ~ 100 之间的百分比。'
          }
          error={errors.defaultSplitBps}
        />

        <Textarea
          label="备注（可选）"
          rows={3}
          value={notes}
          onValueChange={setNotes}
          maxLength={300}
          placeholder="例如：出金周期、规则要点或联系渠道"
          hint={`${notes.length}/300`}
        />

        <div className="flex items-start gap-2.5 rounded-md border border-line bg-surface-2/45 px-3.5 py-3 text-xs leading-relaxed text-ink-2">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0 space-y-1">
            <p>
              <span className="font-medium text-ink">默认分成的作用：</span>
              之后新建的账号（未设置自定义分成）与账号类型（未单独覆盖分成）会使用该比例。
            </p>
            <p className="text-ink-3">
              已有账号保留各自已生效的历史比例，不会随这里修改；如需让现有账号采用新默认值，请在设置页执行「同步默认分成到现有账号」。
            </p>
          </div>
        </div>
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
          {isEdit ? '保存修改' : '创建机构'}
        </Button>
      </div>
    </form>
  );
}
