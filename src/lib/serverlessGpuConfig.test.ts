import { describe, it, expect } from 'vitest';
import { defaultServerlessGpuSettings as defaults, isServerlessGpuTemplate, serverlessGpuFromColumns, serverlessGpuToColumns, validateServerlessGpuSettings as validate } from './serverlessGpuConfig';

describe('Serverless GPU environment settings', () => {
  it('defaults to the 16 GB pool, one GPU, 120 s cells, 1 minute idle and a 15 GB disk', () => {
    const s = defaults();
    expect([s.mode, s.primary, s.fallback, s.gpu_count, s.execution_timeout_seconds, s.idle_minutes, s.container_disk_gb]).toEqual(['pool', 'AMPERE_16', '', 1, 120, 1, 15]);
    expect(validate(s)).toEqual([]);
  });
  it('accepts a pool with a specific model as fallback, and a model with a pool as fallback', () => {
    expect(validate({ ...defaults(), fallback: 'model:NVIDIA GeForce RTX 3090' })).toEqual([]);
    expect(validate({ ...defaults(), mode: 'model', primary: 'NVIDIA RTX A4000', fallback: 'pool:AMPERE_24' })).toEqual([]);
  });
  it('rejects a fallback equal to the primary choice and one that is not on the list', () => {
    expect(validate({ ...defaults(), fallback: 'pool:AMPERE_16' })).toContain('The fallback must differ from the primary GPU choice.');
    expect(validate({ ...defaults(), fallback: 'pool:NOPE' })).toContain('Choose a fallback from the list, or no fallback.');
  });
  it('rejects a primary that does not match the selection mode', () => {
    expect(validate({ ...defaults(), mode: 'model' })).toContain('Choose a GPU model.');
    expect(validate({ ...defaults(), primary: 'NVIDIA RTX A4000' })).toContain('Choose a GPU memory pool.');
  });
  it('bounds GPU count to 1–4 and container disk to 15–50 GB', () => {
    expect(validate({ ...defaults(), gpu_count: 5 })).toContain('GPU count must be between 1 and 4.');
    expect(validate({ ...defaults(), gpu_count: 0 })).toContain('GPU count must be between 1 and 4.');
    expect(validate({ ...defaults(), container_disk_gb: 51 })).toContain('Container disk must be between 15 and 50 GB.');
    expect(validate({ ...defaults(), container_disk_gb: 14 })).toContain('Container disk must be between 15 and 50 GB.');
    expect(validate({ ...defaults(), gpu_count: 4, container_disk_gb: 50 })).toEqual([]);
  });
  it('requires a base image and rejects package entries that are not package names', () => {
    expect(validate({ ...defaults(), image_name: ' ' })).toContain('Add a base image.');
    expect(validate({ ...defaults(), pip_packages: 'torchvision, scikit-learn\nhuggingface_hub>=0.24 transformers[torch]==4.44.2' })).toEqual([]);
    expect(validate({ ...defaults(), pip_packages: 'numpy; rm -rf /' }).join(' ')).toContain('not valid');
    expect(validate({ ...defaults(), pip_packages: '--index-url=http://x' }).join(' ')).toContain('not valid');
  });
  it('round-trips through the saved columns', () => {
    const s = { ...defaults(), mode: 'model' as const, primary: 'NVIDIA RTX A4500', fallback: 'pool:AMPERE_24', gpu_count: 2, execution_timeout_seconds: 300, idle_minutes: 5, container_disk_gb: 30, pip_packages: 'torchvision\nscikit-learn' };
    const cols = serverlessGpuToColumns(s);
    expect(cols.max_execution_timeout_seconds).toBe(300);
    expect(cols.idle_shutdown_minutes).toBe(5);
    expect(cols.config.serverless_gpu.pip_packages).toEqual(['torchvision', 'scikit-learn']);
    expect(serverlessGpuFromColumns(cols)).toEqual(s);
  });
  it('gives defaults to an environment saved before these settings existed', () => {
    expect(serverlessGpuFromColumns({ resource_specs: null, config: null })).toEqual(defaults());
    expect(serverlessGpuFromColumns(null)).toEqual(defaults());
  });
  it('recognises only the Serverless GPU template', () => {
    expect(isServerlessGpuTemplate({ slug: 'serverless-gpu' })).toBe(true);
    expect(isServerlessGpuTemplate({ slug: 'python-notebook' })).toBe(false);
    expect(isServerlessGpuTemplate(undefined)).toBe(false);
  });
});
