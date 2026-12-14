import { describe, expect, it } from "vitest";
import {
  applyEvent, breakExpired, mergedAnswered, pendingAnswer, queueEvent, replayClock, violationIsNew,
  type LocalAttempt, type OfflineEvent, type OfflineSection,
} from "../../supabase/functions/_shared/screening-offline";
import { emptySlot, loadSlot, saveSlot } from "./screeningOutbox";

const sections: OfflineSection[] = [
  { position: 1, kind: "aptitude", duration_minutes: 25, question_ids: ["q1", "q2", "q3"] },
  { position: 2, kind: "coding", duration_minutes: 25, question_ids: ["c1"] },
];
const fresh: LocalAttempt = { status: "active", position: 1, started: false, deadline: null, questionNumber: 1, breakDeadline: null, warnings: 0, allowedWarnings: 1 };
const T0 = Date.parse("2026-12-15T10:00:00.000Z");
const at = (minutes: number) => new Date(T0 + minutes * 60_000).toISOString();
let seq = 0;
const ev = (e: Record<string, unknown>, minutes: number) => ({ ...e, seq: ++seq, at: at(minutes) }) as OfflineEvent;
const play = (state: LocalAttempt, events: OfflineEvent[]) => events.reduce((s, e) => applyEvent(s, sections, e), state);

describe("taking a screening test without a connection", () => {
  it("runs each section on its own clock from the moment it was begun on the device", () => {
    const s = applyEvent(fresh, sections, ev({ type: "start_section", section_position: 1 }, 0));
    expect(s.started).toBe(true);
    expect(s.deadline).toBe(at(25));
  });

  it("moves forward one question at a time and never back", () => {
    let s = play(fresh, [ev({ type: "start_section", section_position: 1 }, 0), ev({ type: "next", question_id: "q1" }, 1)]);
    expect(s.questionNumber).toBe(2);
    // A step for a question already left, or one not reached yet, changes nothing.
    s = play(s, [ev({ type: "next", question_id: "q1" }, 2), ev({ type: "next", question_id: "q3" }, 2)]);
    expect(s.questionNumber).toBe(2);
    // The last question is left only by finishing the section.
    s = play(s, [ev({ type: "next", question_id: "q2" }, 3), ev({ type: "next", question_id: "q3" }, 4)]);
    expect(s.questionNumber).toBe(3);
  });

  it("gives a 5-minute break after a section and then submits the test as it stands", () => {
    const s = play(fresh, [ev({ type: "start_section", section_position: 1 }, 0), ev({ type: "finish_section", section_position: 1 }, 10)]);
    expect(s).toMatchObject({ position: 2, started: false, breakDeadline: at(15), status: "active" });
    expect(breakExpired(s, T0 + 15 * 60_000)).toBe(false);
    expect(breakExpired(s, T0 + 15 * 60_000 + 16_000)).toBe(true);
  });

  it("measures the break from the section's time limit when the section ran out of time", () => {
    const s = play(fresh, [ev({ type: "start_section", section_position: 1 }, 0), ev({ type: "finish_section", section_position: 1 }, 26)]);
    expect(s.breakDeadline).toBe(at(30));
  });

  it("finishes the test after the last section", () => {
    const s = play(fresh, [
      ev({ type: "start_section", section_position: 1 }, 0), ev({ type: "finish_section", section_position: 1 }, 10),
      ev({ type: "start_section", section_position: 2 }, 12), ev({ type: "finish_section", section_position: 2 }, 30),
    ]);
    expect(s.status).toBe("submitted");
  });

  it("warns once for leaving the window and locks the test the second time, even offline", () => {
    const warned = applyEvent(fresh, sections, ev({ type: "violation", kind: "tab_hidden" }, 1));
    expect(warned).toMatchObject({ warnings: 1, status: "active" });
    const locked = applyEvent(warned, sections, ev({ type: "violation", kind: "window_blur" }, 2));
    expect(locked.status).toBe("voided");
    // Nothing more can happen on a locked test.
    expect(applyEvent(locked, sections, ev({ type: "start_section", section_position: 1 }, 3))).toBe(locked);
  });

  it("never counts a resent violation twice", () => {
    expect(violationIsNew(0, 1)).toBe(true);
    expect(violationIsNew(1, 1)).toBe(false);
    expect(violationIsNew(1, 2)).toBe(true);
  });

  it("treats a replayed step as happening when the device says, but never in the future or before the previous step", () => {
    expect(replayClock(at(5), 0, T0 + 60 * 60_000)).toBe(T0 + 5 * 60_000);
    expect(replayClock(at(90), 0, T0 + 60 * 60_000)).toBe(T0 + 60 * 60_000);
    expect(replayClock(at(5), T0 + 8 * 60_000, T0 + 60 * 60_000)).toBe(T0 + 8 * 60_000);
  });
});

describe("the queue of unsent steps", () => {
  it("keeps only the latest answer to a question, in its original place", () => {
    let box = queueEvent({ seq: 0, events: [] }, { type: "answer", question_id: "q1", answer_text: "a" }, at(1));
    box = queueEvent(box, { type: "answer", question_id: "q1", answer_text: "ab" }, at(2));
    expect(box.events).toHaveLength(1);
    expect(box.events[0]).toMatchObject({ seq: 1, answer_text: "ab", at: at(2) });
    expect(pendingAnswer(box.events, "q1")?.answer_text).toBe("ab");
  });

  it("does not rewrite an answer that may already be on its way to the server", () => {
    let box = queueEvent({ seq: 0, events: [] }, { type: "answer", question_id: "q1", answer_text: "a" }, at(1));
    box = queueEvent(box, { type: "answer", question_id: "q1", answer_text: "ab" }, at(2), 1);
    expect(box.events.map((e) => e.seq)).toEqual([1, 2]);
  });

  it("keeps steps in the order they happened", () => {
    let box = queueEvent({ seq: 0, events: [] }, { type: "answer", question_id: "q1", selected_option_id: "opt_2" }, at(1));
    box = queueEvent(box, { type: "next", question_id: "q1" }, at(2));
    box = queueEvent(box, { type: "answer", question_id: "q2", selected_option_id: "opt_1" }, at(3));
    expect(box.events.map((e) => e.type)).toEqual(["answer", "next", "answer"]);
    expect(box.seq).toBe(3);
  });

  it("counts answered questions from the server plus what changed on the device", () => {
    expect([...mergedAnswered(["q1", "q2"], { q2: false, q3: true })].sort()).toEqual(["q1", "q3"]);
  });

  it("survives a closed tab and never carries over to another attempt's slot", () => {
    const mem = new Map<string, string>();
    const store = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); }, removeItem: (k: string) => { mem.delete(k); } };
    const slot = emptySlot("attempt-1");
    Object.assign(slot, queueEvent(slot, { type: "next", question_id: "q1" }, at(1)));
    slot.times.q1 = 42;
    expect(saveSlot(slot, store)).toBe(true);
    const back = loadSlot(store);
    expect(back).toMatchObject({ attemptId: "attempt-1", seq: 1, times: { q1: 42 } });
    expect(back?.events).toHaveLength(1);
    expect(loadSlot({ ...store, getItem: () => "not json" })).toBeNull();
  });
});
