/**
 * File: src/features/import/importTypes.ts
 * Summary: Local state shapes and request-building helpers for the Tradovate import workspace.
 * Last modified: 2026-12-21
 */
import type {
  AccountStatus,
  CashEventKind,
  ExternalAccountResolution,
  ImportFileInput,
  ImportRequest,
  ReportType,
} from '@/lib/types';

/* ------------------------------------------------------------------ */
/* Local state shapes                                                  */
/* ------------------------------------------------------------------ */

export interface LocalUploadFile extends ImportFileInput {
  /** Stable local key so duplicate file names can coexist in the picker. */
  key: string;
  /** Byte size reported by the File object (for chips only). */
  size: number;
}

export type ResolutionMode = 'existing' | 'create' | 'skip';

/** Selectable mappings for unknown Cash Change Type values, in display order. */
export const CASH_KIND_MAPPING_ORDER: CashEventKind[] = [
  'other_fee',
  'other_income',
  'trade_pnl',
  'commission',
  'adjustment',
  'funding',
  'transfer',
  'ignore',
];

export interface CreateAccountDraft {
  name: string;
  firmId: string;
  /** '' = no plan / account type selected. */
  accountTypeId: string;
  sizeCents: number | null;
  initialSplitBps: number | null;
  /** '' = let the importer default to the earliest date in the file. */
  openedOn: string;
  status: AccountStatus;
}

export interface ResolutionDraft {
  mode: ResolutionMode;
  existingAccountId?: string;
  create?: CreateAccountDraft;
}

export type ResolutionDrafts = Record<string, ResolutionDraft>;

/* ------------------------------------------------------------------ */
/* Request building                                                    */
/* ------------------------------------------------------------------ */

export function draftToResolution(draft: ResolutionDraft | undefined): ExternalAccountResolution | null {
  if (!draft) return null;
  if (draft.mode === 'skip') return { mode: 'skip' };
  if (draft.mode === 'existing') {
    // An empty selection is sent as "no resolution" so the backend reports the account as unresolved.
    if (!draft.existingAccountId) return null;
    return { mode: 'existing', accountId: draft.existingAccountId };
  }
  const c = draft.create;
  if (!c) return null;
  return {
    mode: 'create',
    firmId: c.firmId,
    name: c.name,
    accountTypeId: c.accountTypeId || null,
    sizeCents: c.sizeCents ?? 0,
    initialSplitBps: c.initialSplitBps ?? null,
    openedOn: c.openedOn || null,
    status: c.status,
  };
}

export function buildImportRequest(
  files: LocalUploadFile[],
  resolutions: ResolutionDrafts,
  performanceAssignments: Record<string, string>,
  typeMappings: Record<string, CashEventKind>,
): ImportRequest {
  const res: Record<string, ExternalAccountResolution> = {};
  for (const [externalId, draft] of Object.entries(resolutions)) {
    const mapped = draftToResolution(draft);
    if (mapped) res[externalId] = mapped;
  }
  const assignments: Record<string, string> = {};
  for (const [fileName, target] of Object.entries(performanceAssignments)) {
    if (target) assignments[fileName] = target;
  }
  const mappings: Record<string, CashEventKind> = {};
  for (const [rawType, kind] of Object.entries(typeMappings)) {
    if (kind) mappings[rawType] = kind;
  }
  return {
    files: files.map(({ fileName, content }) => ({ fileName, content })),
    resolutions: res,
    performanceAssignments: assignments,
    typeMappings: mappings,
  };
}

/* ------------------------------------------------------------------ */
/* Presentation helpers                                                */
/* ------------------------------------------------------------------ */

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    return `${kb >= 100 ? Math.round(kb) : kb.toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatPeriod(start: string | null | undefined, end: string | null | undefined): string {
  if (!start && !end) return '期间未知';
  if (start && end) return start === end ? start : `${start} → ${end}`;
  return start ?? end ?? '期间未知';
}

export function signedToneClass(cents: number): string {
  if (cents > 0) return 'text-profit';
  if (cents < 0) return 'text-loss';
  return 'text-ink-2';
}

export function reportTypeLabel(reportType: ReportType | null | undefined): string {
  if (reportType === 'cash_history') return 'Cash History 资金流水';
  if (reportType === 'performance') return 'Performance 交易明细';
  return '未识别报表';
}

export function shortGroupId(groupId: string): string {
  if (groupId.length <= 12) return groupId;
  return `${groupId.slice(0, 6)}…${groupId.slice(-4)}`;
}

/** Backend + mock prefix their "no new rows" blocking reason with this phrase. */
export function isNoNewRowsReason(reason: string): boolean {
  return reason.includes('没有可导入的新记录');
}

/** True when the only thing blocking commit is that every row is duplicate / skipped. */
export function isNoNewRowsOnly(reasons: readonly string[]): boolean {
  return reasons.length > 0 && reasons.every(isNoNewRowsReason);
}
