import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callRunner, prepareRecordingUpload, uploadRecording } from './screeningRunner';
const mock = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { storage: { from: () => ({ uploadToSignedUrl: mock.upload }) } } }));
beforeEach(() => { mock.upload.mockReset().mockResolvedValue({error: null}); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ok: true}), {status: 200}))); });
afterEach(() => vi.unstubAllGlobals());
describe('private recording transfer', () => {
  it('uses preparation already completed during recording', async () => {
    await uploadRecording('fixture', 'q', new Blob(['answer']), {prepared: Promise.resolve({path: 'fixture/q.webm', token: 'fixture'})});
    expect(mock.upload).toHaveBeenCalledTimes(1);
    expect(JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string).action).toBe('audio_saved');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('only retries confirmation after a completed transfer', async () => {
    await uploadRecording('fixture', 'q', new Blob(['answer']), {uploaded: true});
    expect(mock.upload).not.toHaveBeenCalled(); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('confirms a transfer with a lost response without replacing it', async () => {
    mock.upload.mockResolvedValue({error: new Error('lost response')});
    await uploadRecording('fixture', 'q', new Blob(['answer']), {prepared: Promise.resolve({path: 'fixture/q.webm', token: 'fixture'})});
    expect(mock.upload).toHaveBeenCalledTimes(1); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('never submits empty captured audio', async () => {
    await expect(uploadRecording('fixture', 'q', new Blob([]))).rejects.toThrow('No audio was captured');
    expect(fetch).not.toHaveBeenCalled(); expect(mock.upload).not.toHaveBeenCalled();
  });
  it('isolates 75 concurrent candidates over five sequential questions each, including Next', async () => {
    const stored = new Map<string, Blob>(), positions = new Map<string, number>();
    mock.upload.mockImplementation(async (path: string, _ticket: string, blob: Blob) => {
      if (stored.has(path)) return {error: new Error('write-once object')};
      await new Promise(resolve => setTimeout(resolve, 5)); stored.set(path, blob); return {error: null};
    });
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const b = JSON.parse(init.body);
      await new Promise(resolve => setTimeout(resolve, 5));
      if (b.action === 'audio_upload_url') return new Response(JSON.stringify({path: `${b.token}/${b.question_id}.webm`, token: 'fixture'}));
      if (b.action === 'audio_saved' && !stored.has(`${b.token}/${b.question_id}.webm`)) return new Response(JSON.stringify({error: 'missing'}), {status: 409});
      if (b.action === 'next_question') {
        const n = positions.get(b.token) ?? 0;
        if (b.question_id !== `q${n}`) return new Response('{}', {status: 409});
        positions.set(b.token, n + 1);
      }
      return new Response(JSON.stringify({ok: true}));
    }));
    await Promise.all(Array.from({length: 75}, async (_, candidate) => {
      const token = `fixture-${candidate}`;
      for (let n = 0; n < 5; n++) {
        const question = `q${n}`, blob = new Blob([new Uint8Array(480000)]);
        const prepared = prepareRecordingUpload(token, question);
        await uploadRecording(token, question, blob, {prepared});
        expect(stored.get(`${token}/${question}.webm`)).toBe(blob);
        await callRunner({action: 'next_question', token, question_id: question});
      }
    }));
    expect(stored.size).toBe(375); expect(mock.upload).toHaveBeenCalledTimes(375);
    expect(fetch).toHaveBeenCalledTimes(1125); expect([...positions.values()]).toEqual(Array(75).fill(5));
  });
});
