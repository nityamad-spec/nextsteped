/**
 * screening-runner — candidate-facing API for screening tests.
 * Candidates are not app users: they verify with email + access code and get an
 * opaque session token (stored hashed). Every action re-checks the token,
 * attempt status, current section and its server-side deadline.
 */
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { prepareOneRecording, recordingReceived } from './recording.ts';
import { Judge0Error, judgeVerdict, runOnJudge0 } from '../_shared/judge0.ts';
import { randomScreeningSetId } from '../_shared/screening-sets.ts';
import { MAX_VOICE_CALLS, voiceAgentId, voiceAnswerMode, voiceCallAllowance, voiceCallOpening } from '../_shared/screening-voice.ts';
import { answeredQuestionIds, screeningProgress } from '../_shared/screening-progress.ts';
import { DESKTOP_ONLY_MESSAGE, deviceCheck, earliestLeave, isHandheldUserAgent, leftTooLong, SCREENING_REOPEN_SECONDS, type ScreeningClosedReason } from '../_shared/screening-device.ts';
import { HALL_CODE_INVALID, HALL_ONLY_NO_MATCH, hallCodeCheck, hallOnlyTest, normalizeHallCode } from '../_shared/screening-hall.ts';
import { MAX_ANSWER_CODE, MAX_ANSWER_TEXT, replayClock, SYNC_BATCH, violationIsNew } from '../_shared/screening-offline.ts';
import { isOpenQuestion, nextQuestionPosition, openQuestion } from '../_shared/screening-forward.ts';
import { attemptExpiry, breakDeadline, sectionCompletionTime, SCREENING_GRACE_MS } from '../_shared/screening-timing.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const BUCKET = 'screening-audio';
const GRACE_MS = SCREENING_GRACE_MS;
const OUT_OF_DATE = 'This page is out of date. Refresh the page to continue your test.';
const ALLOWED_WARNINGS = 1; // second warning locks the attempt
const LANGS = ['python', 'cpp', 'java', 'javascript', 'go', 'rust'] as const;

async function sha256(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');
}
const newToken = () => Array.from(crypto.getRandomValues(new Uint8Array(32))).map((x) => x.toString(16).padStart(2, '0')).join('');

const Token = z.string().length(64);
/** Random keys made by the page: one kept by the browser for as long as it keeps its storage, one per page load. */
const DeviceKey = z.string().regex(/^[a-f0-9]{64}$/);
const PageId = z.string().regex(/^[a-f0-9]{32}$/);
const Seconds = z.number().int().min(0).max(86400).optional();
const Kind = z.enum(['tab_hidden', 'window_blur', 'fullscreen_exit', 'page_hide', 'window_resize']);
/** One step the candidate's page recorded, possibly while it had no connection. */
const SyncEvent = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start_section'), section_position: z.number().int().min(1).max(1000) }),
  z.object({ type: z.literal('answer'), question_id: z.string().uuid(), time_spent_seconds: Seconds,
    selected_option_id: z.string().regex(/^opt_\d+$/).nullable().optional(), answer_text: z.string().max(MAX_ANSWER_TEXT).nullable().optional(),
    code: z.string().max(MAX_ANSWER_CODE).nullable().optional(), language: z.enum(LANGS).nullable().optional() }),
  z.object({ type: z.literal('next'), question_id: z.string().uuid(), time_spent_seconds: Seconds }),
  z.object({ type: z.literal('finish_section'), section_position: z.number().int().min(1).max(1000), question_id: z.string().uuid().optional(), time_spent_seconds: Seconds }),
  z.object({ type: z.literal('violation'), kind: Kind, n: z.number().int().min(1).max(100).optional() }),
]).and(z.object({ seq: z.number().int().min(1), at: z.string().datetime() }));
type SyncEvent = z.infer<typeof SyncEvent>;

const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('sync'), token: Token, attempt_id: z.string().uuid().nullable().optional(), more: z.boolean().optional(), events: z.array(SyncEvent).max(SYNC_BATCH),
    // A page that has just opened (or come back) says so, with the time it was last closed if the device kept one.
    resume: z.boolean().optional(), page_id: PageId.optional(), left_at: z.string().datetime().nullable().optional() }),
  z.object({ action: z.literal('leave'), token: Token, page_id: PageId }),
  z.object({ action: z.literal('bundle'), token: Token }),
  z.object({ action: z.literal('verify'), email: z.string().trim().email().max(320), code: z.string().trim().max(40).optional(), device: DeviceKey, hall_code: z.string().trim().max(40).optional() }),
  z.object({ action: z.literal('state'), token: z.string().length(64) }),
  z.object({ action: z.literal('start_section'), token: z.string().length(64) }),
  z.object({ action: z.literal('save_answer'), token: z.string().length(64), question_id: z.string().uuid(),
    selected_option_id: z.string().regex(/^opt_\d+$/).nullable().optional(), answer_text: z.string().max(20000).nullable().optional(),
    code: z.string().max(50000).nullable().optional(), language: z.enum(LANGS).nullable().optional() , time_spent_seconds: z.number().int().min(0).max(86400).optional() }),
  z.object({ action: z.literal('save_times'), token: z.string().length(64), times: z.array(z.object({ question_id: z.string().uuid(), seconds: z.number().int().min(0).max(86400) })).min(1).max(200) }),
  z.object({ action: z.literal('run_samples'), token: z.string().length(64), question_id: z.string().uuid(), language: z.enum(LANGS), code: z.string().min(1).max(50000) }),
  z.object({ action: z.literal('audio_upload_url'), token: z.string().length(64), question_id: z.string().uuid() }),
  z.object({ action: z.literal('audio_saved'), token: z.string().length(64), question_id: z.string().uuid() }),
  z.object({ action: z.literal('violation'), token: z.string().length(64), kind: Kind }),
  z.object({ action: z.literal('finish_section'), token: z.string().length(64) }),
  z.object({ action: z.literal('next_question'), token: z.string().length(64), question_id: z.string().uuid() }),
  z.object({ action: z.literal('voice_call_start'), token: z.string().length(64), resume_from: z.number().int().min(1).max(500).optional() }),
  z.object({ action: z.literal('voice_call_connected'), token: z.string().length(64), call_id: z.string().uuid() }),
  z.object({ action: z.literal('voice_call_end'), token: z.string().length(64), call_id: z.string().uuid(), run_id: z.string().regex(/^[A-Za-z0-9_-]{1,100}$/).nullable().optional() }),
]);

type Attempt = { id: string; candidate_id: string; test_id: string; set_id: string; status: string; current_position: number; warning_count: number;
  device_hash: string | null; page_id: string | null; left_at: string | null; closed_reason: ScreeningClosedReason | null };
const ATTEMPT_COLUMNS = 'id,candidate_id,test_id,set_id,status,current_position,warning_count,device_hash,page_id,left_at,closed_reason';

async function loadAttempt(token: string): Promise<Attempt | null> {
  const { data } = await db.from('screening_attempts').select(ATTEMPT_COLUMNS)
    .eq('session_token_hash', await sha256(token)).neq('status', 'archived').maybeSingle();
  return data as Attempt | null;
}
async function sections(testId: string) {
  const { data } = await db.from('screening_sections').select('id,title,kind,position,duration_minutes,instructions').eq('test_id', testId).order('position');
  return data ?? [];
}
async function submit(a: Attempt, now = new Date().toISOString()) {
  await db.from('screening_attempts').update({ status: 'submitted', submitted_at: now }).eq('id', a.id).eq('status', 'active');
  await db.from('screening_candidates').update({ status: 'submitted' }).eq('id', a.candidate_id);
  a.status = 'submitted';
}
/** Completes the current section and moves on (or submits after the last one). */
async function advance(a: Attempt, secs: Awaited<ReturnType<typeof sections>>, completedAt = new Date().toISOString()) {
  const cur = secs.find((s) => s.position === a.current_position);
  if (cur) await db.from('screening_section_attempts').update({ completed_at: completedAt }).eq('attempt_id', a.id).eq('section_id', cur.id).is('completed_at', null);
  const next = secs.find((s) => s.position > a.current_position);
  if (!next) return submit(a, completedAt);
  await db.from('screening_attempts').update({ current_position: next.position }).eq('id', a.id);
  a.current_position = next.position;
}
async function lastCompletedAt(a: Attempt): Promise<string | null> {
  const { data } = await db.from('screening_section_attempts').select('completed_at').eq('attempt_id', a.id).not('completed_at', 'is', null).order('completed_at', { ascending: false }).limit(1).maybeSingle();
  return data?.completed_at ?? null;
}
async function windowEnd(a: Attempt): Promise<string | null> {
  const { data } = await db.from('screening_tests').select('window_end').eq('id', a.test_id).maybeSingle();
  return data?.window_end ?? null;
}
/** The window-closing rule applies once the candidate has begun a section. */
async function hasBegun(attemptId: string): Promise<boolean> {
  const { count } = await db.from('screening_section_attempts').select('section_id', { count: 'exact', head: true }).eq('attempt_id', attemptId);
  return (count ?? 0) > 0;
}
/** Submits a running attempt as it stands under the one-device rule; sections never complete later than their own deadline. */
async function closeAttempt(a: Attempt, reason: ScreeningClosedReason, atMs = Date.now()) {
  await settle(a);
  if (a.status !== 'active') return;
  const at = new Date(atMs).toISOString();
  const { data: open } = await db.from('screening_section_attempts').select('section_id,deadline').eq('attempt_id', a.id).is('completed_at', null);
  for (const s of open ?? []) {
    await db.from('screening_section_attempts').update({ completed_at: sectionCompletionTime(s.deadline, atMs) }).eq('attempt_id', a.id).eq('section_id', s.section_id).is('completed_at', null);
  }
  await db.from('screening_voice_calls').update({ ended_at: at, updated_at: at }).eq('attempt_id', a.id).is('ended_at', null);
  const { data: done } = await db.from('screening_attempts').update({ status: 'submitted', submitted_at: at, closed_reason: reason }).eq('id', a.id).eq('status', 'active').select('id');
  if (done?.length) { await db.from('screening_candidates').update({ status: 'submitted' }).eq('id', a.candidate_id); a.closed_reason = reason; }
  a.status = 'submitted';
}
/** A page has opened or come back: within the allowance it carries on; after it the test is submitted as of when it was closed. */
async function reopen(a: Attempt, pageId: string | undefined, deviceLeftAt: string | null | undefined) {
  if (a.status !== 'active') return;
  const now = Date.now();
  const left = earliestLeave(a.left_at, deviceLeftAt, now);
  if (left !== null && leftTooLong(left, now) && await hasBegun(a.id)) return closeAttempt(a, 'left_window', left);
  await db.from('screening_attempts').update({ left_at: null, ...(pageId ? { page_id: pageId } : {}) }).eq('id', a.id).eq('status', 'active');
  a.left_at = null; if (pageId) a.page_id = pageId;
}
/** Runs after the page reported it was closing: if nothing reopened it within the allowance, the test is submitted. */
async function closeIfStillAway(attemptId: string, leftAt: string) {
  await new Promise((r) => setTimeout(r, SCREENING_REOPEN_SECONDS * 1000 + GRACE_MS + 2000));
  const { data } = await db.from('screening_attempts').select(ATTEMPT_COLUMNS).eq('id', attemptId).maybeSingle();
  const a = data as Attempt | null;
  if (!a || a.status !== 'active' || !a.left_at || Date.parse(a.left_at) !== Date.parse(leftAt)) return;
  if (await hasBegun(a.id)) await closeAttempt(a, 'left_window', Date.parse(leftAt));
}
declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

/** Auto-advances through sections whose server deadline has passed, and submits attempts left waiting too long. */
async function settle(a: Attempt, nowMs = Date.now(), known?: Awaited<ReturnType<typeof sections>>) {
  const secs = known ?? await sections(a.test_id);
  for (let i = 0; i < secs.length && a.status === 'active'; i++) {
    const cur = secs.find((s) => s.position === a.current_position);
    if (!cur) { await submit(a, new Date(nowMs).toISOString()); break; }
    const { data: sa } = await db.from('screening_section_attempts').select('deadline,completed_at').eq('attempt_id', a.id).eq('section_id', cur.id).maybeSingle();
    if (!sa) {
      // Waiting to begin a section: an unattended attempt is submitted once the break or the test window runs out.
      if (attemptExpiry({ sectionDeadline: null, lastCompletedAt: await lastCompletedAt(a), windowEnd: await windowEnd(a) }, nowMs)) await submit(a, new Date(nowMs).toISOString());
      break;
    }
    if (!sa.completed_at && Date.parse(sa.deadline) + GRACE_MS > nowMs) break;
    await advance(a, secs, sa.completed_at ?? sectionCompletionTime(sa.deadline, nowMs));
  }
  return secs;
}
async function current(a: Attempt, nowMs = Date.now(), known?: Awaited<ReturnType<typeof sections>>) {
  const secs = await settle(a, nowMs, known);
  const section = secs.find((s) => s.position === a.current_position) ?? null;
  const { data: sa } = section ? await db.from('screening_section_attempts').select('started_at,deadline,completed_at,question_position').eq('attempt_id', a.id).eq('section_id', section.id).maybeSingle() : { data: null };
  return { secs, section, sa };
}
/** The candidate's questions for a section in the order they are asked; the forward-only place indexes this list. */
async function questionOrder(sectionId: string, setId: string): Promise<string[]> {
  const { data } = await db.from('screening_questions').select('id').eq('section_id', sectionId).eq('set_id', setId).order('position').order('id');
  return (data ?? []).map((q) => q.id);
}
async function sanitizedQuestions(sectionId: string, setId: string) {
  const { data: qs } = await db.from('screening_questions').select('id,position,prompt,format,options,starter_code,time_limit_seconds').eq('section_id', sectionId).eq('set_id', setId).order('position').order('id');
  const ids = (qs ?? []).map((q) => q.id);
  const { data: samples } = (qs ?? []).some(q => q.format === 'coding') && ids.length ? await db.from('screening_coding_tests').select('question_id,label,input,expected_output,position').in('question_id', ids).eq('is_sample', true).order('position') : { data: [] };
  return (qs ?? []).map((q) => ({
    id: q.id, position: q.position, prompt: q.prompt, format: q.format,
    options: q.format === 'true_false' ? [{ id: 'opt_1', text: 'True' }, { id: 'opt_2', text: 'False' }]
      : Array.isArray(q.options) ? q.options.map((o: unknown, i: number) => ({ id: `opt_${i + 1}`, text: typeof o === 'object' && o ? String((o as { text?: unknown }).text ?? '') : String(o) })) : [],
    starter_code: q.starter_code, time_limit_seconds: q.time_limit_seconds,
    samples: (samples ?? []).filter((s) => s.question_id === q.id).map((s) => ({ label: s.label, input: s.input, expected_output: s.expected_output })),
  }));
}
/** Whether this candidate speaks to the live interviewer or records each answer; see voiceAnswerMode. */
async function voiceMode(a: Attempt, sectionId: string, calls?: number, knownMode?: string) {
  const { data: test } = knownMode ? { data: { voice_mode: knownMode } } : await db.from('screening_tests').select('voice_mode').eq('id', a.test_id).single();
  const count = calls ?? (await db.from('screening_voice_calls').select('id', { count: 'exact', head: true }).eq('attempt_id', a.id).eq('section_id', sectionId)).count ?? 0;
  if (count > 0 || test?.voice_mode !== 'live') return voiceAnswerMode(test?.voice_mode, { calls: count, recordings: 0 });
  const { data: qs } = await db.from('screening_questions').select('id').eq('section_id', sectionId).eq('set_id', a.set_id);
  const ids = (qs ?? []).map((q) => q.id);
  const { count: recordings } = ids.length ? await db.from('screening_answers').select('question_id', { count: 'exact', head: true }).eq('attempt_id', a.id).in('question_id', ids).not('audio_path', 'is', null) : { count: 0 };
  return voiceAnswerMode(test?.voice_mode, { calls: 0, recordings: recordings ?? 0 });
}
/** Live interview state for a voice section; null when no interviewer is synced for the candidate's set. */
async function voiceState(a: Attempt, sectionId: string) {
  const [{ data: config }, { data: calls }, { data: test }] = await Promise.all([
    db.from('screening_sections').select('bolna_config').eq('id', sectionId).single(),
    db.from('screening_voice_calls').select('id,connected_at,ended_at').eq('attempt_id', a.id).eq('section_id', sectionId),
    db.from('screening_tests').select('voice_mode').eq('id', a.test_id).single(),
  ]);
  const rows = calls ?? [];
  if (await voiceMode(a, sectionId, rows.length, test?.voice_mode) === 'recorded') return null;
  const agentId = voiceAgentId(config?.bolna_config, a.set_id);
  if (!agentId) return null;
  const saved = (config?.bolna_config ?? {}) as { resumable?: unknown; welcomeMessage?: unknown };
  return { agentId, resumable: saved.resumable === true, welcome: typeof saved.welcomeMessage === 'string' ? saved.welcomeMessage : '', attempts: rows.length, connected: rows.filter((c) => c.connected_at).length, open: rows.filter((c) => !c.ended_at).map((c) => c.id) };
}
async function snapshot(a: Attempt) {
  const [{ section, sa, secs }, { data: test }] = await Promise.all([
    current(a), db.from('screening_tests').select('title,instructions').eq('id', a.test_id).single(),
  ]);
  // Counts only: never expose future prompts, answer keys or another candidate's evidence.
  const [{ data: allQuestions, error: questionError }, { data: allAnswers, error: answerError }, { data: endedCalls, error: callError }] = await Promise.all([
    db.from('screening_questions').select('id,section_id,starter_code').in('section_id', secs.map((s) => s.id)).eq('set_id', a.set_id),
    db.from('screening_answers').select('question_id,selected_option_id,answer_text,code,language,audio_path,time_spent_seconds').eq('attempt_id', a.id),
    db.from('screening_voice_calls').select('section_id').eq('attempt_id', a.id).not('connected_at', 'is', null).not('ended_at', 'is', null),
  ]);
  const progress = questionError || answerError || callError ? undefined
    : { ...screeningProgress(allQuestions ?? [], allAnswers ?? [], new Set((endedCalls ?? []).map((c) => c.section_id)), section?.id),
      // IDs only (no content), so the page can keep its progress bar right while it works without a connection.
      answered_ids: answeredQuestionIds(allQuestions ?? [], allAnswers ?? [], new Set((endedCalls ?? []).map((c) => c.section_id))) };
  const base = { status: a.status, attempt_id: a.id, closed_reason: a.closed_reason, test: test, warnings: a.warning_count, allowed_warnings: ALLOWED_WARNINGS,
    progress, sections: secs.map((s) => ({ title: s.title, kind: s.kind, position: s.position, duration_minutes: s.duration_minutes })) };
  if (a.status !== 'active' || !section) return { ...base, section: null };
  if (!sa) {
    const done = await lastCompletedAt(a);
    // The start screen explains the way this candidate will answer: a live interviewer needs a synced agent for their set.
    const answerMode = section.kind === 'voice' ? (await voiceState(a, section.id) ? 'live' : 'recorded') : undefined;
    return { ...base, server_now: new Date().toISOString(), section: { ...section, started: false, ...(answerMode ? { voice_mode: answerMode } : {}), ...(done ? { break_deadline: breakDeadline(done) } : {}) } };
  }
  const [all, live] = await Promise.all([
    sanitizedQuestions(section.id, a.set_id), section.kind === 'voice' ? voiceState(a, section.id) : Promise.resolve(null),
  ]);
  // Forward-only: the page receives the one open question, never an earlier or a later one.
  const open = openQuestion(all.map((q) => q.id), sa.question_position);
  const questions = all.filter((q) => q.id === open?.id);
  // In a live interview the interviewer asks the questions, so their text is not sent to the page.
  const voice = live ? { mode: 'live', question_count: all.length, question_limits: all.map((q) => q.time_limit_seconds), calls_used: live.connected, max_calls: MAX_VOICE_CALLS, resumes: live.resumable,
    can_start: voiceCallAllowance(live.connected, live.attempts, (Date.parse(sa.deadline) - Date.now()) / 1000).canStart } : undefined;
  if (answerError) throw answerError;
  const answers = (allAnswers ?? []).filter(x => questions.some(q => q.id === x.question_id));
  return { ...base, server_now: new Date().toISOString(),
    section: { ...section, started: true, deadline: sa.deadline, questions: live ? [] : questions, voice,
      question_number: open?.number ?? 1, question_count: all.length,
      answers: (answers ?? []).map((x) => ({ ...x, audio_path: undefined, has_audio: !!x.audio_path })) } };
}
/** Active time on one question can never exceed the time since its section started. */
const sectionElapsed = (startedAt: string, nowMs = Date.now()) => Math.max(0, Math.ceil((nowMs - Date.parse(startedAt)) / 1000));
/** The question must belong to the current, running section. */
async function questionInSection(a: Attempt, questionId: string) {
  const { section, sa } = await current(a);
  if (a.status !== 'active' || !section || !sa || sa.completed_at) return null;
  if (Date.parse(sa.deadline) + GRACE_MS < Date.now()) return null;
  const { data: q } = await db.from('screening_questions').select('id,format,section_id').eq('id', questionId).eq('section_id', section.id).eq('set_id', a.set_id).maybeSingle();
  if (!q) return null;
  // A question that was left (or not reached yet) can no longer be answered, run or recorded.
  const open = isOpenQuestion(await questionOrder(section.id, a.set_id), sa.question_position, q.id);
  return { ...q, open, elapsed: sectionElapsed(sa.started_at) };
}

/** Records one window-leaving violation; the second one locks the attempt. */
async function recordViolation(a: Attempt, kind: string, at = new Date().toISOString()) {
  if (a.status !== 'active') return;
  await db.from('screening_violations').insert({ attempt_id: a.id, kind, created_at: at });
  const warnings = a.warning_count + 1;
  const locked = warnings > ALLOWED_WARNINGS;
  await db.from('screening_attempts').update({ warning_count: warnings, ...(locked ? { status: 'voided', voided_at: at } : {}) }).eq('id', a.id);
  if (locked) await db.from('screening_candidates').update({ status: 'voided' }).eq('id', a.candidate_id);
  a.warning_count = warnings; if (locked) a.status = 'voided';
}
/**
 * Replays steps the page recorded (possibly offline) in order, each at the time the device reported, never in the
 * future and never before the previous step. Every rule still applies at that time: the section deadline, the break
 * limit, the forward-only place and the two-strike lock. A step that does not fit is skipped, so resending is safe.
 */
async function replay(a: Attempt, events: SyncEvent[]) {
  const realNow = Date.now();
  const secs = await sections(a.test_id);
  const cache = new Map<string, { id: string; format: string }[]>();
  const sectionQuestions = async (sectionId: string) => {
    if (!cache.has(sectionId)) {
      const { data } = await db.from('screening_questions').select('id,format').eq('section_id', sectionId).eq('set_id', a.set_id).order('position').order('id');
      cache.set(sectionId, data ?? []);
    }
    return cache.get(sectionId)!;
  };
  let clock = 0;
  for (const e of [...events].sort((x, y) => x.seq - y.seq)) {
    if (a.status !== 'active') break;
    const t = replayClock(e.at, clock, realNow); clock = t;
    const at = new Date(t).toISOString();
    if (e.type === 'violation') { if (violationIsNew(a.warning_count, e.n)) await recordViolation(a, e.kind, at); continue; }
    const { section, sa } = await current(a, t, secs);
    if (a.status !== 'active' || !section) break;
    // Spoken sections need a live connection and are never replayed.
    if (section.kind === 'voice') continue;
    if (e.type === 'start_section') {
      if (!sa && section.position === e.section_position) {
        await db.from('screening_section_attempts').insert({ attempt_id: a.id, section_id: section.id, started_at: at, deadline: new Date(t + section.duration_minutes * 60_000).toISOString() });
      }
      continue;
    }
    if (!sa || sa.completed_at || Date.parse(sa.deadline) + GRACE_MS < t) continue;
    const qs = await sectionQuestions(section.id);
    const ids = qs.map((q) => q.id);
    const openId = openQuestion(ids, sa.question_position)?.id;
    const elapsed = sectionElapsed(sa.started_at, t);
    const stampTime = async (questionId?: string, seconds?: number) => {
      if (!questionId || questionId !== openId || seconds === undefined) return;
      await db.from('screening_answers').upsert({ attempt_id: a.id, question_id: questionId, time_spent_seconds: Math.min(seconds, elapsed) }, { onConflict: 'attempt_id,question_id' });
    };
    if (e.type === 'answer') {
      // Forward-only: only the question open at that moment can be answered.
      const q = qs.find((x) => x.id === e.question_id);
      if (!q || q.id !== openId) continue;
      const { error } = await db.from('screening_answers').upsert({ attempt_id: a.id, question_id: q.id, updated_at: at,
        ...(e.time_spent_seconds === undefined ? {} : { time_spent_seconds: Math.min(e.time_spent_seconds, elapsed) }),
        selected_option_id: ['mcq', 'true_false'].includes(q.format) ? e.selected_option_id ?? null : null,
        answer_text: q.format === 'short_answer' ? e.answer_text ?? null : null,
        code: q.format === 'coding' ? e.code ?? null : null, language: q.format === 'coding' ? e.language ?? null : null }, { onConflict: 'attempt_id,question_id' });
      if (error) throw error;
    } else if (e.type === 'next') {
      await stampTime(e.question_id, e.time_spent_seconds);
      const next = nextQuestionPosition(ids, sa.question_position, e.question_id);
      if (next) await db.from('screening_section_attempts').update({ question_position: next }).eq('attempt_id', a.id).eq('section_id', section.id).eq('question_position', sa.question_position);
    } else if (e.type === 'finish_section' && section.position === e.section_position) {
      await stampTime(e.question_id, e.time_spent_seconds);
      await advance(a, secs, sectionCompletionTime(sa.deadline, t));
    }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  // Desktop and laptop browsers only: a phone or tablet is turned away on every request, sign-in included.
  if (isHandheldUserAgent(req.headers.get('user-agent'), { mobile: req.headers.get('sec-ch-ua-mobile'), platform: req.headers.get('sec-ch-ua-platform') })) return json({ error: DESKTOP_ONLY_MESSAGE, desktop_only: true }, 403);
  const raw = await req.json().catch(() => null);
  // Pages loaded before the one-device rule do not identify their browser; make them reload instead of failing oddly.
  if ((raw as { action?: unknown })?.action === 'verify' && !(raw as { device?: unknown }).device) return json({ error: OUT_OF_DATE }, 409);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request', details: parsed.error.flatten().fieldErrors }, 400);
  const b = parsed.data;
  try {
    if (b.action === 'verify') {
      const code = (b.code ?? '').toUpperCase().replace(/\s+/g, '');
      const { data: cands } = await db.from('screening_candidates').select('id,test_id,status,access_code_hash,code_used_at,full_name').ilike('email', b.email.replace(/[%_]/g, (m) => '\\' + m));
      let cand = null;
      if (code) {
        for (const c of cands ?? []) if (c.access_code_hash && c.access_code_hash === await sha256(`${c.test_id}:${code}`)) cand = c;
        if (!cand) return json({ error: 'That email and access code do not match.' }, 401);
      } else {
        // No access code: allowed only for a test with access codes switched off, and only with its hall code.
        // Nothing about the email (registered or not, name, test) is revealed until the hall code is right.
        if (!normalizeHallCode(b.hall_code)) return json({ status: 'hall_code_required' });
        const live = (cands ?? []).filter((c) => c.status !== 'withdrawn');
        const ids = [...new Set(live.map((c) => c.test_id))];
        const { data: open } = ids.length ? await db.from('screening_tests').select('id,status,hall_code,require_access_code,created_at').in('id', ids) : { data: [] };
        const match = hallOnlyTest(open ?? [], b.hall_code);
        cand = match ? live.find((c) => c.test_id === match.id) ?? null : null;
        if (!cand) return json({ error: HALL_ONLY_NO_MATCH, hall_code_invalid: true }, 401);
      }
      const { data: test } = await db.from('screening_tests').select('id,title,description,status,duration_minutes,window_start,window_end,sets,hall_code').eq('id', cand.test_id).single();
      const now = Date.now();
      if (!test) return json({ error: 'This test is not available.' }, 403);
      if (cand.status === 'withdrawn') return json({ error: 'This invitation has been withdrawn.' }, 403);
      if (test.status === 'closed') return json({ error: 'This test is closed.' }, 403);
      if (test.status !== 'published' || (test.window_start && Date.parse(test.window_start) > now)) {
        return json({
          status: 'waiting',
          name: cand.full_name,
          test: {
            title: test.title,
            description: test.description,
            duration_minutes: test.duration_minutes,
            window_start: test.window_start,
            window_end: test.window_end,
          },
        });
      }
      if (test.window_end && Date.parse(test.window_end) < now) return json({ error: 'The test window has closed.' }, 403);
      const { data: found } = await db.from('screening_attempts').select(ATTEMPT_COLUMNS).eq('candidate_id', cand.id).neq('status', 'archived').maybeSingle();
      const open = found as Attempt | null;
      if (open?.status === 'submitted') return json({ status: 'submitted', closed_reason: open.closed_reason });
      // Exam hall code: asked for as a second step, and checked before anything is started, tied to a browser or closed.
      const hall = hallCodeCheck(test.hall_code, b.hall_code);
      if (hall === 'required') return json({ status: 'hall_code_required', name: cand.full_name, test: { title: test.title } });
      if (hall === 'invalid') return json({ error: HALL_CODE_INVALID, hall_code_invalid: true }, 401);
      const device = await sha256(b.device);
      // One browser per attempt, from the first sign-in: any other browser or device ends the test as it stands.
      if (open?.status === 'active' && deviceCheck(open.device_hash, device) === 'other_device') await closeAttempt(open, 'other_device');
      if (open?.status === 'submitted') return json({ status: 'submitted', closed_reason: open.closed_reason });
      const token = newToken(); const hash = await sha256(token);
      if (open) await db.from('screening_attempts').update({ session_token_hash: hash, ...(open.status === 'active' ? { device_hash: device } : {}) }).eq('id', open.id);
      else {
        const { count } = await db.from('screening_attempts').select('id', { count: 'exact', head: true }).eq('candidate_id', cand.id);
        const { error } = await db.from('screening_attempts').insert({ candidate_id: cand.id, test_id: cand.test_id, set_id: randomScreeningSetId(test.sets), attempt_number: (count ?? 0) + 1, session_token_hash: hash, device_hash: device });
        if (error) return json({ error: 'Could not start your attempt. Try again.' }, 409);
        await db.from('screening_candidates').update({ status: 'in_progress', code_used_at: cand.code_used_at ?? new Date().toISOString() }).eq('id', cand.id);
      }
      return json({ token, name: cand.full_name });
    }

    const a = await loadAttempt(b.token);
    if (!a) return json({ error: 'Your session has ended. Sign in again.' }, 401);

    // Pages loaded before the current rules (forward-only questions, one-device lock) must reload instead of carrying on.
    if ((raw as { v?: unknown })?.v !== 3) return json({ error: OUT_OF_DATE }, 409);

    if (b.action === 'leave') {
      // Only the page currently showing the test can report that it is closing; a late report from an earlier page is ignored.
      if (a.status === 'active' && a.page_id === b.page_id) {
        const at = new Date().toISOString();
        await db.from('screening_attempts').update({ left_at: at }).eq('id', a.id).eq('status', 'active').eq('page_id', b.page_id);
        const later = closeIfStillAway(a.id, at).catch((e) => console.error('screening-runner leave', e));
        if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(later);
      }
      return json({ ok: true });
    }

    if (b.action === 'state') return json(await snapshot(a));

    if (b.action === 'sync') {
      // Steps kept from an earlier attempt on the same device (before a retake) are dropped, not applied.
      const mine = !b.attempt_id || b.attempt_id === a.id;
      if (mine && b.events.length) await replay(a, b.events);
      const acked_seq = b.events.reduce((m, e) => Math.max(m, e.seq), 0);
      // More steps are on their way: do not judge the attempt against the real clock until the last of them has arrived.
      if (b.more) return json({ acked_seq, attempt_id: a.id });
      // Checked after the device's own steps are applied, so work done before the page closed is kept.
      if (b.resume) await reopen(a, b.page_id, mine ? b.left_at : null);
      return json({ ...(await snapshot(a)), acked_seq });
    }

    if (b.action === 'bundle') {
      if (a.status !== 'active') return json({ error: 'This test is no longer open.' }, 409);
      // Everything the page needs to keep going without a connection: every written section's questions for the
      // candidate's own set, with no answer keys. Spoken sections send no questions; they need a live connection.
      const out = [];
      for (const s of await sections(a.test_id)) {
        const qs = await sanitizedQuestions(s.id, a.set_id);
        out.push({ ...s, question_ids: qs.map((q) => q.id), ...(s.kind === 'voice' ? { voice_question_limits: qs.map((q) => q.time_limit_seconds) } : {}), questions: s.kind === 'voice' ? [] : qs });
      }
      return json({ attempt_id: a.id, sections: out });
    }

    if (b.action === 'start_section') {
      const { section, sa } = await current(a);
      if (a.status === 'active' && section && !sa) {
        await db.from('screening_section_attempts').insert({ attempt_id: a.id, section_id: section.id, deadline: new Date(Date.now() + section.duration_minutes * 60_000).toISOString() });
      }
      return json(await snapshot(a));
    }

    if (b.action === 'finish_section') {
      const { section, sa, secs } = await current(a);
      if (a.status === 'active' && section && sa) await advance(a, secs);
      return json(await snapshot(a));
    }

    if (b.action === 'next_question') {
      const { section, sa } = await current(a);
      if (a.status === 'active' && section && sa && !sa.completed_at && Date.parse(sa.deadline) + GRACE_MS > Date.now()) {
        const next = nextQuestionPosition(await questionOrder(section.id, a.set_id), sa.question_position, b.question_id);
        // Conditional on the place it was read at, so a repeated click or request can never skip a question.
        if (next) await db.from('screening_section_attempts').update({ question_position: next }).eq('attempt_id', a.id).eq('section_id', section.id).eq('question_position', sa.question_position);
      }
      return json(await snapshot(a));
    }

    if (b.action === 'violation') {
      await recordViolation(a, b.kind);
      return json(await snapshot(a));
    }

    if (b.action === 'voice_call_start') {
      const { section, sa } = await current(a);
      if (a.status !== 'active' || !section || section.kind !== 'voice' || !sa || sa.completed_at) return json({ error: 'This section is no longer open.' }, 409);
      const live = await voiceState(a, section.id);
      if (!live) return json({ error: 'This section now uses recorded answers. Your questions will appear in a moment.' }, 409);
      const allowance = voiceCallAllowance(live.connected, live.attempts, (Date.parse(sa.deadline) - Date.now()) / 1000);
      if (!allowance.canStart) return json({ error: allowance.reason === 'no_time_left' ? 'There is not enough time left to start the interview.' : 'You have no interview connections left.' }, 409);
      const apiKey = Deno.env.get('BOLNA_API_KEY');
      if (!apiKey) return json({ error: 'The interviewer is not available right now.' }, 503);
      // A rejoin opens on the question the candidate had reached; the first call always opens with the greeting.
      const { data: asked } = await db.from('screening_questions').select('prompt').eq('section_id', section.id).eq('set_id', a.set_id).order('position').order('id');
      const opening = voiceCallOpening({ connectedCalls: live.connected, resumable: live.resumable, resumeFrom: b.resume_from, prompts: (asked ?? []).map((q) => q.prompt), welcome: live.welcome });
      const mint = (path: string) => fetch(`https://api.bolna.ai/web-call/${path}`, { method: 'POST', signal: AbortSignal.timeout(20_000),
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ agent_id: live.agentId, user_data: opening.userData }) });
      let r = await mint('session');
      if (r.status === 404) { await r.body?.cancel(); r = await mint('freeswitch-session'); }
      if (!r.ok) {
        await r.body?.cancel();
        console.error('screening-runner voice mint failed', r.status);
        return json({ error: r.status === 429 || r.status === 503 ? 'All interview lines are busy. Try again in a moment.' : 'Could not connect to the interviewer. Try again.' }, 502);
      }
      const session = await r.json() as Record<string, unknown>;
      const runId = [session.run_id, session.call_id, session.id].find((v) => typeof v === 'string' && v) as string | undefined;
      const now = new Date().toISOString();
      if (live.open.length) await db.from('screening_voice_calls').update({ ended_at: now, updated_at: now }).in('id', live.open);
      const { data: row, error } = await db.from('screening_voice_calls').insert({ attempt_id: a.id, section_id: section.id, call_number: live.attempts + 1, bolna_agent_id: live.agentId, call_id: runId ?? null }).select('id').single();
      if (error || !row) return json({ error: 'Could not start the interview. Try again.' }, 409);
      return json({ session, call_id: row.id, opening: opening.kind, start_question: opening.startQuestion });
    }

    if (b.action === 'voice_call_connected') {
      const now = new Date().toISOString();
      await db.from('screening_voice_calls').update({ connected_at: now, updated_at: now }).eq('id', b.call_id).eq('attempt_id', a.id).is('connected_at', null).is('ended_at', null);
      return json({ ok: true });
    }

    if (b.action === 'voice_call_end') {
      const now = new Date().toISOString();
      await db.from('screening_voice_calls').update({ ended_at: now, updated_at: now }).eq('id', b.call_id).eq('attempt_id', a.id).is('ended_at', null);
      if (b.run_id) await db.from('screening_voice_calls').update({ call_id: b.run_id }).eq('id', b.call_id).eq('attempt_id', a.id).is('call_id', null);
      return json(await snapshot(a));
    }

    if (b.action === 'save_times') {
      const { section, sa } = await current(a);
      if (a.status !== 'active' || !section || !sa || sa.completed_at || Date.parse(sa.deadline) + GRACE_MS < Date.now()) return json({ error: 'This section is no longer open.' }, 409);
      const { data: qs } = await db.from('screening_questions').select('id').eq('section_id', section.id).eq('set_id', a.set_id).neq('format', 'voice');
      // Only the open question is being worked on, so only its time can change.
      const openId = openQuestion(await questionOrder(section.id, a.set_id), sa.question_position)?.id;
      const valid = new Set((qs ?? []).map((q) => q.id).filter((id) => id === openId));
      const elapsed = sectionElapsed(sa.started_at);
      const rows = [...new Map(b.times.filter((t) => valid.has(t.question_id)).map((t) => [t.question_id, t])).values()]
        .map((t) => ({ attempt_id: a.id, question_id: t.question_id, time_spent_seconds: Math.min(t.seconds, elapsed) }));
      if (rows.length) {
        const { error } = await db.from('screening_answers').upsert(rows, { onConflict: 'attempt_id,question_id' });
        if (error) return json({ error: 'Could not save your progress.' }, 500);
      }
      return json({ ok: true });
    }

    const q = await questionInSection(a, b.question_id);
    if (!q) return json({ error: 'This section is no longer open.' }, 409);
    if (!q.open) return json({ error: 'This question is closed. You cannot return to an earlier question.' }, 409);

    if (b.action === 'save_answer') {
      const row = { attempt_id: a.id, question_id: q.id, updated_at: new Date().toISOString(),
        ...(b.time_spent_seconds === undefined ? {} : { time_spent_seconds: Math.min(b.time_spent_seconds, q.elapsed) }),
        selected_option_id: ['mcq', 'true_false'].includes(q.format) ? b.selected_option_id ?? null : null,
        answer_text: q.format === 'short_answer' ? b.answer_text ?? null : null,
        code: q.format === 'coding' ? b.code ?? null : null, language: q.format === 'coding' ? b.language ?? null : null };
      const { error } = await db.from('screening_answers').upsert(row, { onConflict: 'attempt_id,question_id' });
      if (error) return json({ error: 'Could not save your answer.' }, 500);
      return json({ ok: true, saved_at: row.updated_at });
    }

    if (b.action === 'run_samples') {
      if (q.format !== 'coding') return json({ error: 'Not a coding question' }, 400);
      const { data: samples } = await db.from('screening_coding_tests').select('label,input,expected_output').eq('question_id', q.id).eq('is_sample', true).order('position').limit(5);
      const results = [];
      for (const s of samples ?? []) {
        const r = await runOnJudge0(b.language, b.code, s.input);
        results.push({ label: s.label, verdict: judgeVerdict(r, s.expected_output), stdout: r.stdout.slice(0, 4000), stderr: (r.compileOutput || r.stderr || r.message).slice(0, 4000) });
      }
      return json({ results });
    }

    if (q.format !== 'voice') return json({ error: 'Not a voice question' }, 400);
    const path = `${a.test_id}/${a.id}/${q.id}.webm`;
    if (b.action === 'audio_upload_url') {
      const { data: saved, error: readError } = await db.from('screening_answers').select('audio_path').eq('attempt_id', a.id).eq('question_id', q.id).maybeSingle();
      if (readError) throw readError;
      const { data, error } = await prepareOneRecording(db.storage.from(BUCKET), path, saved?.audio_path);
      if (error === 'already_saved') return json({ error: 'Your recording is already saved. You cannot record this question again.' }, 409);
      if (error || !data) return json({ error: 'Could not prepare the recording upload.' }, 500);
      return json({ path, token: data.token });
    }
    // audio_saved: confirm the object exists before recording it.
    const { data: list, error: listError } = await db.storage.from(BUCKET).list(`${a.test_id}/${a.id}`, { search: `${q.id}.webm` });
    if (listError) throw listError;
    if (!recordingReceived(list, `${q.id}.webm`)) return json({ error: 'Recording was not received. Try again.' }, 409);
    const { error: saveError } = await db.from('screening_answers').upsert({ attempt_id: a.id, question_id: q.id, audio_path: path, updated_at: new Date().toISOString() }, { onConflict: 'attempt_id,question_id' });
    if (saveError) throw saveError;
    return json({ ok: true });
  } catch (e) {
    if (e instanceof Judge0Error) return json({ error: e.message }, 502);
    console.error('screening-runner', e);
    return json({ error: 'Something went wrong. Try again.' }, 500);
  }
});
