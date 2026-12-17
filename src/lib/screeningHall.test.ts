import { describe, expect, it } from "vitest";
import { ACCESS_CODES_OFF_NEEDS_HALL, accessCodesOffIssue, hallOnlyTest, hallCodeCheck, hallCodeIssue, normalizeHallCode, randomHallCode } from "./screeningHall";

describe("exam hall code at sign-in", () => {
  it("is not asked for when the test has none", () => {
    expect(hallCodeCheck(null, undefined)).toBe("not_needed");
    expect(hallCodeCheck("", "ANYTHING")).toBe("not_needed");
  });
  it("is asked for as a second step when the test has one", () => {
    expect(hallCodeCheck("HALL42", undefined)).toBe("required");
    expect(hallCodeCheck("HALL42", "   ")).toBe("required");
  });
  it("refuses a wrong code", () => {
    expect(hallCodeCheck("HALL42", "HALL43")).toBe("invalid");
  });
  it("accepts the right code whatever the capitals or spaces", () => {
    expect(hallCodeCheck("HALL42", "hall 42")).toBe("ok");
  });
});

describe("exam hall code set by the admin", () => {
  it("is stored in capitals without spaces", () => {
    expect(normalizeHallCode(" hall 42 ")).toBe("HALL42");
  });
  it("must be 4 to 12 letters or numbers", () => {
    expect(hallCodeIssue("abc")).toBeTruthy();
    expect(hallCodeIssue("ABCDEFGHIJKLM")).toBeTruthy();
    expect(hallCodeIssue("HALL-42")).toBeTruthy();
    expect(hallCodeIssue("hall42")).toBeNull();
  });
  it("generates a code that can be saved", () => {
    expect(hallCodeIssue(randomHallCode())).toBeNull();
  });
});

describe("student access codes switched off", () => {
  it("cannot be switched off for a test without an exam hall code", () => {
    expect(accessCodesOffIssue(null)).toBe(ACCESS_CODES_OFF_NEEDS_HALL);
    expect(accessCodesOffIssue("  ")).toBe(ACCESS_CODES_OFF_NEEDS_HALL);
    expect(accessCodesOffIssue("HALL42")).toBeNull();
  });
  const off = { id: "off", status: "published", hall_code: "HALL42", require_access_code: false };
  const on = { id: "on", status: "published", hall_code: "HALL42", require_access_code: true };
  it("lets a candidate in with the right hall code and no access code", () => {
    expect(hallOnlyTest([off], "hall 42")?.id).toBe("off");
  });
  it("refuses a wrong or missing hall code", () => {
    expect(hallOnlyTest([off], "HALL43")).toBeNull();
    expect(hallOnlyTest([off], undefined)).toBeNull();
  });
  it("still demands the access code on a test that requires one", () => {
    expect(hallOnlyTest([on], "HALL42")).toBeNull();
    expect(hallOnlyTest([on, off], "HALL42")?.id).toBe("off");
  });
});
