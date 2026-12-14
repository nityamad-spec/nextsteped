import type { OfflineEvent } from "../../supabase/functions/_shared/screening-offline";

export {
  applyEvent, breakExpired, mergedAnswered, pendingAnswer, queueEvent, SYNC_BATCH,
  type AnswerFields, type LocalAttempt, type OfflineAction, type OfflineEvent, type OfflineSection,
} from "../../supabase/functions/_shared/screening-offline";

/**
 * Everything the candidate's device keeps for the test in progress: the steps not yet confirmed by the server,
 * which questions they have answered and the time spent on each. One slot per browser, tied to one attempt, so a
 * retake never picks up an earlier attempt's steps.
 */
export interface OutboxSlot {
  attemptId: string; seq: number; events: OfflineEvent[];
  touched: Record<string, boolean>; times: Record<string, number>;
  /** When the test page was last closed or reloaded, kept so a page closed without a connection is still counted. */
  leftAt?: string | null;
}
type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const KEY = "screening-outbox";
const store = (): Store | null => { try { return window.localStorage; } catch { return null; } };

export const emptySlot = (attemptId: string): OutboxSlot => ({ attemptId, seq: 0, events: [], touched: {}, times: {} });

export function loadSlot(s: Store | null = store()): OutboxSlot | null {
  try {
    const v = JSON.parse(s?.getItem(KEY) ?? "null");
    if (!v || typeof v.attemptId !== "string" || !Array.isArray(v.events)) return null;
    return { attemptId: v.attemptId, seq: Number(v.seq) || 0, events: v.events, touched: v.touched ?? {}, times: v.times ?? {}, leftAt: typeof v.leftAt === "string" ? v.leftAt : null };
  } catch { return null; }
}

/** Returns false when the device refused the write (storage full or blocked); the page then relies on the connection alone. */
export function saveSlot(slot: OutboxSlot, s: Store | null = store()): boolean {
  try { if (!s) return false; s.setItem(KEY, JSON.stringify(slot)); return true; } catch { return false; }
}

const DEVICE_KEY = "screening-device";
const randomHex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes))).map((x) => x.toString(16).padStart(2, "0")).join("");
let memoryDevice: string | null = null;

/**
 * The key that identifies this browser to the test. It is kept for as long as the browser keeps its storage, so a
 * reload or a reopened tab is the same device, while another browser, a private window or cleared storage is not.
 */
export function deviceKey(s: Store | null = store()): string {
  try {
    const saved = s?.getItem(DEVICE_KEY);
    if (saved && /^[a-f0-9]{64}$/.test(saved)) return saved;
    const made = randomHex(32);
    if (s) { s.setItem(DEVICE_KEY, made); return made; }
  } catch { /* storage blocked: the key lasts only as long as this page */ }
  return (memoryDevice ??= randomHex(32));
}

/** Identifies one load of the test page, so a closing report from an earlier load is never mistaken for this one. */
export const newPageId = () => randomHex(16);
