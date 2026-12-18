import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { GpuJobView } from '../../supabase/functions/runpod-gpu-notebook/endpoint';
import type { NotebookResult, NotebookRuntimeStatus } from './useNotebookRuntime';

const POLL_MS = 2000;
/** Longest a run may wait for a GPU worker plus execute before it is cancelled, so a stuck queue never keeps a notebook spinning. */
export const GPU_RUN_LIMIT_MS = 10 * 60 * 1000;
const READY = 'GPU runtime ready';

/** What the cell's output says about packages the worker installed for it. */
export function installNote(installed: string[], failed: string[]): string {
  return [
    installed.length ? `Installed ${installed.join(', ')} for this cell.` : '',
    failed.length ? `Could not install ${failed.join(', ')} automatically.` : '',
  ].filter(Boolean).join(' ');
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('runpod-gpu-notebook', { body });
  if (error) {
    const response = (error as { context?: unknown }).context;
    const details = response instanceof Response ? await response.json().catch(() => null) : null;
    if (response instanceof Response && response.status === 401) throw new Error('Your sign-in has ended. Sign in again, then run the cell.');
    throw new Error(typeof details?.error === 'string' ? details.error : 'Could not reach the GPU service. Check your connection and try again.');
  }
  return data as T;
}

/** Runs notebook cells on a Runpod serverless GPU worker. Same shape as the local runtime, plus what the worker reports. */
export function useGpuNotebookRuntime() {
  const [status, setStatus] = useState<NotebookRuntimeStatus>('ready');
  const [detail, setDetail] = useState(READY);
  const [gpu, setGpu] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const session = useRef(crypto.randomUUID());
  const completed = useRef(false);
  const active = useRef<{ jobId: string | null; stopped: boolean; reject: (error: Error) => void } | null>(null);

  const abandon = useCallback((reason: string) => {
    const run = active.current;
    if (!run) return;
    active.current = null;
    run.stopped = true;
    if (run.jobId) void call({ action: 'cancel', job_id: run.jobId }).catch(() => undefined);
    run.reject(new Error(reason));
  }, []);

  const execute = useCallback((code: string): Promise<NotebookResult> => {
    if (active.current) return Promise.reject(new Error('Another cell is still running.'));
    return new Promise<NotebookResult>((resolve, reject) => {
      const run = { jobId: null as string | null, stopped: false, reject };
      active.current = run;
      setStatus('running');
      setDetail('Sending to Runpod…');
      const started = Date.now();
      const finish = (settle: () => void) => {
        if (run.stopped) return;
        active.current = null;
        setStatus('ready');
        setDetail(READY);
        settle();
      };
      void (async () => {
        try {
          const { job_id } = await call<{ job_id: string }>({ action: 'run', session: session.current, code });
          run.jobId = job_id;
          if (run.stopped) { void call({ action: 'cancel', job_id }).catch(() => undefined); return; }
          let failures = 0;
          while (!run.stopped) {
            await new Promise(next => setTimeout(next, POLL_MS));
            if (run.stopped) return;
            const waited = Date.now() - started;
            if (waited > GPU_RUN_LIMIT_MS) {
              void call({ action: 'cancel', job_id }).catch(() => undefined);
              return finish(() => reject(new Error('No GPU run finished within 10 minutes, so it was cancelled. Runpod may be out of 16 GB capacity; try again shortly.')));
            }
            let view: GpuJobView;
            try { view = await call<GpuJobView>({ action: 'status', job_id }); failures = 0; }
            catch (error) { if (++failures >= 3) throw error; continue; }
            if (run.stopped) return;
            const seconds = `${Math.round(waited / 1000)}s`;
            if (view.state === 'queued') setDetail(view.phase === 'starting' ? `Starting a GPU worker… ${seconds}` : `Waiting for an available 16 GB GPU… ${seconds}`);
            else if (view.state === 'running') setDetail(view.installing ? `Installing ${view.installing}… ${seconds}` : `Running on GPU… ${seconds}`);
            else if (view.state === 'failed') return finish(() => resolve({ stdout: '', stderr: '', result: '', error: view.error }));
            else {
              const { fresh, gpu: name, vram_gb, seconds: _elapsed, installed, install_failed, ...output } = view.output;
              const note = installNote(installed, install_failed);
              setNotice(fresh && completed.current ? 'A new GPU worker picked up this run, so variables from earlier cells were cleared. Use Run all to rebuild them.' : '');
              completed.current = true;
              setGpu(name ? `${name}${vram_gb ? ` · ${vram_gb} GB` : ''}` : null);
              return finish(() => resolve(note ? { ...output, note } : output));
            }
          }
        } catch (error) {
          // Giving up on a run must not leave it queued on Runpod, where it could still start a worker.
          if (run.jobId && !run.stopped) void call({ action: 'cancel', job_id: run.jobId }).catch(() => undefined);
          finish(() => reject(error instanceof Error ? error : new Error(String(error))));
        }
      })();
    });
  }, []);

  /** Restart: a new session, so the worker gives the next run an empty set of variables. */
  const start = useCallback(() => {
    abandon('Session restarted; variables were cleared.');
    session.current = crypto.randomUUID();
    completed.current = false;
    setNotice('');
    setStatus('ready');
    setDetail(READY);
  }, [abandon]);
  const stop = useCallback(() => {
    abandon('Run stopped. Variables from finished cells are kept.');
    setStatus('ready');
    setDetail(READY);
  }, [abandon]);
  useEffect(() => () => abandon('Notebook closed.'), [abandon]);
  return { status, error: '', start, stop, execute, detail, gpu, notice };
}
