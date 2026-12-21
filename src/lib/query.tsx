import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Tiny shared data layer over `api`. Put every parameter that affects the
 * result into the key (e.g. `dashboard:${from ?? 'all'}:${to ?? 'all'}`).
 * `invalidateQueries(['accounts'])` drops matching cache entries and refetches
 * mounted queries whose key starts with one of the prefixes.
 */

const cache = new Map<string, unknown>();
type InvalidateListener = (prefixes: string[]) => void;
const listeners = new Set<InvalidateListener>();

export function getCachedQuery<T>(key: string): T | undefined {
  return cache.get(key) as T | undefined;
}

export function setCachedQuery<T>(key: string, value: T): void {
  cache.set(key, value);
}

export function invalidateQueries(prefixes?: string[] | true): void {
  const list = prefixes === true || prefixes === undefined ? null : prefixes;
  if (list === null) {
    cache.clear();
  } else {
    for (const key of Array.from(cache.keys())) {
      if (list.some((p) => key === p || key.startsWith(`${p}:`))) cache.delete(key);
    }
  }
  const prefixesToPass = list ?? [];
  for (const listener of Array.from(listeners)) listener(prefixesToPass);
}

export function clearQueryCache(): void {
  cache.clear();
}

export interface ApiQueryResult<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  reload: () => void;
  setData: (updater: T | ((prev: T | undefined) => T)) => void;
}

export function useApiQuery<T>(key: string | null, fetcher: () => Promise<T>): ApiQueryResult<T> {
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const [data, setDataState] = useState<T | undefined>(() => (key ? (cache.get(key) as T | undefined) : undefined));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(key) && !(key && cache.has(key)));
  const [nonce, setNonce] = useState(0);

  const setData = useCallback(
    (updater: T | ((prev: T | undefined) => T)) => {
      if (!key) return;
      setDataState((prev) => {
        const next = typeof updater === 'function' ? (updater as (p: T | undefined) => T)(prev) : updater;
        cache.set(key, next);
        return next;
      });
    },
    [key],
  );

  useEffect(() => {
    const listener: InvalidateListener = (prefixes) => {
      if (!key) return;
      if (prefixes.length === 0 || prefixes.some((p) => key === p || key.startsWith(`${p}:`))) {
        setNonce((n) => n + 1);
      }
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [key]);

  useEffect(() => {
    if (!key) {
      setDataState(undefined);
      setLoading(false);
      return;
    }
    let alive = true;
    if (nonce === 0 && cache.has(key)) {
      setDataState(cache.get(key) as T);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    fetcherRef
      .current()
      .then((result) => {
        if (!alive) return;
        cache.set(key, result);
        setDataState(result);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!alive) return;
        const message = err instanceof Error ? err.message : '加载失败，请重试';
        setError(message);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return { data, loading, error, reload, setData };
}

export interface MutationOptions {
  /** Query prefixes to invalidate on success; pass true to clear everything. */
  invalidate?: string[] | true;
  onSuccess?: () => void;
  onError?: (message: string) => void;
}

export function useApiMutation<TArgs, TResult>(
  fn: (args: TArgs) => Promise<TResult>,
): { mutate: (args: TArgs, opts?: MutationOptions) => Promise<TResult | undefined>; loading: boolean } {
  const [loading, setLoading] = useState(false);
  const fnRef = useRef(fn);
  fnRef.current = fn;

  const mutate = useCallback(async (args: TArgs, opts?: MutationOptions) => {
    setLoading(true);
    try {
      const result = await fnRef.current(args);
      if (opts?.invalidate) invalidateQueries(opts.invalidate);
      opts?.onSuccess?.();
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : '操作失败，请重试';
      if (opts?.onError) opts.onError(message);
      else throw err;
      return undefined;
    } finally {
      setLoading(false);
    }
  }, []);

  return { mutate, loading };
}

/** Standard cache prefixes used across pages. */
export const QUERY_KEYS = {
  bootstrap: 'bootstrap',
  dashboard: 'dashboard',
  accounts: 'accounts',
  account: 'account',
  cash: 'cash',
  imports: 'imports',
  manualPnl: 'manual-pnl',
} as const;

/** Invalidate everything affected by a ledger mutation. */
export const LEDGER_INVALIDATION = ['bootstrap', 'dashboard', 'accounts', 'account', 'cash', 'imports', 'manual-pnl'];

/** Hook wrapper returning the stable `invalidateQueries` helper. */
export function useInvalidate(): typeof invalidateQueries {
  return invalidateQueries;
}
