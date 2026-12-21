import { invoke } from '@tauri-apps/api/core';
import type {
  AccountDetail,
  AccountSummary,
  AccountType,
  ApiClient,
  ApiCommand,
  BootstrapResponse,
  CashLedgerResponse,
  CostEntry,
  CreateAccountInput,
  DashboardRequest,
  DashboardResponse,
  Firm,
  ImportCommitResponse,
  ImportGroup,
  ImportPreviewResponse,
  ImportRequest,
  ManualPnlEntry,
  PayoutEntry,
  SaveAccountTypeInput,
  SaveCostInput,
  SaveFirmInput,
  SaveManualPnlInput,
  SavePayoutInput,
  SeedDemoResponse,
  SetAccountSplitInput,
  SetAccountStatusInput,
  SyncSplitDefaultsInput,
  UpdateAccountInput,
} from './types';
import { mockDispatch } from './mock';

export class ApiError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

export type ApiMode = 'tauri' | 'http' | 'mock';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getApiMode(): ApiMode {
  if (isTauriRuntime()) return 'tauri';
  const mode = import.meta.env.VITE_API_MODE;
  if (mode === 'http') return 'http';
  return 'mock';
}

/** The single low-level transport used by both the typed client and tests. */
export async function callCommand<T = unknown>(command: ApiCommand, args: unknown = {}): Promise<T> {
  const mode = getApiMode();
  try {
    if (mode === 'tauri') {
      return (await invoke('api_dispatch', { command, args: args ?? {} })) as T;
    }
    if (mode === 'http') {
      const res = await fetch(`/api/${command}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args ?? {}),
      });
      const text = await res.text();
      let payload: unknown = null;
      try {
        payload = text ? JSON.parse(text) : null;
      } catch {
        payload = text;
      }
      if (!res.ok) {
        const message =
          payload && typeof payload === 'object' && 'error' in payload && typeof (payload as { error: unknown }).error === 'string'
            ? (payload as { error: string }).error
            : `请求失败 (${res.status})`;
        throw new ApiError(message, String(res.status));
      }
      return payload as T;
    }
    return (await mockDispatch(command, args ?? {})) as T;
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '操作失败，请重试';
    throw new ApiError(message);
  }
}

/** Wait until the mock module and API client are ready. */
export const api: ApiClient = {
  getBootstrap: () => callCommand<BootstrapResponse>('get_bootstrap'),
  seedDemo: () => callCommand<SeedDemoResponse>('seed_demo'),
  getDashboard: (req: DashboardRequest = {}) => callCommand<DashboardResponse>('get_dashboard', req),
  listAccounts: () => callCommand<AccountSummary[]>('list_accounts'),
  getAccountDetail: (accountId: string) => callCommand<AccountDetail>('get_account_detail', { accountId }),
  saveFirm: (input: SaveFirmInput) => callCommand<Firm>('save_firm', input),
  deleteFirm: (id: string) => callCommand<{ ok: true }>('delete_firm', { id }),
  saveAccountType: (input: SaveAccountTypeInput) => callCommand<AccountType>('save_account_type', input),
  deleteAccountType: (id: string) => callCommand<{ ok: true }>('delete_account_type', { id }),
  createAccount: (input: CreateAccountInput) => callCommand<AccountSummary>('create_account', input),
  updateAccount: (input: UpdateAccountInput) => callCommand<AccountSummary>('update_account', input),
  setAccountStatus: (input: SetAccountStatusInput) => callCommand<AccountSummary>('set_account_status', input),
  setAccountSplit: (input: SetAccountSplitInput) => callCommand<AccountSummary>('set_account_split', input),
  syncSplitDefaults: (input: SyncSplitDefaultsInput) => callCommand<{ updated: number }>('sync_split_defaults', input),
  deleteAccount: (accountId: string) => callCommand<{ ok: true }>('delete_account', { accountId }),
  listCashLedger: () => callCommand<CashLedgerResponse>('list_cash_ledger'),
  saveCost: (input: SaveCostInput) => callCommand<CostEntry>('save_cost', input),
  deleteCost: (id: string) => callCommand<{ ok: true }>('delete_cost', { id }),
  savePayout: (input: SavePayoutInput) => callCommand<PayoutEntry>('save_payout', input),
  deletePayout: (id: string) => callCommand<{ ok: true }>('delete_payout', { id }),
  listManualPnl: (accountId?: string) =>
    callCommand<ManualPnlEntry[]>('list_manual_pnl', accountId ? { accountId } : {}),
  saveManualPnl: (input: SaveManualPnlInput) => callCommand<ManualPnlEntry>('save_manual_pnl', input),
  deleteManualPnl: (id: string) => callCommand<{ ok: true }>('delete_manual_pnl', { id }),
  previewImport: (req: ImportRequest) => callCommand<ImportPreviewResponse>('preview_import', req),
  commitImport: (req: ImportRequest) => callCommand<ImportCommitResponse>('commit_import', req),
  listImports: () => callCommand<ImportGroup[]>('list_imports'),
  rollbackImport: (groupId: string) =>
    callCommand<{ removedCashEvents: number; removedTrades: number }>('rollback_import', { groupId }),
};
