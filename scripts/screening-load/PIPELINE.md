# On-demand real-Judge0 pipeline

The agent runs this only when requested. No app screen, scheduled job, schema change, or mock/bypass endpoint is added. **Building this pipeline does not run a load test.**

## Confirmed workload and budget

The owner caps this run at **2,000 Judge0 executions** and chose **one run of four sequential waves of 200 candidates** (800 total), retaining three coding grading cases and disabling sample runs during load. To retain both requested traffic styles within that cap, waves 1–2 use realistic pacing and waves 3–4 use synchronized bursts. Results remain separate by pacing style and wave. No next wave starts until candidate outcomes, grading, persisted answers and ranking for the previous wave are verified. Retakes add 200 archived attempts across the run, not extra candidates.

Each wave has 50 normal, 50 offline, 25 second-device, 25 closed-window and 50 strike/retake candidates. All sign in with a personal code then the hall code. The fixture has 3 MCQs, 1 short answer, 1 Python coding question and 3 grading cases (one marked sample); aptitude/coding weights are 40/60. **No sample-run requests occur in the four load waves.** The separate two-candidate canary checks accepted and wrong-answer sample runs and final grading.

Realistic pacing is reproducible: MCQ 5–15s, short answer 10–20s, code 30–60s. These are **compressed synthetic think times, not a claim about real students**. Burst mode removes think delays and barriers both sign-in steps and final written completion. Device/window groups intentionally submit early and do not enter the final barrier. Offline events stay local until real elapsed time passes, then are sent as ordered batches of at most 40. No sample execution is requested offline.

Expected executions: **1,808** = 4 waves × 150 coding completers × 3 grading cases + 8 canary executions. Owner-reported Basic pricing is **$0.0017/submission**, so estimated spend is **$3.07** before failures/retries, with a **$3.40 hard cap**. Pricing is owner-reported, not a provider invoice or a confirmation of rate/concurrency limits. Execution reservations are conservative when outcomes are uncertain; never reset the counter to recover budget. Further pending/claim retries can consume the remaining 192-execution allowance.

Provider polling: the production helper submits one job and polls up to 20 times, so one execution can use up to 21 provider HTTP requests. The gate spaces jobs conservatively against the confirmed request-per-minute limit. It limits harness dispatch, **not the provider's actual queue or account usage by other apps**. Coding cases are executed serially by the production grader, two on its first claim and the last case on a subsequent claim. Completed cases are not rerun. Provider errors stop new provider work and subsequent waves; failures remain in reports.

## Prerequisites

- A disposable **app administrator** session in a protected file containing `access_token`. No account creation or role modification by the pipeline.
- Existing publishable Cloud environment configuration. Provider secrets stay in edge functions.
- Confirm `judge0Concurrency`, `judge0RequestsPerMinute` and an assessment-free window. Supply these in the `/tmp` manifest `config`; no real account limits are defaulted. `maxExecutions` defaults to the owner's 2,000 cap and cannot be raised through configuration. Full load additionally requires `limitsConfirmed` and `safeWindowConfirmed`.
- Preflight checks admin identity, free disk, non-fixture active screenings and the existing Judge0 handshake. It does not infer academic activity or provider allowance from connectivity. The operator confirms no real academic assessment/class activity. **Rate/concurrency allowance is still unconfirmed; no live execution yet.**

## Small sequential canary without confirmed capacity

With explicit owner approval, set `config.serialCanary=true` and run only `canary`. This processes the two candidates and their grading one at a time, with conservative provider dispatch of one possible execution per minute and at most eight execution reservations. These are test safety choices, not confirmed account limits. No full-load gate is relaxed; `run` still needs actual provider limits and an assessment-free window.

## Approved single unthrottled burst

The owner separately approved one burst of **200 normal completers**, with synchronized personal-code sign-in, hall-code sign-in and final submission. No offline, device/window, strike or retake scenarios are included because every candidate must finish. There are no candidate sample runs. The passed `canary-20261214-2329` is reused as evidence for the unchanged runner/grader path, so the expected load is **600 real grading executions** (200 × 3 cases), about **$1.02** at the owner-reported price. The same **2,000-execution hard cap** applies.

Initialize this shape with `bun scripts/screening-load/pipeline.mjs init <run-id> single_burst`. Initialization reads the passed-canary Markdown evidence (override its local path with `SCREENING_CANARY_EVIDENCE_FILE` for tests) and refuses missing/incomplete evidence. The manifest has `runShape=single_burst`, `unthrottledBurst=true`, 200 normal candidates and all other scenarios at zero. This explicit mode does not require provider rate/concurrency inputs and does not claim to know Judge0's account limits. It removes harness provider spacing/concurrency limits only; production grading still runs two cases on the first claim and one on the next. `safeWindowConfirmed` still must be set from the owner's timing approval, and preflight must find no real active screening immediately before the run.

The single-burst report uses the selected schedule rather than four-wave constants. It must verify 200 submitted current attempts, 1,000 saved answers, 1,000 completed evaluations and 200 rankings. Provider refusals/timeouts and incomplete outcomes remain failures, not a successful burst.

## Commands

Use a unique run ID, for example `screening-20261215-a`. All files go to `/tmp/screening-load/<run-id>/` with restrictive permissions.

1. `bun scripts/screening-load/pipeline.mjs init <run-id>` — local manifest only, no service requests. Fill its `config` from confirmed limits; see `config.example.json`.
2. Set `SCREENING_LOAD_OPT_IN=yes` and, if needed, `SCREENING_ADMIN_SESSION_FILE` to the disposable admin session file. Never put tokens in command arguments.
3. `bun scripts/screening-load/pipeline.mjs preflight <run-id>` — refuses missing limits/session, insufficient full-run budget, active non-fixture screenings or failed connectivity. The existing handshake updates only its normal provider connection record.
4. `bun scripts/screening-load/pipeline.mjs canary <run-id>` — creates only the canary fixture; checks accepted/wrong sample runs, real grading, pending/resume, saved case evidence and a repeat completed grading claim. Full load requires canary integrity to pass.
5. `bun scripts/screening-load/pipeline.mjs run <run-id>` — bounded agent background task. Creates each exact wave fixture on demand, checkpoints/reports after each wave and leaves data for Results inspection. If it takes more than an hour, stop at a completed-wave checkpoint and resume in a later bounded task; never detach work.
6. `bun scripts/screening-load/pipeline.mjs inspect <run-id>` — read-only integrity recomputation for candidates recorded as complete. Inspect the disposable test in Admin Screening Results too.
7. `bun scripts/screening-load/pipeline.mjs report <run-id>` — local credential-free `REPORT.md` and `report.json`; runs after failure without an admin session. Preserve these aggregates before sandbox pauses; raw manifests/tokens must never be copied into the repository or delivered.
8. `bun scripts/screening-load/pipeline.mjs cleanup <run-id>` — deletes only exact ID/title-matched fixtures, candidates and dependent data; clears coding cases/questions/sections in dependency order and verifies absence. Cleanup works after a budget stop. No guard is disabled.

Before the first write of any fixture, `setup` checks the whole test, sections, questions, grading cases and candidate rows against the screening tables' stored-data rules (for example uppercase 4–12 character hall codes) and refuses locally on a mismatch; when those rules change, update `fixtureIssues` in `workflow.mjs` with them.

`setup` creates only the canary without running candidates. Repeated setup on an incomplete fixture refuses continuation; cleanup then use a new run ID. No command accepts a real test ID as a target. The `testing/fake-cloud.mjs` preload is only for command tests, refuses all hosts except `mock-cloud.invalid` and must never be deployed or used for performance claims.

## Checkpoints, failures and health

Writes record intent before sending and acknowledgement afterward. Repeating a completed step returns its checkpoint, not another mutation. If an operation started but its outcome is unknown, stop, inspect the exact disposable fixture and reconcile it; the pipeline does not guess whether the write occurred. Candidate state, token, page key, event queue and expected answers stay local. A failed/uncertain operation requires review rather than deleting its checkpoint and blindly trying again. Grading `pending` is a documented new claim; a completed case is reused by the production grader.

After a safety stop during grading, `bun scripts/screening-load/pipeline.mjs reconcile <run-id>` reads the stored evaluation state of the exact fixture and aligns interrupted **grading** checkpoints with it: completed evaluations are acknowledged without another request, pending or never-created ones are claimed again (saved cases are reused, never rerun), and failed ones are claimed with the grader's explicit retry flag. It writes nothing to the backend, refuses while an evaluation is still being processed, and leaves every non-grading interrupted step refusing as before. `run` then continues the same wave.

For Cloud health, the agent captures tool observations before/during/after waves and records aggregate snapshots with `SCREENING_HEALTH_FILE=<protected-json-path> bun scripts/screening-load/pipeline.mjs health <run-id>`. Shape: `{pass,wave,phase,source,observedAt,metrics}`; phase is before/during/after. Health files are written separately from the running manifest so observations cannot overwrite checkpoints. No private logs or keys. These are observations, not exact peaks. Reports explicitly state when no health observations were supplied. HTTP timings are end-to-end, not database transaction times.

Reports split pacing/wave/scenario/operation latency (p50/p95/p99/max), failures, timeout/application/provider failures, throughput, actual burst spread, expected/persisted state, scores, ranking, archive/retake audit and cleanup. Provider reservations are upper bounds, not billing records or exact provider HTTP counts. No latency SLO was provided: report performance without inventing a latency pass threshold.

## Exclusions

Single-machine/IP API load, not 200 browser instances, physical devices, geographic distribution, authentic fullscreen rendering or a long-duration soak. Add a small desktop browser smoke check during a live run using an isolated fixture. No Bolna, emails, admissions, production configuration changes or infrastructure resize. Concurrent grading is harness-driven admin execution, not an automatic production trigger. Fixtures share Cloud compute and Judge0 quotas with real users despite data isolation.
