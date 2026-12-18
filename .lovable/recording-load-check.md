# Recorded screening reliability check — 18 December 2026

## Scope and safety

Preview and published app share Lovable Cloud; neither is a separate load-test environment. No live candidate attempts, storage objects, agents or scores were changed by these checks. No real concurrent requests were sent to Cloud. A real 75-candidate storage/end-to-end test remains pending a separate Cloud environment or an exam-free window.

## Isolated concurrency result

The actual browser upload helper ran with intercepted storage and runner transports: 75 simultaneous candidate flows, five sequential 480,000-byte recordings per flow, 375 distinct saved objects, 1,125 runner requests (prepare, confirm, Next), and zero failed flows or cross-candidate object collisions. The last run completed the concurrency case in approximately one second locally. Synthetic transport delays were 5 ms; this is NOT a prediction of real upload latency, hall Wi-Fi capacity, Cloud throughput or audio grading concurrency.

## Browser result

Headless Chromium used its synthetic microphone and the actual screening page. All external calls were intercepted. Checks passed: prepare while recording; Next blocked until confirmation; failed transfer retries identical WebM payload; no Record again; saved-answer reload does not reopen the microphone; Next reveals only the next question. The captured sample is a valid mono 48 kHz Opus WebM; this very short synthetic sample does not validate two-minute real speech quality.

## Changes verified

- One capture in the candidate screen, including a same-browser interruption marker; retry means saving the original captured blob only.
- New signed upload tickets do not permit overwriting existing audio; saved answers refuse new upload tickets.
- Upload URL preparation overlaps speaking, reducing the work after Stop. Mono Opus requests 32 kbps (roughly 480 KB per two-minute answer before container overhead; browser actual bitrate may differ).
- A completed transfer retries confirmation only. A missing upload response checks whether storage received the audio before asking the candidate to retry.
- Snapshot reuses its already-read answers, skips coding samples for non-coding sections and runs independent voice configuration reads in parallel. No early-success or optimistic forward-only bypass was introduced.
- Storage confirmation checks the exact nonempty object; answer-save errors are no longer ignored.

## Current Cloud health

Read-only snapshot: memory 37%, connections 14/90, pool clients 4/400, no recent exhaustion alerts. This is a point-in-time observation, not peak-load certification.

## Remaining limits

A failed recording lost by closing the browser cannot be reconstructed; the page warns against leaving before saving. The same-browser interruption marker is supplemental, not a server-side microphone-start reservation. A deliberate client modification before any upload is not prevented by that marker; a strict server-reserved capture-start rule would need persisted reservation state. Previously issued upsert-enabled upload tickets are not revoked by this change. Existing published browser bundles need publishing to receive the one-capture controls and upload preparation. No real Hall Wi-Fi, 75-user Cloud storage burst or grading load was exercised.
