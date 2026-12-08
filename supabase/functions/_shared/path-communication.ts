export const communicationSections = [
  { key: 'review', title: 'Diagnostic Review' },
  { key: 'hiring', title: 'Hiring Process' },
  { key: 'stories', title: 'Interview Story Bank' },
  { key: 'referrals', title: 'Referrals' },
  { key: 'behavioral', title: 'Behavioral Mock' },
  { key: 'technical', title: 'Technical Mock' },
] as const;
export type CommunicationSection = typeof communicationSections[number]['key'];
export const storyFields = ['context', 'constraint', 'decision', 'outcome', 'change'] as const;
export const storyLabels: Record<typeof storyFields[number], string> = { context: 'Context', constraint: 'Constraint', decision: 'Decision', outcome: 'Outcome', change: 'What you would change' };
export type StoryAnswer = Record<typeof storyFields[number], string>;
export type CommunicationQuestion = { id: string; prompt: string; guidance: string; seconds: number };
export type CommunicationFile = { id: string; name: string; section: 'hiring' | 'referrals'; mime: string };
export type CommunicationContent = {
  review: { overview: string; beginner: string; developing: string; proficient: string; expert: string };
  hiring: { startup: string; gcc: string; bigTech: string };
  stories: CommunicationQuestion[];
  referrals: { guidance: string; template: string };
  behavioral: { guidance: string; agentId: string; questions: CommunicationQuestion[] };
  technical: { guidance: string; agentId: string; questions: CommunicationQuestion[] };
  files: CommunicationFile[];
};
export function emptyCommunication(): CommunicationContent {
  return { review: { overview: '', beginner: '', developing: '', proficient: '', expert: '' }, hiring: { startup: '', gcc: '', bigTech: '' }, stories: [], referrals: { guidance: '', template: '' }, behavioral: { guidance: '', agentId: '', questions: [] }, technical: { guidance: '', agentId: '', questions: [] }, files: [] };
}
export function emptyStory(): StoryAnswer { return { context: '', constraint: '', decision: '', outcome: '', change: '' }; }
export function communicationTier(score: number | null): 'beginner' | 'developing' | 'proficient' | 'expert' | null {
  if (score === null || !Number.isFinite(score)) return null;
  return score >= 80 ? 'expert' : score >= 60 ? 'proficient' : score >= 40 ? 'developing' : 'beginner';
}
export function validStoryQuestions(answers: Record<string, StoryAnswer>, questions: CommunicationQuestion[]): boolean {
  return Object.keys(answers).every(id => questions.some(q => q.id === id));
}
export function legacyCommunication(items: { id: string; values: Record<string, string> }[]): CommunicationContent {
  const content = emptyCommunication();
  content.behavioral.questions = items.map(item => ({ id: item.id, prompt: item.values.prompt || item.values.title || '', guidance: [item.values.guidelines, item.values.criteria].filter(Boolean).join('\n\n'), seconds: 120 }));
  return content;
}
