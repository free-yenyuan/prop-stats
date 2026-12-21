import { ConfirmDialog, useToast } from '@/components/ui';
import { api } from '@/lib/api';
import type { AccountSummary } from '@/lib/types';
import { LEDGER_INVALIDATION, invalidateQueries } from '@/lib/query';
import { errMessage } from './utils';

export interface DeleteAccountDialogProps {
  open: boolean;
  onClose: () => void;
  account: AccountSummary;
  onDeleted: () => void;
}

export function DeleteAccountDialog({ open, onClose, account, onDeleted }: DeleteAccountDialogProps) {
  const toast = useToast();

  const handleConfirm = async () => {
    try {
      await api.deleteAccount(account.id);
      invalidateQueries(LEDGER_INVALIDATION);
      toast.success('账号已删除', { description: account.name });
      onClose();
      onDeleted();
    } catch (err) {
      toast.error('删除账号失败', { description: errMessage(err) });
    }
  };

  return (
    <ConfirmDialog
      open={open}
      onClose={onClose}
      title="删除账号"
      description={
        <>
          确定要删除账号「<span className="font-medium text-ink">{account.name}</span>」吗？
        </>
      }
      consequences="此操作会级联永久删除该账号的全部成本、出金、手工收益，以及导入的现金流水与交易记录，且无法恢复。"
      confirmLabel="永久删除账号"
      cancelLabel="取消"
      tone="danger"
      onConfirm={handleConfirm}
    />
  );
}
