import { describe, it, expect } from "vitest";
import { parseRosterEmails, validatePathSchedule } from "./pathEnrollment";

describe("validatePathSchedule", () => {
  it("requires both dates when not self-paced", () => expect(validatePathSchedule("2026-01-01", null, false)).not.toBeNull());
  it("allows missing dates when self-paced", () => expect(validatePathSchedule(null, null, true)).toBeNull());
  it("rejects end before start", () => expect(validatePathSchedule("2026-02-01", "2026-01-01", true)).not.toBeNull());
});
describe("parseRosterEmails", () => {
  it("dedupes and lowercases, counting invalid", () => expect(parseRosterEmails("A@x.com, a@x.com bad@x")).toEqual({ valid: ["a@x.com"], invalid: 1 }));
});
