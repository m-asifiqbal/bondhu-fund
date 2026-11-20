import { useCallback, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { googleSync } from '../../services/db';
import type { SyncResult } from '../../types';

type Resolve = 'local' | 'remote' | 'merge';

/**
 * One place that runs a sync and decides what the screen does with the answer:
 * a question (combine / sync PIN), a result message, or an error. The live progress arrives separately (useGoogleProgress).
 */
export function useSyncController(reload: () => Promise<void> | void) {
  const { t, showToast } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [conflict, setConflict] = useState<SyncResult | null>(null);
  const [pinFor, setPinFor] = useState<null | { resolve?: Resolve }>(null);
  const [error, setError] = useState<string | null>(null);

  const handle = useCallback((r: SyncResult, resolve?: Resolve) => {
    if (r.status === 'conflict' && r.conflict) { setConflict(r); return; }
    if (r.status === 'needs-pin') { setPinFor({ resolve }); return; }
    if (r.status === 'wrong-pin') { setError(r.message); return; }
    setResult(r);
    if (r.replaced) {
      showToast(t('gd.reloading', 'Your data was restored. The app will reload.'));
      setTimeout(() => window.location.reload(), 2200);
    }
  }, [showToast, t]);

  const run = useCallback(async (opts?: { resolve?: Resolve; pin?: string }) => {
    setBusy(true); setError(null); setResult(null);
    try { const r = await googleSync(opts); handle(r, opts?.resolve); return r; }
    catch (e: any) { setError(e.message); return null; }
    finally { setBusy(false); void reload(); }
  }, [handle, reload]);

  return { busy, result, setResult, conflict, setConflict, pinFor, setPinFor, error, setError, run, handle };
}
