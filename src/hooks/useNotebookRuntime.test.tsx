import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useNotebookRuntime } from './useNotebookRuntime';

class FakeWorker {
  static instances: FakeWorker[] = [];
  onmessage?: (event: { data: unknown }) => void;
  onerror?: () => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { FakeWorker.instances.push(this); }
  send(data: unknown) { this.onmessage?.({ data }); }
}
const latest = () => FakeWorker.instances[FakeWorker.instances.length - 1];
beforeEach(() => { FakeWorker.instances = []; vi.stubGlobal('Worker', FakeWorker); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });
describe('Notebook runtime isolation and lifecycle', () => {
  it('loads once and returns actual execution output through the worker', async () => {
    const { result } = renderHook(useNotebookRuntime);
    expect(latest().postMessage).toHaveBeenCalledWith({ type: 'init' });
    act(() => latest().send({ type: 'ready' }));
    let execution: ReturnType<typeof result.current.execute> | undefined;
    act(() => { execution = result.current.execute('print(6 * 7)'); });
    expect(latest().postMessage).toHaveBeenLastCalledWith({ type: 'run', id: 1, code: 'print(6 * 7)' });
    act(() => latest().send({ type: 'result', id: 1, stdout: '42\n', stderr: '', result: '' }));
    await expect(execution).resolves.toMatchObject({ stdout: '42\n' });
    expect(result.current.status).toBe('ready');
  });
  it('stops a running cell and destroys the runtime without server execution', async () => {
    const { result } = renderHook(useNotebookRuntime);
    act(() => latest().send({ type: 'ready' }));
    let execution: Promise<unknown> = Promise.resolve();
    act(() => { execution = result.current.execute('while True: pass').catch(error => error.message); });
    act(() => result.current.stop());
    expect(latest().terminate).toHaveBeenCalledOnce();
    expect(result.current.status).toBe('stopped');
    await expect(execution).resolves.toContain('variables were cleared');
  });
  it('terminates a runaway cell after exactly 30 seconds', async () => {
    const { result } = renderHook(useNotebookRuntime);
    act(() => latest().send({ type: 'ready' }));
    let execution: Promise<unknown> = Promise.resolve();
    act(() => { execution = result.current.execute('while True: pass').catch(error => error.message); });
    act(() => latest().send({ type: 'executing', id: 1 }));
    act(() => vi.advanceTimersByTime(29999));
    expect(latest().terminate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    await expect(execution).resolves.toContain('30 seconds');
    expect(latest().terminate).toHaveBeenCalledOnce();
    expect(result.current.status).toBe('error');
  });
  it('allows package downloads before starting the execution timeout', async () => {
    const { result } = renderHook(useNotebookRuntime);
    act(() => latest().send({ type: 'ready' }));
    let execution: Promise<unknown> = Promise.resolve();
    act(() => { execution = result.current.execute('import numpy').catch(error => error.message); });
    act(() => latest().send({ type: 'packages', id: 1 }));
    expect(result.current.status).toBe('packages');
    act(() => vi.advanceTimersByTime(89999));
    expect(latest().terminate).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    await expect(execution).resolves.toContain('Package loading');
    expect(latest().terminate).toHaveBeenCalledOnce();
  });
  it('restarts with a fresh runtime and ignores late messages from the old worker', () => {
    const { result } = renderHook(useNotebookRuntime);
    const old = latest();
    act(() => result.current.start());
    expect(old.terminate).toHaveBeenCalledOnce();
    expect(FakeWorker.instances).toHaveLength(2);
    act(() => old.send({ type: 'ready' }));
    expect(result.current.status).toBe('loading');
    act(() => latest().send({ type: 'ready' }));
    expect(result.current.status).toBe('ready');
  });
  it('reports load failure and disposes the worker when the preview closes', () => {
    const { result, unmount } = renderHook(useNotebookRuntime);
    act(() => latest().send({ type: 'fatal', error: 'Runtime download failed' }));
    expect(result.current.error).toBe('Runtime download failed');
    act(() => result.current.start());
    const fresh = latest();
    unmount();
    expect(fresh.terminate).toHaveBeenCalledOnce();
  });
});