/** Storage tickets are write-once, even if a candidate replays the signed upload request. */
export async function prepareOneRecording(storage: {
  createSignedUploadUrl(path: string, options: { upsert: boolean }): Promise<{ data: { token: string } | null; error: unknown }>;
}, path: string, savedPath: string | null | undefined) {
  if (savedPath) return { data: null, error: 'already_saved' as const };
  return storage.createSignedUploadUrl(path, { upsert: false });
}
/** Search can return partial filename matches: only the exact, nonempty object confirms audio. */
export function recordingReceived(files: { name: string; metadata?: { size?: unknown } }[] | null, filename: string) {
  return !!files?.some(file => file.name === filename && Number(file.metadata?.size) > 0);
}
