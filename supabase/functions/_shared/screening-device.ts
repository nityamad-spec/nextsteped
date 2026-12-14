/**
 * One screening attempt, one browser. Shared by the candidate service and the browser;
 * public.screening_expired_candidates mirrors the reopen numbers in SQL for the admin sweep.
 */
import { SCREENING_GRACE_MS } from './screening-timing.ts';

/** How long a candidate has to reopen a closed or reloaded test page in the same browser. */
export const SCREENING_REOPEN_SECONDS = 30;

export type ScreeningClosedReason = 'left_window' | 'other_device';

/**
 * Who is signing in to an attempt that is still running. The lock starts at the first sign-in:
 * - bind: nothing is tied yet, so this browser becomes the attempt's browser.
 * - same: the browser the attempt is tied to.
 * - other_device: any other browser or device; the attempt is submitted as it stands.
 */
export function deviceCheck(boundHash: string | null | undefined, deviceHash: string): 'bind' | 'same' | 'other_device' {
  if (!boundHash) return 'bind';
  return boundHash === deviceHash ? 'same' : 'other_device';
}

/**
 * When the test page went away: the earlier of what the server was told and what the device kept
 * (the device's copy covers a page closed without a connection). Times in the future are ignored.
 */
export function earliestLeave(serverLeftAt: string | null | undefined, deviceLeftAt: string | null | undefined, nowMs: number): number | null {
  const times = [serverLeftAt, deviceLeftAt].map((v) => (v ? Date.parse(v) : NaN)).filter((t) => Number.isFinite(t) && t <= nowMs);
  return times.length ? Math.min(...times) : null;
}

/** True once a closed page has stayed closed past the reopen allowance (plus the slow-connection allowance). */
export function leftTooLong(leftMs: number, nowMs: number): boolean {
  return nowMs - leftMs > SCREENING_REOPEN_SECONDS * 1000 + SCREENING_GRACE_MS;
}

/** Shown wherever a phone or tablet is turned away. */
export const DESKTOP_ONLY_MESSAGE = 'Screening tests can only be taken on a desktop or laptop computer. Phones and tablets are not supported.';

const HANDHELD_UA = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|BB10|IEMobile|Windows Phone|Opera Mini|Opera Mobi|Silk\/|Kindle|PlayBook/i;

/**
 * True when the browser says it is a phone or tablet: by its name, or by the hints Chromium browsers send
 * with every request (`sec-ch-ua-mobile`, `sec-ch-ua-platform`). This is all the server can see.
 */
export function isHandheldUserAgent(userAgent: string | null | undefined, hints: { mobile?: string | null; platform?: string | null } = {}): boolean {
  if (HANDHELD_UA.test(userAgent ?? '')) return true;
  if ((hints.mobile ?? '').trim() === '?1') return true;
  return /Android|iOS/i.test(hints.platform ?? '');
}

/** What the page can tell about the device it runs on. */
export interface DeviceSignals {
  userAgent: string;
  platform?: string;
  maxTouchPoints?: number;
  /** The main pointer is a finger (`pointer: coarse`). */
  coarsePointer?: boolean;
  /** The main pointer can hover (`hover: hover`), as a mouse or trackpad can. */
  canHover?: boolean;
  /** The shorter side of the physical screen, in CSS pixels. */
  screenShortSide?: number;
}

/**
 * Phones and tablets, including ones asking for the "desktop site" (which hide their name): an iPad reports itself
 * as a Mac but has a touch screen; other handhelds have a finger as the main pointer and cannot hover, or a
 * phone-sized screen. A laptop with a touch screen keeps a mouse or trackpad as its main pointer and is allowed,
 * whatever its screen size (owner decision: small laptops are not turned away).
 */
export function isHandheldDevice(s: DeviceSignals): boolean {
  if (isHandheldUserAgent(s.userAgent)) return true;
  const touch = (s.maxTouchPoints ?? 0) > 1;
  if (!touch) return false;
  if (/Mac/i.test(s.platform ?? '') || /Macintosh/i.test(s.userAgent)) return true;
  if (s.coarsePointer && !s.canHover) return true;
  return (s.screenShortSide ?? Infinity) < 600;
}
