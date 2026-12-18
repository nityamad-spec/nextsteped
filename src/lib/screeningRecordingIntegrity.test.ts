import { describe, expect, it, vi } from 'vitest';
import { prepareOneRecording, recordingReceived } from '../../supabase/functions/screening-runner/recording';
describe('server-side one-recording guard', () => {
  it('refuses a new ticket once an answer has a saved recording', async () => {
    const createSignedUploadUrl = vi.fn();
    expect(await prepareOneRecording({createSignedUploadUrl}, 'fixture/q.webm', 'fixture/q.webm')).toMatchObject({error: 'already_saved'});
    expect(createSignedUploadUrl).not.toHaveBeenCalled();
  });
  it('issues a write-once ticket which cannot overwrite existing audio', async () => {
    let contents = 'original';
    const createSignedUploadUrl = vi.fn(async (_path: string, options: {upsert: boolean}) => {
      if (options.upsert) contents = 'replacement';
      return {data: {token: 'fixture'}, error: null};
    });
    await prepareOneRecording({createSignedUploadUrl}, 'fixture/q.webm', null);
    expect(createSignedUploadUrl).toHaveBeenCalledWith('fixture/q.webm', {upsert: false});
    expect(contents).toBe('original');
  });
  it('confirms only exact, nonempty audio objects', () => {
    expect(recordingReceived([{name: 'q.webm', metadata: {size: 24}}], 'q.webm')).toBe(true);
    expect(recordingReceived([{name: 'other-q.webm', metadata: {size: 24}}], 'q.webm')).toBe(false);
    expect(recordingReceived([{name: 'q.webm', metadata: {size: 0}}], 'q.webm')).toBe(false);
    expect(recordingReceived(null, 'q.webm')).toBe(false);
  });
});
