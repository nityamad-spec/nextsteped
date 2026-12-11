import { describe, expect, it } from "vitest";
import { resultCsv, type ScreeningResult } from "./screeningResults";

const row: ScreeningResult = {
  candidate_id: "candidate", attempt_id: "attempt", full_name: "Candidate One", email: "one@example.com",
  candidate_ref: "C-1", attempt_number: 2, set_id: "set_2", set_label: "Form B", evaluation_status: "completed",
  section_scores: [{ id: "section", title: "Core", score: 90, weight: 100, minimum: null, done: 1, total: 1 }],
  composite_score: 90, sectional_pass: true, rank: 1, percentile: 100, qualified: true, warning_count: 0,
  submitted_at: "2026-12-11T00:00:00Z",
};

describe("screening result export", () => {
  it("includes the assigned whole-test set", () => {
    const csv = resultCsv([row]);
    expect(csv.split("\r\n")[0]).toContain('"Attempt","Set","Rank"');
    expect(csv.split("\r\n")[1]).toContain('"2","Form B","1"');
  });
});
