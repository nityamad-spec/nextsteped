import { describe, expect, it } from "vitest";
import { deviceCheck, earliestLeave, leftTooLong, SCREENING_REOPEN_SECONDS } from "../../supabase/functions/_shared/screening-device";

const at = (iso: string) => Date.parse(iso);

describe("one device per screening attempt", () => {
  it("ties the attempt to the browser that signs in first", () => {
    expect(deviceCheck(null, "a")).toBe("bind");
  });
  it("lets the same browser back in", () => {
    expect(deviceCheck("a", "a")).toBe("same");
  });
  it("treats any other browser or device as a switch, from sign-in onwards", () => {
    expect(deviceCheck("a", "b")).toBe("other_device");
  });
});

describe("closing the test window", () => {
  it("allows 30 seconds to reopen", () => {
    expect(SCREENING_REOPEN_SECONDS).toBe(30);
    const left = at("2026-12-15T10:00:00Z");
    expect(leftTooLong(left, at("2026-12-15T10:00:20Z"))).toBe(false);
    expect(leftTooLong(left, at("2026-12-15T10:00:30Z"))).toBe(false);
  });
  it("does not count a slow reload against the candidate", () => {
    expect(leftTooLong(at("2026-12-15T10:00:00Z"), at("2026-12-15T10:00:44Z"))).toBe(false);
  });
  it("submits the test once the window has stayed closed longer", () => {
    expect(leftTooLong(at("2026-12-15T10:00:00Z"), at("2026-12-15T10:00:46Z"))).toBe(true);
    expect(leftTooLong(at("2026-12-15T10:00:00Z"), at("2026-12-15T10:20:00Z"))).toBe(true);
  });
  it("uses the earliest known closing time, including one kept on the device while offline", () => {
    const now = at("2026-12-15T10:10:00Z");
    expect(earliestLeave(null, null, now)).toBeNull();
    expect(earliestLeave("2026-12-15T10:05:00Z", null, now)).toBe(at("2026-12-15T10:05:00Z"));
    expect(earliestLeave(null, "2026-12-15T10:02:00Z", now)).toBe(at("2026-12-15T10:02:00Z"));
    expect(earliestLeave("2026-12-15T10:05:00Z", "2026-12-15T10:02:00Z", now)).toBe(at("2026-12-15T10:02:00Z"));
  });
  it("ignores a closing time in the future or one that is not a date", () => {
    const now = at("2026-12-15T10:10:00Z");
    expect(earliestLeave(null, "2026-12-15T11:00:00Z", now)).toBeNull();
    expect(earliestLeave(null, "nonsense", now)).toBeNull();
  });
});
