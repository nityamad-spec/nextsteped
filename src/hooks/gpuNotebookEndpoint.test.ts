import { describe, expect, it, vi } from 'vitest';
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
import { installNote } from './useGpuNotebookRuntime';
import { GPU_POOL, endpointSpec, gpuJobView } from '../../supabase/functions/runpod-gpu-notebook/endpoint';

describe('Serverless GPU notebook endpoint', () => {
  it('asks only for the 16 GB pool, one worker at most, and scales to zero', () => {
    const spec = endpointSpec('aGFuZGxlcg==');
    expect(GPU_POOL).toBe('AMPERE_16');
    expect(spec.gpu).toEqual({ pools: ['AMPERE_16'], count: 1, minCudaVersion: '12.4' });
    expect(spec.workers).toMatchObject({ min: 0, max: 1 });
    expect(spec.timeout).toBe(390000);
  });
  it('reports a queued run as starting once a worker exists, otherwise as waiting for capacity', () => {
    expect(gpuJobView({ status: 'IN_QUEUE' }, { workers: { initializing: 1 } })).toEqual({ state: 'queued', phase: 'starting' });
    expect(gpuJobView({ status: 'IN_QUEUE' }, { workers: { initializing: 0, throttled: 1 } })).toEqual({ state: 'queued', phase: 'waiting' });
    expect(gpuJobView({ status: 'IN_QUEUE' }, null)).toEqual({ state: 'queued', phase: 'waiting' });
  });
  it('returns the worker output with the card that ran it', () => {
    expect(gpuJobView({ status: 'COMPLETED', output: { stdout: 'True 12.4\n', stderr: '', result: '', error: null, fresh: true, gpu: 'NVIDIA RTX A4500', vram_gb: 19.6, seconds: 2.2 } }))
      .toEqual({ state: 'done', output: { stdout: 'True 12.4\n', stderr: '', result: '', fresh: true, gpu: 'NVIDIA RTX A4500', vram_gb: 19.6, seconds: 2.2, installed: [], install_failed: [] } });
  });
  it('never turns a failed, timed-out or unknown job into a result', () => {
    expect(gpuJobView({ status: 'COMPLETED', output: null }).state).toBe('failed');
    expect(gpuJobView({ status: 'TIMED_OUT' })).toEqual({ state: 'failed', error: 'The run was stopped after 390 seconds, the limit for installing packages and running one cell.' });
    expect(gpuJobView({ status: 'FAILED', error: 'CUDA out of memory' })).toEqual({ state: 'failed', error: 'The GPU worker failed: CUDA out of memory' });
    expect(gpuJobView({}).state).toBe('failed');
  });
  it('shows which package is being installed and reports what was installed for the cell', () => {
    expect(gpuJobView({ status: 'IN_PROGRESS', output: 'installing:matplotlib' })).toEqual({ state: 'running', installing: 'matplotlib' });
    expect(gpuJobView({ status: 'IN_PROGRESS' })).toEqual({ state: 'running' });
    const done = gpuJobView({ status: 'COMPLETED', output: { stdout: '', stderr: '', result: '', fresh: false, installed: ['matplotlib'], install_failed: ['nosuchpkg'] } });
    expect(done).toMatchObject({ state: 'done', output: { installed: ['matplotlib'], install_failed: ['nosuchpkg'] } });
    expect(installNote(['matplotlib', 'pandas'], [])).toBe('Installed matplotlib, pandas for this cell.');
    expect(installNote([], ['nosuchpkg'])).toBe('Could not install nosuchpkg automatically.');
    expect(installNote([], [])).toBe('');
  });
});
