import { useCallback, useEffect, useRef, useState } from "react";
import { callRunner, RunnerError, type RunnerBundle, type RunnerSnapshot } from "@/lib/screeningRunner";
import {
  applyEvent, breakExpired, emptySlot, loadSlot, newPageId, pendingAnswer, queueEvent, saveSlot, SYNC_BATCH,
  type LocalAttempt, type OfflineAction, type OfflineEvent, type OutboxSlot,
} from "@/lib/screeningOutbox";

type SyncReply = (RunnerSnapshot & { acked_seq: number }) | { acked_seq: number; attempt_id: string; status?: undefined };

const localFromSnapshot = (s: RunnerSnapshot, previous: LocalAttempt | null): LocalAttempt => ({
  status: s.status, position: s.section?.position ?? previous?.position ?? 1, started: !!s.section?.started,
  deadline: s.section?.deadline ?? null, questionNumber: s.section?.question_number ?? 1,
  breakDeadline: s.section?.break_deadline ?? null, warnings: s.warnings, allowedWarnings: s.allowed_warnings,
});

/**
 * The candidate's test session. Every step in a written section is applied on the page at once and queued on the
 * device, then sent in order whenever a connection is available; the server replays the steps and its answer
 * replaces the page's view as soon as nothing is left waiting. Spoken sections use `run`, which needs a connection.
 */
export function useScreeningSession(token: string | null, onSessionEnded: () => void) {
  const [snap, setSnapState] = useState<RunnerSnapshot | null>(null);
  const [bundle, setBundleState] = useState<RunnerBundle | null>(null);
  const [local, setLocalState] = useState<LocalAttempt | null>(null);
  const [pending, setPending] = useState<OfflineEvent[]>([]);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  const [error, setError] = useState<string | null>(null);

  const slot = useRef<OutboxSlot | null>(null);
  const snapRef = useRef<RunnerSnapshot | null>(null);
  const bundleRef = useRef<RunnerBundle | null>(null);
  const localRef = useRef<LocalAttempt | null>(null);
  const clock = useRef({ offset: 0, server: 0, perf: 0 });
  const sentThrough = useRef(0);
  const inFlight = useRef<Promise<boolean> | null>(null);
  const flushTimer = useRef<ReturnType<typeof setTimeout>>();
  const persistTimer = useRef<ReturnType<typeof setTimeout>>();
  // This page load, and whether the server still has to be told that it opened (or came back).
  const pageId = useRef(newPageId());
  const resume = useRef(true);
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const endedRef = useRef(onSessionEnded);
  endedRef.current = onSessionEnded;

  const setLocal = useCallback((l: LocalAttempt | null) => { localRef.current = l; setLocalState(l); }, []);
  const persist = useCallback(() => { clearTimeout(persistTimer.current); if (slot.current) saveSlot(slot.current); }, []);
  const persistSoon = useCallback(() => { clearTimeout(persistTimer.current); persistTimer.current = setTimeout(persist, 250); }, [persist]);

  /** Server time now. Uses a clock that cannot be moved by changing the device's date and time. */
  const now = useCallback(() => {
    const c = clock.current;
    return Math.max(Date.now() + c.offset, c.server ? c.server + (performance.now() - c.perf) : 0);
  }, []);

  const accept = useCallback((s: RunnerSnapshot) => {
    if (s.server_now) { const server = Date.parse(s.server_now); clock.current = { offset: server - Date.now(), server, perf: performance.now() }; }
    snapRef.current = s; setSnapState(s);
    if (!slot.current || slot.current.attemptId !== s.attempt_id) {
      // Kept from the previous page load until the server has checked it, even if this device held nothing else.
      const leftAt = slot.current?.attemptId === s.attempt_id ? slot.current.leftAt : null;
      slot.current = { ...emptySlot(s.attempt_id), leftAt }; sentThrough.current = 0;
      setPending([]); setTouched({}); persist();
    }
    // The server's view wins whenever the device has nothing left to tell it.
    if (!slot.current.events.length) setLocal(localFromSnapshot(s, localRef.current));
  }, [persist, setLocal]);

  /** Sends waiting steps in order. Resolves true once nothing is left unsent. `force` asks the server even with nothing to send. */
  const flush = useCallback((opts: { keepalive?: boolean; force?: boolean } = {}): Promise<boolean> => {
    if (inFlight.current) return inFlight.current;
    const job = (async () => {
      let force = !!opts.force || !snapRef.current;
      try {
        for (;;) {
          const t = tokenRef.current;
          if (!t) return false;
          const s = slot.current;
          const batch = s ? s.events.slice(0, SYNC_BATCH) : [];
          if (!batch.length && !force) return true;
          force = false;
          const more = !!s && s.events.length > batch.length;
          if (batch.length) sentThrough.current = Math.max(sentThrough.current, batch[batch.length - 1].seq);
          const opening = resume.current;
          const r = await callRunner<SyncReply>({ action: "sync", token: t, attempt_id: s?.attemptId ?? null, events: batch, more,
            ...(opening ? { resume: true, page_id: pageId.current, left_at: s?.leftAt ?? null } : {}) }, { keepalive: opts.keepalive });
          if (s && slot.current === s) {
            s.events = s.events.filter((e) => e.seq > r.acked_seq);
            // The server has seen that this page is open again, so the closing time has done its job.
            if (opening && !more) s.leftAt = null;
            setPending(s.events); persist();
          }
          if (opening && !more) resume.current = false;
          setOffline(false); setError(null);
          if (r.status) accept(r as RunnerSnapshot);
        }
      } catch (e) {
        if (e instanceof RunnerError && e.status === 401) endedRef.current();
        // The server answered but refused: show why. Anything else means the connection is down; the steps stay queued.
        else if (e instanceof RunnerError && e.status >= 400 && e.status < 500) setError(e.message);
        else setOffline(true);
        return false;
      } finally { inFlight.current = null; }
    })();
    inFlight.current = job;
    return job;
  }, [accept, persist]);

  /** Applies a step on the page at once and queues it for the server. */
  const act = useCallback((action: OfflineAction, delayMs = 0) => {
    const s = slot.current, l = localRef.current, b = bundleRef.current;
    if (!s || !l || !b || l.status !== "active") return;
    const at = new Date(now()).toISOString();
    const stamped = action.type === "violation" ? { ...action, n: l.warnings + 1 } : action;
    const next = queueEvent(s, stamped, at, sentThrough.current);
    s.seq = next.seq; s.events = next.events;
    setPending(s.events);
    setLocal(applyEvent(l, b.sections, { ...stamped, seq: next.seq, at } as OfflineEvent));
    // Steps that change the candidate's place are written to the device straight away; typing is written shortly after.
    if (action.type === "answer" && delayMs) persistSoon(); else persist();
    clearTimeout(flushTimer.current);
    flushTimer.current = setTimeout(() => { void flush(); }, delayMs);
  }, [flush, now, persist, persistSoon, setLocal]);

  /** A step that needs the server (spoken sections, sample runs): first sends everything waiting, then calls. */
  const drain = useCallback(async () => {
    while (inFlight.current) await inFlight.current;
    return slot.current?.events.length ? flush() : true;
  }, [flush]);
  const run = useCallback(async (body: Record<string, unknown>) => {
    const t = tokenRef.current;
    if (!t) return;
    if (!(await drain())) { setError("This step needs an internet connection. Reconnect, then try again."); return; }
    try { accept(await callRunner({ ...body, token: t })); setError(null); setOffline(false); }
    catch (e) {
      if (e instanceof RunnerError && e.status === 401) endedRef.current();
      setError(e instanceof RunnerError ? e.message : "This step needs an internet connection. Reconnect, then try again.");
      if (!(e instanceof RunnerError)) setOffline(true);
    }
  }, [accept, drain]);

  const touch = useCallback((id: string, answered: boolean) => {
    const s = slot.current;
    if (!s || s.touched[id] === answered) return;
    s.touched = { ...s.touched, [id]: answered };
    setTouched(s.touched); persistSoon();
  }, [persistSoon]);
  /** Background time on a question: counted on the device, sent with the answer and when the question is left. */
  const seedTime = useCallback((id: string, seconds: number) => { const s = slot.current; if (s && s.times[id] === undefined) s.times[id] = seconds; }, []);
  const tickTime = useCallback((id: string) => {
    const s = slot.current;
    if (!s) return;
    s.times[id] = (s.times[id] ?? 0) + 1;
    if (s.times[id] % 5 === 0) persistSoon();
  }, [persistSoon]);
  const timeOf = useCallback((id: string) => slot.current?.times[id] ?? 0, []);
  const answerWaiting = useCallback((id: string) => pendingAnswer(slot.current?.events ?? [], id), []);

  /** Between sections: once the break has run out the test is over, with or without a connection. */
  const checkBreak = useCallback(() => {
    const l = localRef.current;
    if (l && breakExpired(l, now())) setLocal({ ...l, status: "submitted", breakDeadline: null });
    void flush({ force: true });
  }, [flush, now, setLocal]);

  // Opening (or reopening) the test: first hand over anything this device still holds, then take the server's view.
  useEffect(() => {
    snapRef.current = null; setSnapState(null); setLocal(null);
    bundleRef.current = null; setBundleState(null);
    setError(null);
    if (!token) return;
    slot.current = loadSlot(); sentThrough.current = 0; resume.current = true;
    setPending(slot.current?.events ?? []); setTouched(slot.current?.touched ?? {});
    void flush({ force: true });
  }, [token, flush, setLocal]);

  // The whole test is fetched once, while there is a connection.
  const attemptId = snap?.status === "active" ? snap.attempt_id : null;
  useEffect(() => {
    if (!token || !attemptId || bundleRef.current?.attempt_id === attemptId) return;
    let stop = false;
    const load = async () => {
      try {
        const b = await callRunner<RunnerBundle>({ action: "bundle", token });
        if (!stop) { bundleRef.current = b; setBundleState(b); }
      } catch (e) { if (e instanceof RunnerError && e.status === 401) endedRef.current(); }
    };
    void load();
    const again = setInterval(() => { if (!bundleRef.current) void load(); }, 5000);
    return () => { stop = true; clearInterval(again); };
  }, [token, attemptId]);

  // Keep trying while anything is unsent or the page and the server disagree; send at once when the connection returns.
  useEffect(() => {
    if (!token) return;
    const due = () => !snapRef.current || !!slot.current?.events.length || (!!localRef.current && localRef.current.status !== snapRef.current.status);
    const retry = setInterval(() => { if (due()) void flush({ force: true }); }, 5000);
    const online = () => { setOffline(false); void flush({ force: due() }); };
    const lost = () => setOffline(true);
    // Closing or hiding the page: write the device copy now and try to send in a request that outlives the page.
    const hide = () => { persist(); if (slot.current?.events.length) void flush({ keepalive: true }); };
    const onVisibility = () => { if (document.visibilityState === "hidden") hide(); };
    // The page is going away (closed, reloaded or navigated): note when on the device and tell the server, which
    // submits the test unless this browser reopens it within the allowance.
    const leave = () => {
      if (slot.current && localRef.current?.status === "active") slot.current.leftAt = new Date(now()).toISOString();
      hide();
      if (localRef.current?.status === "active") void callRunner({ action: "leave", token, page_id: pageId.current }, { keepalive: true }).catch(() => undefined);
    };
    // Brought back without reloading (browser Back/Forward): say so, or the server would still count it as closed.
    const back = (e: PageTransitionEvent) => { if (e.persisted) { resume.current = true; void flush({ force: true }); } };
    window.addEventListener("online", online); window.addEventListener("offline", lost);
    window.addEventListener("pagehide", leave); window.addEventListener("pageshow", back); document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(retry);
      window.removeEventListener("online", online); window.removeEventListener("offline", lost);
      window.removeEventListener("pagehide", leave); window.removeEventListener("pageshow", back); document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [token, flush, persist, now]);

  // Unsent work with no connection: ask before the page is closed or refreshed, because it cannot reload offline.
  const atRisk = offline && pending.length > 0;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [atRisk]);

  return { snap, bundle, local, pending, touched, offline, error, act, run, drain, now, touch, seedTime, tickTime, timeOf, answerWaiting, checkBreak };
}
export type ScreeningSession = ReturnType<typeof useScreeningSession>;
