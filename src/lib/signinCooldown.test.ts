import { describe, it, expect } from "vitest";
import { cooldownRemainingSeconds, clientIp } from "./signinCooldown";

const now = Date.parse("2026-12-09T12:00:00Z");
const ago = (s: number) => new Date(now - s * 1000).toISOString();

describe("sign-in cooldown", () => {
  it("allows 4 failures", () => {
    expect(cooldownRemainingSeconds([ago(10), ago(20), ago(30), ago(40)], now)).toBe(0);
  });
  it("locks for 10 minutes after the 5th failure", () => {
    expect(cooldownRemainingSeconds([ago(0), ago(1), ago(2), ago(3), ago(4)], now)).toBe(600 - 4);
  });
  it("ignores failures older than 10 minutes", () => {
    expect(cooldownRemainingSeconds([ago(0), ago(1), ago(2), ago(3), ago(601)], now)).toBe(0);
  });
  it("reads the first forwarded IP", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
  });
});
