# Screening pressure test — 200 candidates

Executed 12 December 2026 UTC. **No request failures or missing scores observed**, but substantial latency increases under synchronized load. This is one bounded run, not a production-capacity guarantee.

## Scope and result

Real Cloud candidate verification, answer persistence, server-timed sections, submissions, evaluation claims/persistence and SQL ranking. Temporary copied grader/sample functions replaced only Judge0 execution with a synthetic 500–1500 ms delay; production functions were unchanged. API clients ran from one machine, not 200 browsers.

| Integrity check | Baseline | Full burst |
|---|---:|---:|
| Candidates / submitted attempts | 25 / 25 | 200 / 200 |
| Saved answers | 125 | 1,000 |
| Completed evaluations | 125 | 1,000 |
| Correct expected composite scores | 25 / 25 | 200 / 200 |
| Ranked attempts | 25 | 200 |
| Request failures | 0 | 0 |

The 200-candidate scenario made 3,401 measured requests (all HTTP 200), completed in 82.25 seconds, and launched its final submission requests within 10.33 ms. The 25-candidate baseline completed in 34.75 seconds. No retries hid request failures; coding pending responses resumed as designed.

## Latency

| Operation | 25 candidates p95 | 200 candidates p50 | 200 candidates p95 | 200 candidates p99 |
|---|---:|---:|---:|---:|
| Verify | 2.87 s | 4.10 s | 4.29 s | 4.36 s |
| Start aptitude section | 1.75 s | 6.60 s | 7.09 s | 7.22 s |
| Save aptitude answer | 0.95 s | 3.07 s | 3.66 s | 4.80 s |
| Finish aptitude section | 2.43 s | 4.99 s | 5.13 s | 5.20 s |
| Start coding section | 2.09 s | 5.85 s | 6.14 s | 6.18 s |
| Save code | 1.06 s | 2.89 s | 3.06 s | 3.16 s |
| Run sample (mock) | 4.12 s | 4.13 s | 4.59 s | 4.70 s |
| Final submission | 1.62 s | 5.53 s | 5.88 s | 5.96 s |
| Grade MCQ | 3.06 s | 4.48 s | 6.18 s | 7.48 s |
| Grade short answer | 1.28 s | 4.08 s | 5.25 s | 5.61 s |
| Grade coding request (mock) | 3.65 s | 4.45 s | 6.58 s | 7.51 s |

One results/ranking read took 371 ms at 200 candidates versus 289 ms at 25; one sample is not a percentile distribution. Coding took two grading requests per candidate to complete three test cases. Maximum observed request latency was 8.36 seconds (MCQ grading).

## Health and risks

- Cloud health remained up. Before load: memory 48%, connections 13/60. During snapshots: memory 65% then 60%, connections 35/60. Disk remained 7%, restarts 0, no resource-exhaustion alerts. Cumulative rollback count stayed 131,984. These snapshots are not exact peaks and do not identify which layer caused queuing.
- The data persisted correctly, but section starts and final submissions can feel slow at a synchronized 200-candidate burst. An acceptable response-time target was not specified, so no latency SLO pass is claimed.
- Preview and published app share this database. Isolated test IDs protect data scope, not compute capacity; future benchmarks should be scheduled away from live assessments or use a separate backend.
- Save/finish racing, duplicated submissions and retry storms were not tested: this harness awaits saves before finish. The current runner uses multiple separate writes for transitions/submission; this benchmark does not prove their atomicity under failure.
- Real Judge0 throughput, quotas, rate limits, compiler correctness and polling behavior are **not tested**. Synthetic mocks cannot establish these limits.
- This deliberately runs grading concurrently across candidates. The existing administrator Grade submissions button processes candidates sequentially; simultaneous candidate submissions do not automatically launch concurrent production grading.
- SQL ranking preserves ties: 100 candidates scored 100 and qualified under Top 10 because equal scores share rank 1; the other 100 scored 90. This is existing tie-inclusive behavior, not a load defect.
- No long-duration autosave/polling soak, geographic variation, multi-language compilation, browser/fullscreen/proctoring load, voice, emails, or admissions were included.
- Previous estimates of connection pools, timeouts, cold starts and query counts were not verified configuration values; use these actual measurements instead.

## Recommendation

200 concurrent API candidates succeeded in this specific workload, with zero data loss, but do not equate this with acceptable production UX or full external-service capacity. Next priorities: agree latency targets; profile multi-query section-start/submission paths; add controlled save/finish race and retry tests; validate real Judge0 separately with provider allowance. Increase compute only after measuring a sustained compute bottleneck rather than assuming it from this run.

## Cleanup

Both fixture tests, 225 candidates and all dependent attempts/answers/evaluations were removed using exact created IDs and existing guard-preserving APIs. Temporary mock function deployments and disposable administrator profile were removed. No live test, roster, course, pathway, email, provider configuration or grading logic changed. The administrator Results UI readback showed 200 submitted, 200 evaluated, 95% average and 200 leaderboard entries before cleanup.
