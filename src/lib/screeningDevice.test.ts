import { describe, expect, it } from "vitest";
import { deviceCheck, earliestLeave, isHandheldDevice, isHandheldUserAgent, leftTooLong, SCREENING_REOPEN_SECONDS } from "../../supabase/functions/_shared/screening-device";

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

const UA = {
  windows: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  mac: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
  chromebook: "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  linux: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1",
  androidPhone: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  androidTablet: "Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ipadOld: "Mozilla/5.0 (iPad; CPU OS 15_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/15.0 Mobile/15E148 Safari/604.1",
};

describe("screening tests are for desktop and laptop browsers only", () => {
  it.each([UA.iphone, UA.androidPhone, UA.androidTablet, UA.ipadOld])("turns away phones and tablets by name: %s", (ua) => {
    expect(isHandheldUserAgent(ua)).toBe(true);
    expect(isHandheldDevice({ userAgent: ua })).toBe(true);
  });
  it.each([UA.windows, UA.mac, UA.chromebook, UA.linux])("lets desktop and laptop browsers in: %s", (ua) => {
    expect(isHandheldUserAgent(ua)).toBe(false);
    expect(isHandheldDevice({ userAgent: ua, maxTouchPoints: 0, coarsePointer: false, canHover: true, screenShortSide: 768 })).toBe(false);
  });
  it("turns away a browser that reports itself as mobile or Android in its request hints", () => {
    expect(isHandheldUserAgent(UA.linux, { mobile: "?1" })).toBe(true);
    expect(isHandheldUserAgent(UA.linux, { mobile: "?0", platform: '"Android"' })).toBe(true);
    expect(isHandheldUserAgent(UA.windows, { mobile: "?0", platform: '"Windows"' })).toBe(false);
  });
  it("turns away an iPad even though it calls itself a Mac", () => {
    expect(isHandheldDevice({ userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 5, coarsePointer: true, canHover: false, screenShortSide: 820 })).toBe(true);
    // An iPad with a keyboard and trackpad attached is still a tablet.
    expect(isHandheldDevice({ userAgent: UA.mac, platform: "MacIntel", maxTouchPoints: 5, coarsePointer: false, canHover: true, screenShortSide: 1024 })).toBe(true);
  });
  it("turns away a phone or tablet asking for the desktop site", () => {
    expect(isHandheldDevice({ userAgent: UA.linux, platform: "Linux armv81", maxTouchPoints: 5, coarsePointer: true, canHover: false, screenShortSide: 800 })).toBe(true);
    expect(isHandheldDevice({ userAgent: UA.linux, platform: "Linux armv81", maxTouchPoints: 5, coarsePointer: false, canHover: true, screenShortSide: 412 })).toBe(true);
  });
  it("allows a laptop with a touch screen", () => {
    expect(isHandheldDevice({ userAgent: UA.windows, platform: "Win32", maxTouchPoints: 10, coarsePointer: false, canHover: true, screenShortSide: 768 })).toBe(false);
  });
  it("allows a laptop with a small screen", () => {
    expect(isHandheldDevice({ userAgent: UA.windows, platform: "Win32", maxTouchPoints: 0, coarsePointer: false, canHover: true, screenShortSide: 512 })).toBe(false);
  });
});
