# Screening pressure benchmark

For the **four-wave and approved single-burst real-Judge0 on-demand pipelines**, use [PIPELINE.md](./PIPELINE.md). The procedure below is the historical simulated-provider benchmark, not either real-provider run.

Opt-in benchmark, not part of the application. It writes only its own disposable fixtures using existing administrator APIs. Never run it against a real screening test or a live candidate roster.

## Workload

- A 25-candidate baseline followed by 200 concurrent API clients.
- Two sections: three MCQs plus one short answer, then one Python coding question with one sample and two private cases.
- Real Cloud verification, server timers, answer writes, section transitions, final submissions, persisted evaluations, and SQL results/ranking.
- A synchronized launch barrier for each operation; actual request launch spread is measured rather than claiming all requests arrive at exactly the same instant.
- Expected composite scores alternate between 100 and 90, checking both correct and incorrect objective answers.
- Grading is concurrent across candidates but sequential across each candidate's questions. Pending coding evaluations are resumed through the existing claim mechanism.

## Mock boundary

`prepare-mocks.mjs` copies the deployed function source into two temporary functions and substitutes **only** Judge0 execution with synthetic 500–1500 ms waits. The temporary grader also adds one allowlist lookup. The production runner and grader are never edited. Temporary functions restrict access to the exact fixture test IDs and expire after 45 minutes; the grader retains server-verified administrator authorization. Neither function accepts a caller-selected mock mode for real attempts.

This measures Cloud performance with a simulated dependency, **not real Judge0 capacity**. It does not measure browser rendering, fullscreen/proctoring, geographic traffic distribution, a long-duration soak, real invitation delivery, voice processing, or live provider rate limits. API clients run from one machine/IP. The production admin evaluation button schedules differently from this intentionally concurrent benchmark.

## Execution

Requires a disposable signed-in administrator session from the platform and the existing publishable Cloud configuration. No private server keys are read or stored by these scripts.

1. Run `bun scripts/screening-load/benchmark.mjs setup`.
2. Run `bun scripts/screening-load/prepare-mocks.mjs` and deploy only `screening-load-grader` and `screening-load-samples`.
3. Run `bun scripts/screening-load/benchmark.mjs run` as a bounded background task.
4. Review `/tmp/screening-load/report.json`. A baseline failure stops the 200-candidate burst. HTTP/application failures, score mismatches and incomplete evaluation are explicitly reported; no retries conceal failed requests.
5. Inspect the isolated test's Results tab and compare persisted submissions and evaluations.
6. Run `bun scripts/screening-load/benchmark.mjs cleanup`. It deletes its candidates, reverts only its now-zero-attempt test through the admin RPC, and removes its questions/cases/sections in dependency order before deleting its test. Never disable integrity guards for cleanup.
7. Delete both temporary deployed functions and their generated source directories. Remove only the disposable administrator profile created for the check.

Candidate tokens, email addresses and codes are saved exclusively under `/tmp/screening-load/fixtures.json`, never in reports or source control. Reports contain aggregate metrics and errors without credentials. No invitations or downstream admissions are sent.

Health snapshots are point-in-time observations, not peak telemetry or proof of lock-wait attribution. Response latencies are measured end-to-end from the harness; they are not database transaction timings. There are no agreed performance SLOs in this request, so report measured latency without inventing pass/fail latency thresholds.
