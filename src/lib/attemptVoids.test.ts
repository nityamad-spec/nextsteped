import { describe, it, expect, vi, beforeEach } from "vitest";

const state: {
  insertError: unknown;
  count: number;
  rows: Array<{ ref_key: string | null }>;
  calls: Array<{ method: string; args: unknown[] }>;
  updateError: unknown;
} = {
  insertError: null,
  count: 0,
  rows: [],
  calls: [],
  updateError: null,
};

vi.mock("@/integrations/supabase/client", () => {
  const builder = (result: () => unknown) => {
    const chain: Record<string, unknown> = {};
    const self = new Proxy(chain, {
      get(_t, prop: string) {
        if (prop === "then") {
          return (resolve: (v: unknown) => void) => resolve(result());
        }
        return (...args: unknown[]) => {
          state.calls.push({ method: prop, args });
          return self;
        };
      },
    });
    return self;
  };
  return {
    supabase: {
      rpc: async (name: string, args: unknown) => {
        state.calls.push({ method: name, args: [args] });
        return name === "record_academic_assessment_void"
          ? { data: { voidCount: state.count }, error: state.insertError }
          : { data: 2, error: state.updateError };
      },
      from: () => ({
        insert: () => Promise.resolve({ error: state.insertError }),
        select: () => builder(() => ({ data: state.rows, count: state.count, error: null })),
        update: (...args: unknown[]) => {
          state.calls.push({ method: "update", args });
          return builder(() => ({ error: state.updateError }));
        },
      }),
    },
  };
});

import { recordAttemptVoid, countAttemptVoids, fetchVoidCounts, clearVoids, VOID_LOCK_THRESHOLD } from "./attemptVoids";

describe("attemptVoids", () => {
  beforeEach(() => {
    state.insertError = null;
    state.count = 0;
    state.rows = [];
    state.calls = [];
    state.updateError = null;
  });


  it("locks only on the second void", () => {
    expect(VOID_LOCK_THRESHOLD).toBe(2);
    expect(1 >= VOID_LOCK_THRESHOLD).toBe(false);
    expect(2 >= VOID_LOCK_THRESHOLD).toBe(true);
  });

  it("returns null without student or course", async () => {
    expect(await recordAttemptVoid({ studentId: "", courseId: "c", assessmentType: "diagnostic", reason: "blur" })).toBeNull();
    expect(await countAttemptVoids({ studentId: "s", courseId: "", assessmentType: "diagnostic" })).toBe(0);
  });

  it("records a void and returns the new count", async () => {
    state.count = 1;
    const n = await recordAttemptVoid({ studentId: "s", courseId: "c", assessmentType: "diagnostic", reason: "blur" });
    expect(n).toBe(1);
  });

  it("returns null when the insert fails", async () => {
    state.insertError = { message: "denied" };
    const n = await recordAttemptVoid({ studentId: "s", courseId: "c", assessmentType: "exam", refKey: "e1", reason: "fullscreen" });
    expect(n).toBeNull();
  });

  it("groups counts by ref_key, treating null as the empty key", async () => {
    state.rows = [{ ref_key: "1" }, { ref_key: "1" }, { ref_key: null }];
    const map = await fetchVoidCounts({ studentId: "s", courseId: "c", assessmentType: "weekly_quiz" });
    expect(map).toEqual({ "1": 2, "": 1 });
  });
});

describe("cleared voids", () => {
  beforeEach(() => {
    state.calls = [];
    state.rows = [];
    state.updateError = null;
  });

  it("ignores cleared rows when counting", async () => {
    await countAttemptVoids({ studentId: "s", courseId: "c", assessmentType: "diagnostic" });
    expect(state.calls.some(c => c.method === "is" && c.args[0] === "cleared_at" && c.args[1] === null)).toBe(true);
  });

  it("ignores cleared rows when grouping by ref_key", async () => {
    await fetchVoidCounts({ studentId: "s", courseId: "c", assessmentType: "weekly_quiz" });
    expect(state.calls.some(c => c.method === "is" && c.args[0] === "cleared_at" && c.args[1] === null)).toBe(true);
  });

  it("reopens selected students through the server without client-supplied audit fields", async () => {
    const res = await clearVoids({ courseId: "c", studentIds: ["s1", "s2"], clearedBy: "t1" });
    expect(res.error).toBeNull();
    expect(state.calls.find(c => c.method === "clear_academic_assessment_voids")?.args[0]).toEqual({ _course_id: "c", _student_ids: ["s1", "s2"], _ids: undefined });
    expect(state.calls.some(c => c.method === "update")).toBe(false);
  });

  it("refuses to clear without a target", async () => {
    const res = await clearVoids({ courseId: "c" });
    expect(res.error).toBeTruthy();
    expect(state.calls.some(c => c.method === "update")).toBe(false);
  });

  it("surfaces update errors", async () => {
    state.updateError = { message: "denied" };
    const res = await clearVoids({ courseId: "c", ids: ["v1"] });
    expect(res.error).toBe("denied");
  });
});

describe("shared lock rule", () => {
  it("routes pathway bulk reopening only to its own server action", async () => {
    state.calls = []; state.updateError = null;
    const { reopenProctoringLocks } = await import("./attemptVoids");
    expect(await reopenProctoringLocks({ scope: "pathway", diagnosticId: "d1", studentIds: ["s1", "s2"] })).toEqual({ clearedCount: 2, error: null });
    expect(state.calls).toEqual([{ method: "clear_path_diagnostic_voids_bulk", args: [{ _diagnostic_id: "d1", _student_ids: ["s1", "s2"] }] }]);
  });
  it("locks courses and pathways at the same void count", async () => {
    const m = await import("./attemptVoids");
    expect(m.ALLOWED_PROCTOR_WARNINGS).toBe(1);
    expect(m.isVoidLocked(1)).toBe(false);
    expect(m.isVoidLocked(2)).toBe(true);
    const p = await import("./pathwayProctoring");
    expect(p.PATHWAY_VOID_LOCK_THRESHOLD).toBe(m.VOID_LOCK_THRESHOLD);
  });
});
