import { describe, expect, it } from "vitest";
import { attemptExpiry, breakDeadline, SCREENING_BREAK_SECONDS } from "./screeningRunner";
import { sectionCompletionTime } from "../../supabase/functions/_shared/screening-timing";
import { clearDraft, mergeDrafts, readDraft, writeDraft } from "./screeningDrafts";

const at = (iso: string) => Date.parse(iso);
const none = { sectionDeadline: null, lastCompletedAt: null, windowEnd: null };

describe("unattended screening attempts", () => {
  it("gives a five-minute break between sections", () => {
    expect(SCREENING_BREAK_SECONDS).toBe(300);
    expect(breakDeadline("2026-12-14T11:09:30.000Z")).toBe("2026-12-14T11:14:30.000Z");
  });
  it("keeps the attempt open during the break and submits it once the break has run out", () => {
    const clock = { ...none, lastCompletedAt: "2026-12-14T11:09:30.000Z" };
    expect(attemptExpiry(clock, at("2026-12-14T11:14:00Z"))).toBeNull();
    expect(attemptExpiry(clock, at("2026-12-14T11:14:40Z"))).toBeNull(); // inside the 15-second allowance
    expect(attemptExpiry(clock, at("2026-12-14T11:14:46Z"))).toBe("break");
    expect(attemptExpiry(clock, at("2026-12-14T17:38:00Z"))).toBe("break");
  });
  it("treats a section left open past its time like a finished one", () => {
    const clock = { ...none, sectionDeadline: "2026-12-14T11:28:15.000Z" };
    expect(attemptExpiry(clock, at("2026-12-14T11:20:00Z"))).toBeNull();
    expect(attemptExpiry(clock, at("2026-12-14T11:30:00Z"))).toBeNull();
    expect(attemptExpiry(clock, at("2026-12-14T17:38:00Z"))).toBe("break");
  });
  it("never waits on a candidate who has not begun the first section, until the test closes", () => {
    expect(attemptExpiry(none, at("2026-12-14T17:38:00Z"))).toBeNull();
    expect(attemptExpiry({ ...none, windowEnd: "2026-12-14T12:00:00Z" }, at("2026-12-14T11:59:00Z"))).toBeNull();
    expect(attemptExpiry({ ...none, windowEnd: "2026-12-14T12:00:00Z" }, at("2026-12-14T12:00:01Z"))).toBe("window");
  });
  it("lets a running section finish after the test closes", () => {
    const clock = { sectionDeadline: "2026-12-14T12:20:00Z", lastCompletedAt: null, windowEnd: "2026-12-14T12:00:00Z" };
    expect(attemptExpiry(clock, at("2026-12-14T12:10:00Z"))).toBeNull();
  });
  it("never records a section as finished later than its own time limit", () => {
    expect(sectionCompletionTime("2026-12-14T11:28:15.000Z", at("2026-12-14T17:38:00Z"))).toBe("2026-12-14T11:28:15.000Z");
    expect(sectionCompletionTime("2026-12-14T11:28:15.000Z", at("2026-12-14T11:20:00Z"))).toBe("2026-12-14T11:20:00.000Z");
  });
});

describe("answers kept on the device", () => {
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; };
  const saved = { question_id: "q1", selected_option_id: null, answer_text: "old", code: null, language: null, has_audio: false, time_spent_seconds: 40 };

  it("restores unsent work over the last saved answer and keeps its recorded time", () => {
    const s = memory();
    writeDraft("a1", "q1", { answer_text: "newer text" }, s);
    writeDraft("a1", "q2", { code: "print(1)", language: "python" }, s);
    const merged = mergeDrafts("a1", ["q1", "q2", "q3"], [saved], s);
    expect(merged.find((a) => a.question_id === "q1")).toMatchObject({ answer_text: "newer text", time_spent_seconds: 40 });
    expect(merged.find((a) => a.question_id === "q2")).toMatchObject({ code: "print(1)", language: "python", has_audio: false });
    expect(merged.find((a) => a.question_id === "q3")).toBeUndefined();
  });
  it("uses the saved answer once the device copy is cleared, and never another attempt's copy", () => {
    const s = memory();
    writeDraft("a1", "q1", { answer_text: "newer text" }, s);
    expect(mergeDrafts("retake", ["q1"], [saved], s)[0].answer_text).toBe("old");
    clearDraft("a1", "q1", s);
    expect(readDraft("a1", "q1", s)).toBeNull();
    expect(mergeDrafts("a1", ["q1"], [saved], s)[0].answer_text).toBe("old");
  });
  it("ignores unreadable device data", () => {
    const s = memory();
    s.setItem("screening-draft:a1:q1", "{not json");
    expect(mergeDrafts("a1", ["q1"], [saved], s)[0].answer_text).toBe("old");
  });
});
