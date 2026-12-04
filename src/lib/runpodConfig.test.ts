import { describe, it, expect } from 'vitest';
import { defaultRunPodSettings, validateRunPodSettings, runPodToColumns, runPodFromColumns, isRunPodTemplate } from './runpodConfig';

describe('RunPod environment settings', () => {
  it('accepts the reference GPU and CPU defaults', () => {
    expect(validateRunPodSettings(defaultRunPodSettings('GPU'))).toEqual([]);
    expect(validateRunPodSettings(defaultRunPodSettings('CPU'))).toEqual([]);
  });
  it('defaults GPU to A5000 with 3090 fallback on Community, idle pause 10 minutes', () => {
    const s = defaultRunPodSettings('GPU');
    expect([s.gpu_type, s.fallback_gpu_type, s.cloud_type, s.idle_pause_minutes]).toEqual(['NVIDIA RTX A5000', 'NVIDIA GeForce RTX 3090', 'COMMUNITY', 10]);
  });
  it('rejects a fallback GPU equal to the primary', () => {
    const s = { ...defaultRunPodSettings('GPU'), fallback_gpu_type: 'NVIDIA RTX A5000' };
    expect(validateRunPodSettings(s)).toContain('The fallback GPU must differ from the primary GPU.');
  });
  it('requires a GPU type for GPU compute', () => {
    expect(validateRunPodSettings({ ...defaultRunPodSettings('GPU'), gpu_type: '' })).toContain('Choose a GPU type.');
  });
  it('rejects duplicate and out-of-range ports', () => {
    const s = { ...defaultRunPodSettings('GPU'), ports: [{ port: 8080, label: 'a' }, { port: 8080, label: 'b' }, { port: 70000, label: 'c' }] };
    const errors = validateRunPodSettings(s);
    expect(errors).toContain('Port 8080 is listed twice.');
    expect(errors).toContain('Port 70000 must be between 1 and 65535.');
  });
  it('rejects non-positive disk sizes', () => {
    expect(validateRunPodSettings({ ...defaultRunPodSettings('CPU'), container_disk_gb: 0 })).toContain('Container disk must be between 1 and 2000 GB.');
  });
  it('requires an https Git repository without credentials', () => {
    expect(validateRunPodSettings({ ...defaultRunPodSettings('GPU'), git_repo_url: 'http://github.com/a/b' })).toContain('The Git repository must be an https URL without credentials.');
    expect(validateRunPodSettings({ ...defaultRunPodSettings('GPU'), git_repo_url: 'https://user:tok@github.com/a/b' })).toContain('The Git repository must be an https URL without credentials.');
    expect(validateRunPodSettings({ ...defaultRunPodSettings('GPU'), git_repo_url: 'https://github.com/a/b.git' })).toEqual([]);
  });
  it('round-trips through the stored columns', () => {
    const s = { ...defaultRunPodSettings('GPU'), git_repo_url: 'https://github.com/a/b', dockerfile: 'FROM x' };
    expect(runPodFromColumns(runPodToColumns(s))).toEqual(s);
  });
  it('detects RunPod templates by provider', () => {
    expect(isRunPodTemplate({ provider: 'runpod' })).toBe(true);
    expect(isRunPodTemplate(null)).toBe(false);
  });
});
