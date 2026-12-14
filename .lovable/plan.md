# Screening: One Unthrottled 200-Candidate Burst

## Goal

Run one disposable 200-candidate screening burst against the real Cloud runner, grader and Judge0 integration. All 200 synthetic candidates sign in together, answer the complete written test, submit together and proceed through grading. There is no harness-imposed Judge0 pacing or concurrency limit for this run.

Start immediately after plan approval, but only if the final preflight finds no real candidate mid-test. If real activity is present, stop before creating the fixture or making Judge0 calls and report that the run was deferred.

## Confirmed workload and budget

- One wave of exactly 200 candidates; no additional waves and no realistic-pacing pass.
- Every candidate uses the normal completion scenario. Offline, second-device, closed-window, lockout and retake scenarios are not part of this burst because all 200 must finish.
- Use the existing fixture shape: three multiple-choice questions, one short answer and one Python coding question with three grading cases, split between Technical aptitude 40% and Coding 60%.
- All candidates use personal-code sign-in followed by the hall code. No sample-run calls during the burst.
- Expected Judge0 usage: 200 candidates × 3 grading cases = **600 executions**, approximately **$1.02** at the owner-reported $0.0017 per use.
- Hard ceiling: **2,000 executions (approximately $3.40)**, including any reconciled grading continuation. The harness must refuse further provider work at the ceiling and report an incomplete run rather than silently reducing the workload.
- Reuse the passed `canary-20261214-2329` evidence for the unchanged runner/grader path; do not repeat its two-candidate canary or sample runs. Record that evidence in the burst manifest and stop if it cannot be validated.

## Harness changes

1. Add an explicit single-burst run shape to `scripts/screening-load/` without changing the existing four-wave mode. Its schedule contains one burst wave of 200, and its allocation is 200 normal candidates with every other scenario at zero.
2. Add an owner-approved unthrottled provider mode valid only for this single-burst shape. It removes provider spacing and harness concurrency caps while retaining execution accounting, safety stops and the 2,000-run ceiling. Do not describe this mode as a confirmed Judge0 account limit.
3. Preserve the production grading algorithm. Release all 200 initial grading claims together; each claim executes its coding cases in the existing sequence, with two cases on the first claim and the remaining case on a later claim. Measure actual dispatch and overlap without claiming that all 600 cases execute inside Judge0 at the same instant.
4. Generalize execution estimates and reports to use the selected schedule and allocation rather than hard-coded four-wave totals. The report must show one wave, 200 expected completers, 600 expected grading executions and the approved unthrottled mode.
5. Extend the local fake-cloud command tests and screening-load unit tests for schedule selection, 200-normal allocation, unthrottled dispatch, execution-cap enforcement, canary-evidence validation, aggregate totals and credential-free reporting. Run the existing screening regression checks before any live fixture write.

## Live execution

1. **Preflight:** verify the disposable administrator session, Judge0 connectivity, report disk space and the absence of non-fixture active screening attempts. Capture a Cloud health snapshot. No real candidate rows or credentials are exported.
2. **Create isolated data:** generate one uniquely named temporary test, an uppercase hall code and 200 `example.invalid` candidates. Validate the complete fixture against stored-data rules before the first write, then create and publish it through existing administrator APIs. Send no invitations and create no admissions.
3. **Synchronize sign-in:** start all 200 API workers together, with barriers at personal-code verification and hall-code verification. Record actual launch spread and every HTTP/application failure.
4. **Complete and submit together:** every candidate answers all five questions through the real forward-only runner and reaches the final-submission barrier. Release final submissions together; no artificial think time is added.
5. **Grade concurrently:** launch all 200 grading sequences without provider throttling. Continue pending claims through the existing resumable grader, reusing persisted case evidence rather than rerunning completed cases. Record Judge0 refusals, timeouts, pending responses and continuations.
6. **Verify integrity:** require 200 submitted current attempts, 1,000 saved answers, 1,000 completed question evaluations and 200 ranked results, with saved answers and calculated scores matching the fixture expectations. Any missing or incorrect state fails the integrity check and remains visible in the report.
7. **Inspect, report and clean up:** inspect the temporary test in Admin → Screening → Results, capture after-run health, generate aggregate JSON/Markdown reports, then delete only the exact fixture ID and its 200 synthetic candidates through the existing guard-preserving cleanup path. Verify that no fixture test, candidates or attempts remain.

A failed or uncertain write stops new work instead of being blindly retried. A resume may continue only reconciled, checkpointed steps. Provider failure, budget exhaustion or failed integrity produces an honest partial report; it is not counted as a successful 200-candidate run.

## Measurements

Report request counts, status classes, application/provider failures, timeouts, throughput, p50/p95/p99/max latency, actual sign-in and submission launch spread, grading duration, pending/resumed claims, execution reservations and estimated cost. Include before/during/after health observations where available and label them as snapshots rather than exact peaks.

No response-time target was supplied, so latency is reported without an invented pass/fail threshold. Correctness gates remain separate from performance observations.

## Technical details and limits

- Keep the run manifest, candidate credentials, tokens and health files under `/tmp/screening-load/<run-id>/` with restrictive permissions. Deliver only aggregate reports with no emails, access codes, hall codes, tokens or device keys.
- No database migration, application scoring change, proctoring change, production mock, benchmark-only bypass endpoint, scheduled job or infrastructure resize.
- This is 200 concurrent API candidates from one machine/IP, not 200 browsers, physical devices or geographic locations. It does not test fullscreen rendering, Bolna/voice, email delivery, non-Python languages, admissions or a long-duration soak.
- Concurrent grading is explicitly driven by the administrator-authorized harness, not represented as an automatic production grading trigger.
- The disposable fixture shares Cloud compute and Judge0 capacity with real users; fixture IDs isolate data, not resource consumption.
