import { useCallback, useEffect, useRef, useState } from 'react';

export type NotebookResult = { stdout: string; stderr: string; result: string; error?: string; /** Shown above the output, e.g. packages installed for the cell. */ note?: string };
export type NotebookRuntimeStatus = 'loading' | 'packages' | 'ready' | 'running' | 'stopped' | 'error';
export function useNotebookRuntime() {
  const [status, setStatus] = useState<NotebookRuntimeStatus>('loading');
  const [error, setError] = useState('');
  const worker = useRef<Worker | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const pending = useRef<{ id: number; resolve: (value: NotebookResult) => void; reject: (error: Error) => void } | null>(null);
  const serial = useRef(0);
  const dispose = useCallback((reason: string) => {
    clearTimeout(timer.current);
    worker.current?.terminate();
    worker.current = null;
    pending.current?.reject(new Error(reason));
    pending.current = null;
  }, []);
  const start = useCallback(() => {
    dispose('Python restarted; variables were cleared.');
    setError('');
    setStatus('loading');
    const fail = (message: string) => { dispose(message); setError(message); setStatus('error'); };
    try {
      const next = new Worker('/pythonNotebook.worker.js');
      worker.current = next;
      timer.current = setTimeout(() => fail('Python loading timed out. Check your connection and retry.'), 90000);
      next.onerror = () => fail('Python could not start. Retry to reload the runtime.');
      next.onmessage = ({ data }) => {
        if (worker.current !== next) return;
        if (data.type === 'ready') { clearTimeout(timer.current); setStatus('ready'); }
        if (data.type === 'fatal') fail(data.error);
        if (data.type === 'packages' && pending.current?.id === data.id) setStatus('packages');
        if (data.type === 'executing' && pending.current?.id === data.id) {
          clearTimeout(timer.current);
          setStatus('running');
          timer.current = setTimeout(() => fail('Execution stopped after 30 seconds. Restart Python to continue; variables were cleared.'), 30000);
        }
        if (data.type === 'result' && pending.current?.id === data.id) {
          clearTimeout(timer.current);
          pending.current.resolve(data as NotebookResult);
          pending.current = null;
          setStatus('ready');
        }
      };
      next.postMessage({ type: 'init' });
    } catch { fail('This browser could not start the Python worker.'); }
  }, [dispose]);
  useEffect(() => { start(); return () => dispose('Notebook closed.'); }, [start, dispose]);
  const execute = useCallback((code: string): Promise<NotebookResult> => {
    const current = worker.current;
    if (!current || pending.current) return Promise.reject(new Error('Python is not ready.'));
    setStatus('packages');
    return new Promise((resolve, reject) => {
      const id = ++serial.current;
      pending.current = { id, resolve, reject };
      timer.current = setTimeout(() => {
        const message = 'Package loading stopped after 90 seconds. Check your connection and restart Python; variables were cleared.';
        dispose(message); setError(message); setStatus('error');
      }, 90000);
      current.postMessage({ type: 'run', id, code });
    });
  }, [dispose]);
  const stop = useCallback(() => { dispose('Execution stopped; variables were cleared.'); setStatus('stopped'); }, [dispose]);
  return { status, error, start, stop, execute };
}