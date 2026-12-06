import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { judge0ConnectionSettings, probeJudge0 } from '../../supabase/functions/_shared/judge0Connection';

// The edge runtime provides AbortSignal.timeout; jsdom does not.
beforeEach(() => vi.stubGlobal('AbortSignal', { timeout: () => new AbortController().signal }));
afterEach(() => vi.unstubAllGlobals());

describe('Judge0 provider connection', () => {
  it('uses existing RapidAPI authentication headers', () => {
    const settings = judge0ConnectionSettings('judge0-ce.p.rapidapi.com', 'test-key');
    expect(settings.headers).toEqual({ 'Content-Type': 'application/json', 'X-RapidAPI-Key': 'test-key', 'X-RapidAPI-Host': 'judge0-ce.p.rapidapi.com' });
    expect(settings.base).toBe('https://judge0-ce.p.rapidapi.com');
  });
  it('preserves self-hosted base paths and uses token authentication', () => {
    expect(judge0ConnectionSettings('https://judge.example/api/', 'test-key')).toMatchObject({ base: 'https://judge.example/api', rapidApi: false, headers: { 'X-Auth-Token': 'test-key' } });
  });
  it('only reads languages through RapidAPI and returns a credential-free summary', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify([{ id: 71, name: 'Python' }])));
    expect(await probeJudge0('judge0-ce.p.rapidapi.com', 'test-key', request)).toEqual({ host: 'judge0-ce.p.rapidapi.com', language_count: 1, connection_type: 'RapidAPI' });
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('https://judge0-ce.p.rapidapi.com/languages');
    expect(request.mock.calls[0][1]?.method).toBeUndefined();
  });
  it('verifies self-hosted credentials before accepting a public language list', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(probeJudge0('judge.example', 'test-key', request)).rejects.toThrow('Judge0 rejected the configured credentials.');
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('https://judge.example/authenticate');
    expect(request.mock.calls[0][1]?.method).toBe('POST');
  });
  it('does not mark malformed provider responses connected', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ message: 'ok' })));
    await expect(probeJudge0('judge0-ce.p.rapidapi.com', 'test-key', request)).rejects.toThrow('unexpected language list');
  });
  it('reports quota rejection without returning provider response content', async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response('private upstream details', { status: 429 }));
    await expect(probeJudge0('judge0-ce.p.rapidapi.com', 'test-key', request)).rejects.toThrow('Judge0 request quota reached. Try again later.');
  });
});