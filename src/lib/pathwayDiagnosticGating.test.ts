import { describe, it, expect } from "vitest";
import { buildRoundRows } from "./pathwayDiagnosticGating";

const rounds = [{ id: "r1", round_order: 1, title: "A", kind: "technical" }, { id: "r2", round_order: 2, title: "B", kind: "behavioral" }];
const roster = [{ email: "a@x.com", full_name: "Ann" }, { email: "b@x.com", full_name: null }];
const att = (d: string, e: string, s: string, status: string) => ({ id: d + e, diagnostic_id: d, student_id: s, student_email: e, status, tier: null, technical_score: null, voice_transcript: [] });

describe("pathway diagnostic gating", () => {
  it("holds round 2 until reopened, and only completers can be reopened", () => {
    const rows = buildRoundRows({ rounds, roster, attempts: [att("r1", "a@x.com", "u1", "completed"), att("r1", "b@x.com", "u2", "in_progress")], access: [] });
    expect(rows[0].students.every((s) => s.open)).toBe(true);
    const [ann, b] = rows[1].students;
    expect(ann.eligible).toBe(true); expect(ann.open).toBe(false);
    expect(b.eligible).toBe(false);
  });
  it("marks a granted student open for that round only", () => {
    const rows = buildRoundRows({ rounds, roster, attempts: [att("r1", "a@x.com", "u1", "completed")], access: [{ diagnostic_id: "r2", student_id: "u1" }] });
    expect(rows[1].students[0].open).toBe(true);
    expect(rows[1].openCount).toBe(1);
  });
  it("ranks composite scores and preserves advisory-only review flags", () => {
    const rows = buildRoundRows({
      rounds: [rounds[0]], roster,
      attempts: [
        { ...att("r1", "a@x.com", "u1", "completed"), technical_score: 40, behavioral_score: 90, composite_score: 52.5, advisory_flags: ["low_technical", "score_discrepancy"] },
        { ...att("r1", "b@x.com", "u2", "completed"), technical_score: 80, behavioral_score: 80, composite_score: 80 },
      ], access: [],
    });
    expect(rows[0].students[0].rank).toBe(2);
    expect(rows[0].students[1].rank).toBe(1);
    expect(rows[0].students[0].advisoryFlags).toEqual(["low_technical", "score_discrepancy"]);
    expect(rows[0].students[0].status).toBe("completed");
  });
  it("shows suspended and under-review states", () => {
    const rows = buildRoundRows({ rounds, roster, attempts: [att("r1", "a@x.com", "u1", "completed"), att("r1", "b@x.com", "u2", "completed")],
      access: [{ diagnostic_id: "r2", student_id: "u1", status: "revoked" }, { diagnostic_id: "r2", student_id: "u2", status: "locked" }] });
    expect(rows[1].students[0].open).toBe(false);
    expect(rows[1].students[0].label).toBe("Round 2 Suspended");
    expect(rows[1].students[1].label).toBe("Round 2 Under Review");
  });
});
