/**
 * File: src/features/import/useImportWorkspace.ts
 * Summary: State + API orchestration for the Tradovate import workspace (files, resolutions,
 *          debounced preview with out-of-order guard, commit receipt, history, rollback).
 * Last modified: 2026-12-21
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { invalidateQueries, LEDGER_INVALIDATION, useApiQuery } from '@/lib/query';
import { useToast, type ToastApi } from '@/components/ui';
import type {
  CashEventKind,
  Firm,
  ImportCommitResponse,
  ImportPreviewResponse,
  ImportRequest,
  ImportUnknownCashType,
} from '@/lib/types';
import {
  buildImportRequest,
  type LocalUploadFile,
  type ResolutionDraft,
  type ResolutionDrafts,
} from './importTypes';

export interface CommitReceiptState {
  result: ImportCommitResponse;
  at: string;
}

/** Toast API when a ToastProvider is mounted; safe no-op fallback otherwise. */
function useSafeToast(): ToastApi | null {
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return useToast();
  } catch {
    return null;
  }
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

let fileKeySeq = 0;

export function useImportWorkspace() {
  const toast = useSafeToast();
  const notify = useMemo(
    () => ({
      success(title: string, description?: string) {
        toast?.success(title, description ? { description } : undefined);
      },
      error(title: string, description?: string) {
        toast?.error(title, description ? { description } : undefined);
      },
      warning(title: string, description?: string) {
        toast?.warning(title, description ? { description } : undefined);
      },
      info(title: string, description?: string) {
        toast?.info(title, description ? { description } : undefined);
      },
    }),
    [toast],
  );

  const [files, setFiles] = useState<LocalUploadFile[]>([]);
  const filesRef = useRef<LocalUploadFile[]>([]);
  filesRef.current = files;

  const [resolutions, setResolutionsState] = useState<ResolutionDrafts>({});
  const [performanceAssignments, setPerformanceAssignments] = useState<Record<string, string>>({});
  const [typeMappings, setTypeMappings] = useState<Record<string, CashEventKind>>({});
  const [seenUnknownTypes, setSeenUnknownTypes] = useState<ImportUnknownCashType[]>([]);

  const [readingFiles, setReadingFiles] = useState(false);
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);

  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<CommitReceiptState | null>(null);
  const [rollingBackId, setRollingBackId] = useState<string | null>(null);

  const bootstrapQuery = useApiQuery('bootstrap', () => api.getBootstrap());
  const importsQuery = useApiQuery('imports', () => api.listImports());

  const request = useMemo<ImportRequest>(
    () => buildImportRequest(files, resolutions, performanceAssignments, typeMappings),
    [files, resolutions, performanceAssignments, typeMappings],
  );
  const requestKey = useMemo(
    () => (files.length > 0 ? JSON.stringify(request) : ''),
    [request, files.length],
  );
  const keyRef = useRef(requestKey);
  keyRef.current = requestKey;
  const seqRef = useRef(0);

  /* ---------------- Preview (debounced + out-of-order guard) ---------------- */

  useEffect(() => {
    if (files.length === 0) {
      seqRef.current += 1;
      setPreview(null);
      setPreviewKey(null);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    const seq = ++seqRef.current;
    const capturedKey = requestKey;
    setPreviewLoading(true);
    setPreviewError(null);

    const timer = window.setTimeout(() => {
      api
        .previewImport(request)
        .then((res) => {
          if (seq !== seqRef.current || keyRef.current !== capturedKey) return;
          setPreview(res);
          setPreviewKey(capturedKey);
          setPreviewLoading(false);

          // Keep unknown types visible after they are mapped (the backend only reports unmapped ones).
          setSeenUnknownTypes((prev) => {
            if (res.unknownCashTypes.length === 0) return prev;
            const known = new Set(prev.map((u) => u.rawType));
            const fresh = res.unknownCashTypes.filter((u) => !known.has(u.rawType));
            if (fresh.length === 0) return prev;
            return [...prev, ...fresh].sort((a, b) => b.count - a.count || a.rawType.localeCompare(b.rawType));
          });

          // Drop resolutions for external accounts that no longer appear in the preview.
          const validExt = new Set(res.externalAccounts.map((a) => a.externalId));
          setResolutionsState((prev) => {
            const keys = Object.keys(prev);
            const kept = keys.filter((k) => validExt.has(k));
            if (kept.length === keys.length) return prev;
            const next: ResolutionDrafts = {};
            for (const k of kept) next[k] = prev[k];
            return next;
          });
        })
        .catch((err: unknown) => {
          if (seq !== seqRef.current || keyRef.current !== capturedKey) return;
          setPreviewError(errorMessage(err, '预览失败，请检查文件后重试'));
          setPreviewKey(null);
          setPreviewLoading(false);
        });
    }, 180);

    return () => window.clearTimeout(timer);
    // requestKey encodes every input that affects the preview request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey, previewNonce, files.length]);

  /* ---------------- File handlers ---------------- */

  const addFiles = useCallback(
    async (incoming: File[]) => {
      if (incoming.length === 0) return;
      const csvFiles = incoming.filter((f) => f.name.toLowerCase().endsWith('.csv'));
      const rejected = incoming.filter((f) => !f.name.toLowerCase().endsWith('.csv'));
      if (rejected.length > 0) {
        notify.warning(
          `已忽略 ${rejected.length} 个非 CSV 文件`,
          `仅支持 .csv：${rejected
            .slice(0, 3)
            .map((f) => f.name)
            .join('、')}${rejected.length > 3 ? ' 等' : ''}`,
        );
      }
      if (csvFiles.length === 0) return;

      setReadingFiles(true);
      try {
        const read = await Promise.all(
          csvFiles.map(async (file) => {
            const content = await file.text();
            return { fileName: file.name, content, size: file.size };
          }),
        );
        const current = filesRef.current;
        const fresh: LocalUploadFile[] = [];
        const duplicates: string[] = [];
        for (const item of read) {
          const already =
            current.some((f) => f.fileName === item.fileName && f.content === item.content) ||
            fresh.some((f) => f.fileName === item.fileName && f.content === item.content);
          if (already) {
            duplicates.push(item.fileName);
            continue;
          }
          fileKeySeq += 1;
          fresh.push({ ...item, key: `f${fileKeySeq}-${item.fileName}` });
        }
        if (fresh.length > 0) {
          const next = [...current, ...fresh];
          filesRef.current = next;
          setFiles(next);
          setReceipt(null);
          setCommitError(null);
          setSeenUnknownTypes([]);
          setPreviewLoading(true);
        }
        if (duplicates.length > 0) {
          notify.info('已忽略重复选择的文件', duplicates.join('、'));
        }
      } catch (err) {
        notify.error('读取文件失败', errorMessage(err, '无法读取所选文件，请重试'));
      } finally {
        setReadingFiles(false);
      }
    },
    [notify],
  );

  const removeFile = useCallback((key: string) => {
    const current = filesRef.current;
    const next = current.filter((f) => f.key !== key);
    if (next.length === current.length) return;
    filesRef.current = next;
    setFiles(next);
    setReceipt(null);
    setCommitError(null);
    setSeenUnknownTypes([]);
    const names = new Set(next.map((f) => f.fileName));
    setPerformanceAssignments((prev) => {
      const keys = Object.keys(prev);
      const kept = keys.filter((k) => names.has(k));
      if (kept.length === keys.length) return prev;
      const out: Record<string, string> = {};
      for (const k of kept) out[k] = prev[k];
      return out;
    });
  }, []);

  /** Reset files, preview and drafts; optionally keep the success receipt visible. */
  const resetWorkspace = useCallback((clearReceipt: boolean) => {
    filesRef.current = [];
    seqRef.current += 1;
    setFiles([]);
    setResolutionsState({});
    setPerformanceAssignments({});
    setTypeMappings({});
    setSeenUnknownTypes([]);
    setPreview(null);
    setPreviewKey(null);
    setPreviewLoading(false);
    setPreviewError(null);
    setCommitError(null);
    if (clearReceipt) setReceipt(null);
  }, []);

  const clearFiles = useCallback(() => resetWorkspace(true), [resetWorkspace]);

  /**
   * Called after the in-page "新建机构" sheet saves: patch bootstrap immediately so
   * selects see the firm, then bind it to any create resolution that had no firm yet.
   */
  const setBootstrapData = bootstrapQuery.setData;
  const bootstrapDataRef = useRef(bootstrapQuery.data);
  bootstrapDataRef.current = bootstrapQuery.data;
  const applyCreatedFirm = useCallback(
    (firm: Firm) => {
      const currentBootstrap = bootstrapDataRef.current;
      if (currentBootstrap) {
        setBootstrapData((prev) => {
          const base = prev ?? currentBootstrap;
          return { ...base, firms: [...base.firms.filter((f) => f.id !== firm.id), firm] };
        });
      }
      setResolutionsState((prev) => {
        let changed = false;
        const next: ResolutionDrafts = { ...prev };
        for (const [externalId, draft] of Object.entries(prev)) {
          if (draft.mode === 'create' && draft.create && !draft.create.firmId) {
            next[externalId] = { ...draft, create: { ...draft.create, firmId: firm.id } };
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      setCommitError(null);
    },
    [setBootstrapData],
  );

  /* ---------------- Resolution / assignment / mapping handlers ---------------- */

  const setResolution = useCallback((externalId: string, draft: ResolutionDraft | undefined) => {
    setResolutionsState((prev) => {
      if (!draft) {
        if (!(externalId in prev)) return prev;
        const next = { ...prev };
        delete next[externalId];
        return next;
      }
      return { ...prev, [externalId]: draft };
    });
    if (draft?.mode !== 'create') {
      const refValue = `new:${externalId}`;
      setPerformanceAssignments((prev) => {
        let changed = false;
        const next: Record<string, string> = {};
        for (const [fileName, target] of Object.entries(prev)) {
          if (target === refValue) changed = true;
          else next[fileName] = target;
        }
        return changed ? next : prev;
      });
    }
    setCommitError(null);
  }, []);

  const setPerformanceAssignment = useCallback((fileName: string, target: string) => {
    setPerformanceAssignments((prev) => {
      if (!target) {
        if (!(fileName in prev)) return prev;
        const next = { ...prev };
        delete next[fileName];
        return next;
      }
      return { ...prev, [fileName]: target };
    });
    setCommitError(null);
  }, []);

  const setTypeMapping = useCallback((rawType: string, kind: CashEventKind | '') => {
    setTypeMappings((prev) => {
      if (!kind) {
        if (!(rawType in prev)) return prev;
        const next = { ...prev };
        delete next[rawType];
        return next;
      }
      return { ...prev, [rawType]: kind };
    });
    setCommitError(null);
  }, []);

  const retryPreview = useCallback(() => {
    setPreviewNonce((n) => n + 1);
  }, []);

  /* ---------------- Commit ---------------- */

  const previewFresh = Boolean(
    preview && previewKey === requestKey && !previewLoading && !previewError,
  );
  const canCommit = Boolean(preview?.canCommit && previewFresh && !committing && files.length > 0);

  const commit = useCallback(async (): Promise<void> => {
    if (!preview || !preview.canCommit || previewKey !== requestKey || previewLoading || committing) return;
    setCommitting(true);
    setCommitError(null);
    try {
      const result = await api.commitImport(request);
      setReceipt({ result, at: result.files[0]?.importedAt ?? new Date().toISOString() });
      // The committed files are now in the ledger: clear the workspace immediately so the
      // success receipt is the focus and no duplicate/"blocked" preview lingers below it.
      resetWorkspace(false);
      invalidateQueries(LEDGER_INVALIDATION);
      notify.success(
        '导入完成',
        `新增 ${result.newCashEvents} 条资金流水、${result.newTrades} 笔交易${
          result.accountsCreated.length > 0 ? `，新建 ${result.accountsCreated.length} 个账号` : ''
        }。`,
      );
    } catch (err) {
      const message = errorMessage(err, '导入失败，请重试');
      setCommitError(message);
      notify.error('导入未完成', message);
    } finally {
      setCommitting(false);
    }
  }, [preview, previewKey, requestKey, previewLoading, committing, request, notify, resetWorkspace]);

  /* ---------------- Rollback ---------------- */

  const rollback = useCallback(
    async (groupId: string): Promise<boolean> => {
      setRollingBackId(groupId);
      try {
        const res = await api.rollbackImport(groupId);
        invalidateQueries(LEDGER_INVALIDATION);
        notify.success(
          '已撤销本次导入',
          `移除了 ${res.removedCashEvents} 条资金流水与 ${res.removedTrades} 笔交易；账号与成本记录保留。`,
        );
        setReceipt((prev) => (prev && prev.result.groupId === groupId ? null : prev));
        setPreviewNonce((n) => n + 1);
        return true;
      } catch (err) {
        notify.error('撤销失败', errorMessage(err, '无法撤销本次导入，请重试'));
        return false;
      } finally {
        setRollingBackId(null);
      }
    },
    [notify],
  );

  return {
    // data
    bootstrap: bootstrapQuery.data,
    bootstrapLoading: bootstrapQuery.loading,
    bootstrapError: bootstrapQuery.error,
    reloadBootstrap: bootstrapQuery.reload,
    history: importsQuery.data ?? [],
    historyLoading: importsQuery.loading,
    historyError: importsQuery.error,
    reloadHistory: importsQuery.reload,
    // workspace state
    files,
    readingFiles,
    resolutions,
    performanceAssignments,
    typeMappings,
    unknownCashTypes: seenUnknownTypes,
    preview,
    previewLoading,
    previewError,
    previewFresh,
    isRefreshing: files.length > 0 && previewLoading && Boolean(preview),
    canCommit,
    committing,
    commitError,
    receipt,
    rollingBackId,
    // actions
    addFiles,
    removeFile,
    clearFiles,
    applyCreatedFirm,
    setResolution,
    setPerformanceAssignment,
    setTypeMapping,
    retryPreview,
    commit,
    rollback,
  };
}

export type ImportWorkspace = ReturnType<typeof useImportWorkspace>;
