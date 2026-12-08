import { describe, expect, it } from 'vitest';
import { communicationSchema, communicationTier, emptyCommunication, emptyStory, storyFields, validStoryQuestions, legacyCommunication } from './pathCommunication';
const id = 'a362c6c6-a684-4735-9bc4-434ab486752f';
describe('Employment communication data rules', () => {
  it('keeps professor content empty until they define it', () => { expect(communicationSchema.parse(emptyCommunication()).hiring).toEqual({ startup: '', gcc: '', bigTech: '' }); });
  it('stores all five student story fields', () => { expect(storyFields).toEqual(['context', 'constraint', 'decision', 'outcome', 'change']); expect(Object.keys(emptyStory())).toHaveLength(5); });
  it('rejects story answers for questions from another pathway', () => { expect(validStoryQuestions({ [id]: emptyStory() }, [])).toBe(false); });
  it('accepts the current professor question for student answers', () => { expect(validStoryQuestions({ [id]: emptyStory() }, [{ id, prompt: 'Describe a decision', guidance: '', seconds: 120 }])).toBe(true); });
  it('requires a prompt for every professor question', () => { const data = emptyCommunication(); data.stories.push({ id, prompt: '', guidance: '', seconds: 120 }); expect(communicationSchema.safeParse(data).success).toBe(false); });
  it('limits mock voice timers to 15–900 seconds', () => { const data = emptyCommunication(); data.technical.questions.push({ id, prompt: 'Explain SQL', guidance: '', seconds: 14 }); expect(communicationSchema.safeParse(data).success).toBe(false); data.technical.questions[0].seconds = 900; expect(communicationSchema.safeParse(data).success).toBe(true); data.technical.questions[0].seconds = 901; expect(communicationSchema.safeParse(data).success).toBe(false); });
  it.each([[39, 'beginner'], [40, 'developing'], [60, 'proficient'], [80, 'expert'], [null, null]] as const)('preserves existing readiness bands for score %s', (score, tier) => { expect(communicationTier(score)).toBe(tier); });
  it('preserves previously saved professor scenarios', () => { expect(legacyCommunication([{ id, values: { title: 'Scenario', prompt: 'Tell us about a conflict', criteria: 'Explain your decision' } }]).behavioral.questions[0]).toEqual({ id, prompt: 'Tell us about a conflict', guidance: 'Explain your decision', seconds: 120 }); });
});
