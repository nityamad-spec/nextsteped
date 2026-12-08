import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { extractFunctionError } from '@/lib/extractFunctionError';
import { storyAnswersSchema, type StoryAnswer, type CommunicationFile } from '@/lib/pathCommunication';
export async function communicationAction(pathId: string, body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('pathway-content', { body: { pathId, step: 'communication', ...body } });
  if (error || data?.error) throw new Error(await extractFunctionError(error ?? data.error, 'Could not load communication content.'));
  return data;
}
export function usePathStoryBank(pathId: string, enabled: boolean) {
  const { user } = useAuth();
  const client = useQueryClient();
  const key = ['path-story-bank', user?.id, pathId];
  const query = useQuery({ queryKey: key, enabled: Boolean(user && enabled), queryFn: async () => storyAnswersSchema.parse((await communicationAction(pathId, { action: 'stories' })).answers) as Record<string, StoryAnswer> });
  const save = async (answers: Record<string, StoryAnswer>) => {
    const data = await communicationAction(pathId, { action: 'stories', answers: storyAnswersSchema.parse(answers) });
    client.setQueryData(key, storyAnswersSchema.parse(data.answers));
  };
  return { ...query, save };
}
export async function uploadCommunicationFile(pathId: string, file: File, section: 'hiring' | 'referrals'): Promise<CommunicationFile> {
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a document no larger than 10 MB.');
  const types: Record<string, string> = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  const mime = types[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!mime) throw new Error('Choose a PDF or Word document.');
  const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => reject(new Error('Could not read document.')); reader.readAsDataURL(file); });
  return (await communicationAction(pathId, { action: 'upload', file: { id: crypto.randomUUID(), name: file.name, section, mime, base64 } })).file;
}
export async function openCommunicationFile(pathId: string, id: string) {
  const tab = window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  try { const { url } = await communicationAction(pathId, { action: 'download', fileId: id }); if (tab) tab.location.href = url; else window.location.assign(url); }
  catch (error) { tab?.close(); throw error; }
}
