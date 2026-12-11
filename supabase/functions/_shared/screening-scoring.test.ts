import { describe, expect, it } from 'vitest';
import { codingScore, objectiveScore, shortAnswerScore, voiceScore } from './screening-scoring';
describe('screening scoring', () => {
  it('grades both objective formats by immutable option ID, not display letters', () => {
    expect(objectiveScore('opt_2', 'opt_2')).toBe(100);
    expect(objectiveScore('B', 'opt_2')).toBe(0);
    expect(objectiveScore(null, null)).toBe(0);
  });
  it('normalizes written answer case and whitespace, with zero for missing answers', () => {
    expect(shortAnswerScore('  A\n VARIABLE ', 'a variable')).toBe(100);
    expect(shortAnswerScore('storage', 'a variable')).toBe(0);
    expect(shortAnswerScore('', '')).toBe(0);
  });
  it('uses points across sample and private coding tests', () => {
    expect(codingScore([{id:'sample',points:1,verdict:'passed'},{id:'private',points:3,verdict:'wrong_answer'}])).toBe(25);
  });
  it('reuses Delivery 20 Language 20 Structure 25 Substance 35 on the 1–4 scale', () => {
    expect(voiceScore({delivery:1,language:2,structure:3,substance:4})).toBeCloseTo(68.75);
    expect(voiceScore({delivery:4,language:4,structure:4,substance:4})).toBe(100);
    expect(()=>voiceScore({delivery:0,language:1,structure:1,substance:1})).toThrow();
  });
});