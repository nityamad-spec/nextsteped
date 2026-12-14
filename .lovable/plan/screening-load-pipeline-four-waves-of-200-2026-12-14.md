# Screening Load Pipeline: Four Waves of 200

## Goal

Extend the existing opt-in screening benchmark into an on-demand pipeline that I run when requested and report each time. It will use disposable screening tests and candidates, real screening runner/grader functions, and real Judge0 execution. It will not touch real candidates, send invitations, create admissions, or change application scoring and proctoring rules.

## Current foundation

- `scripts/screening-load/benchmark.mjs` already creates isolated fixtures, imports candidates, drives the production runner, measures requests, checks persisted answers/evaluations/ranking, and cleans up in dependency order.
- The current workload is a 25-candidate baseline followed by one 200-candidate burst, with three MCQs, one short answer, and one Python coding question containing one sample and two private cases.
- `prepare-mocks.mjs` currently substitutes Judge0 with temporary simulated functions. This pipeline will not use or deploy those mocks.
- The production runner now supports hall-code verification, device binding, offline bundles/sync, forward-only questions, violations, and retakes; the production grader resumes partially completed Judge0 evaluations without rerunning saved cases.

## Exact workload

Run two separate passes over the same four-wave schedule:

1. **Realistic pass:** four sequential waves of 200 new candidates. Candidates begin together within each wave, then use seeded, varied think/answering delays; stage-level requests are not artificially synchronized.
2. **Burst pass:** four sequential waves of 200 different new candidates. Sign-in and final submission use synchronized launch barriers; actual launch spread is measured.

This is **800 candidate runs per pass, 1,600 candidate runs total**, plus additional archived attempts created by the retake scenario and a small canary. A wave must reach terminal candidate states and finish its grading/results checks before the next wave begins. Any baseline integrity failure or provider-safety stop prevents further waves.

Each wave retains the existing written-test composition: three MCQs, one short answer, and one Python coding question with one sample and two private cases. Other languages and spoken sections are outside this run.

## Rule scenarios

Every candidate completes email/personal-code sign-in followed by the exam hall code. Within each 200-candidate wave, use an explicit run manifest with this proposed default allocation:

- **50 normal candidates:** complete the written test online, including a real Judge0 sample run and final grading.
- **50 offline/reconnect candidates:** obtain the question bundle, queue answers, forward navigation, section transitions, and timing locally without sending requests, then replay ordered sync batches on reconnection. Sample runs remain disabled offline; real Judge0 grading occurs after submission.
- **50 device/window candidates:** 25 sign in with a second device key after work begins and must submit as `other_device`; 25 report a window leave after work begins and must submit as `left_window` after the reopen allowance. Verify saved work and closed reasons.
- **50 strikes/retake candidates:** collect two violations, verify lockout, invoke the existing admin retake RPC, then start fresh from Section 1 and complete the retake. Verify earlier answers/scores are archived and excluded from current results.

The manifest will record the allocation and every candidate's scenario. A run cannot start if allocations do not sum to 200. The report will distinguish candidates, initial attempts, archived/locked attempts, and successful retakes rather than presenting them as one count.

## Build order

1. **Refactor the harness into resumable stages.** Add run configuration, scenario assignment, wave orchestration, checkpointing, and report generation under `scripts/screening-load/`. Preserve the fixture-ID allowlist and opt-in commands; do not add an app screen, scheduled job, database table, or production mock switch.
2. **Add setup and preflight.** Create only disposable `.invalid` candidates and uniquely named fixture tests, assign a hall code, publish through existing admin APIs, and save credentials only in the run's protected `/tmp` manifest. Check Cloud health, the admin session, existing live assessment activity, Judge0 connectivity, and available disk/report storage before load.
3. **Require a real-Judge0 canary.** Run the existing production sample and grader paths for a small disposable cohort. Confirm accepted output, wrong-answer handling, case-evidence persistence, pending/resume behavior, and grading idempotency. Stop before the 200-candidate waves on configuration, quota, timeout, or integrity failure.
4. **Implement both pacing models.** Add seeded realistic delays, sign-in/submission barriers for the burst pass, per-wave checkpoints, and resume-after-interruption. Retries may resume pending evaluation claims but must not blindly repeat submissions or conceal failed requests.
5. **Implement the four rule scenarios through existing APIs.** Use the same `verify`, `bundle`, `sync`, `leave`, `violation`, and `allow_screening_retake` paths as the app. No benchmark-only endpoint may bypass forward-only, timing, device, or lockout checks.
6. **Use production Judge0 paths.** Call `screening-runner` for eligible sample runs and `grade-screening-attempt` with the verified admin session for grading. Remove mock preparation/deployment from this run procedure. Record actual Judge0 attempts, concurrency, throttling, 429s, timeouts, pending evaluations, and resumed cases.
7. **Add correctness and unit coverage.** Extend the existing screening-load tests for wave gating, scenario allocation, realistic/burst scheduling, offline batching, retake accounting, cleanup ordering, and aggregate report calculations. Keep provider execution out of unit tests.
8. **Run, inspect, report, and clean up.** Execute only on request, capture health before/during/after each wave, inspect the isolated admin Results view, delete exact fixture IDs through guard-preserving APIs, and verify no temporary tests/candidates remain. No temporary provider functions are needed.

## Dependencies and safety gates

- **Judge0 capacity must be known before full load.** Confirm the account's request quota, rate/concurrency allowance, and acceptable execution budget with the admin. The existing handshake proves connectivity, not capacity. Set an explicit provider concurrency limit from that information; if it is unavailable, stop after the canary rather than guessing or claiming a 200-way Judge0 test.
- **Schedule away from real activity.** Preview and published candidates share the same Cloud backend. Fixture IDs isolate data, not CPU, memory, connections, storage, function capacity, or provider quota.
- **Use a disposable signed-in admin session.** No service-role key, database password, or provider secret is printed or stored by the scripts.
- **Allow enough time and provider budget.** Real execution and polling can make grading much longer than the previous simulated run. Each wave is bounded and resumable; a provider quota stop takes precedence over completing all four waves.
- **No emails or downstream decisions.** Invitations, admissions, Bolna calls, and real candidate records remain disabled and untouched.
- **No automatic infrastructure resize.** Health evidence may support a recommendation, but compute changes require separate approval.

## Measurements and report

Produce a run-specific Markdown report and summarize it in chat, with no credentials or candidate codes. Include:

- Per pass, wave, scenario, and operation: request count, HTTP/application failures, status classes, p50/p95/p99/max latency, throughput, timeout count, and actual burst launch spread.
- Judge0 sample/grading calls, configured and observed concurrency, rate-limit responses, execution timeouts, pending/resumed evaluations, and total grading duration.
- Integrity counts for expected submissions, saved answers, completed evaluations, scores, rankings, device closures, offline replay acknowledgements, violations, lockouts, archived attempts, and retakes.
- Cloud health snapshots and their limitations; snapshots are not exact peaks or proof of the bottleneck.
- Cleanup confirmation and explicit untested boundaries.

Correctness gates require no missing expected answers/evaluations, no incorrect final state, and no real-data writes. Since no response-time SLO was supplied, report latency without inventing a pass/fail threshold.

## Technical details

- Keep tokens, emails, access codes, hall codes, device keys, and checkpoints under `/tmp/screening-load/<run-id>/` with restrictive permissions; reports contain aggregates and fixture labels only.
- Store raw measurements as JSON and generate Markdown from them so totals cannot be hand-edited inconsistently.
- Reuse the existing grader's claim/resume behavior: completed Judge0 cases are persisted, and only remaining cases are executed on a later claim.
- Use API workers for the 200-candidate load, all from one machine/IP. Add only a small desktop browser smoke check for UI wiring; do not represent the run as 200 real browsers, physical devices, geographic traffic, fullscreen rendering, or a long-duration soak.

## Explicit limits

This run covers Python written tests with real Judge0, not multi-language compiler capacity, Bolna/voice load, email delivery, 200 simultaneous browsers, or production automatic grading triggers. Concurrent grading is deliberately driven by the admin-authorized harness and will be labeled as such.
