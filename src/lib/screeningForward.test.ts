import { describe, expect, it } from 'vitest';
import { isOpenQuestion, nextQuestionPosition, openQuestion, sectionAnswered } from '../../supabase/functions/_shared/screening-forward';

const ids = ['q1', 'q2', 'q3'];
describe('forward-only screening questions', () => {
  it('opens only the question at the saved place', () => {
    expect(openQuestion(ids, 1)).toEqual({ id: 'q1', number: 1, count: 3 });
    expect(openQuestion(ids, 2)).toEqual({ id: 'q2', number: 2, count: 3 });
    expect(openQuestion([], 1)).toBeNull();
  });
  it('never allows a question that was already left, or one not reached yet', () => {
    expect(isOpenQuestion(ids, 2, 'q1')).toBe(false);
    expect(isOpenQuestion(ids, 2, 'q3')).toBe(false);
    expect(isOpenQuestion(ids, 2, 'q2')).toBe(true);
  });
  it('moves forward one question at a time and only from the open question', () => {
    expect(nextQuestionPosition(ids, 1, 'q1')).toBe(2);
    expect(nextQuestionPosition(ids, 2, 'q2')).toBe(3);
    // A repeated request for a question already left must not skip another one.
    expect(nextQuestionPosition(ids, 2, 'q1')).toBeNull();
    expect(nextQuestionPosition(ids, 1, 'q3')).toBeNull();
  });
  it('does not move past the last question; the section is finished instead', () => {
    expect(nextQuestionPosition(ids, 3, 'q3')).toBeNull();
    expect(nextQuestionPosition(['only'], 1, 'only')).toBeNull();
  });
  it('keeps a damaged saved place inside the section', () => {
    expect(openQuestion(ids, 0)?.id).toBe('q1');
    expect(openQuestion(ids, 99)?.id).toBe('q3');
  });
  it('counts the open question once from what is on the page', () => {
    expect(sectionAnswered(2, false, true)).toBe(3);
    expect(sectionAnswered(2, true, false)).toBe(1);
    expect(sectionAnswered(2, true, true)).toBe(2);
    expect(sectionAnswered(0, false, false)).toBe(0);
  });
});
