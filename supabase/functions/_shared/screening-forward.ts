/**
 * Forward-only question order for screening sections: a candidate sees exactly one question,
 * can only move on to the next one, and can never view or change a question they have left.
 */

/** The single question open at a saved place; an out-of-range place falls back to the nearest valid question. */
export function openQuestion(orderedIds: string[], position: number): { id: string; number: number; count: number } | null {
  if (!orderedIds.length) return null;
  const number = Math.min(Math.max(Math.trunc(position) || 1, 1), orderedIds.length);
  return { id: orderedIds[number - 1], number, count: orderedIds.length };
}

/** A question may be answered, timed, run or recorded only while it is the open one. */
export function isOpenQuestion(orderedIds: string[], position: number, questionId: string): boolean {
  return openQuestion(orderedIds, position)?.id === questionId;
}

/**
 * The place after leaving `fromId`, or null when the move is not allowed: `fromId` is not the open question
 * (a repeated or stale request) or it is the last question, which is left by finishing the section.
 */
export function nextQuestionPosition(orderedIds: string[], position: number, fromId: string): number | null {
  const open = openQuestion(orderedIds, position);
  if (!open || open.id !== fromId || open.number >= open.count) return null;
  return open.number + 1;
}

/** Section answer count with the open question's saved state replaced by what is on the page now. */
export function sectionAnswered(savedSectionAnswered: number, openSaved: boolean, openNow: boolean): number {
  return Math.max(0, savedSectionAnswered - (openSaved ? 1 : 0) + (openNow ? 1 : 0));
}
