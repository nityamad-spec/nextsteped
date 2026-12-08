import { z } from 'zod';
import { legacyCommunication, type CommunicationContent } from '../../supabase/functions/_shared/path-communication';
export * from '../../supabase/functions/_shared/path-communication';
const text = z.string().max(12000);
export const communicationQuestionSchema = z.object({ id: z.string().uuid(), prompt: text.min(1), guidance: text, seconds: z.number().int().min(15).max(900) });
const mock = z.object({ guidance: text, agentId: z.string().max(200), questions: z.array(communicationQuestionSchema).max(50) });
export const communicationSchema = z.object({
  review: z.object({ overview: text, beginner: text, developing: text, proficient: text, expert: text }),
  hiring: z.object({ startup: text, gcc: text, bigTech: text }),
  stories: z.array(communicationQuestionSchema).max(50),
  referrals: z.object({ guidance: text, template: text }),
  behavioral: mock, technical: mock,
  files: z.array(z.object({ id: z.string().uuid(), name: z.string().max(255), section: z.enum(['hiring', 'referrals']), mime: z.string().max(120) })).max(50),
});
export const storyAnswersSchema = z.record(z.object({ context: text, constraint: text, decision: text, outcome: text, change: text }));

export function resolveCommunication(value: unknown, items: { id?: string; values?: Record<string, string> }[]): CommunicationContent {
  if (value) return communicationSchema.parse(value) as CommunicationContent;
  return legacyCommunication(items.flatMap(item => item.id && item.values ? [{ id: item.id, values: item.values }] : []));
}
