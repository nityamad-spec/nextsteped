# Roadmap

- [x] Remove re-recording controls; retry the same captured audio only, block interrupted same-browser restarts, and issue write-once uploads. New server guard deployed; no schema changes.
- [x] Prepare uploads during recording and reduce snapshot overhead. 50 focused tests and Chromium recording/retry/reload/Next checks pass; 75 concurrent simulated flows saved 375 objects with 1,125 requests. Playback location confirmed in admin Results; real user audio was not listened to. Report: .lovable/recording-load-check.md.
- [ ] Real 75-candidate storage/end-to-end load test waits for an exam-free window or a separate Cloud environment. Confirmed preview shares live Cloud; owner prefers isolation. No load writes to live candidate attempts.

- [x] Switch screening voice to a natural interviewer-led conversation: per-question countdown, Next button, spoken cue and question tracker removed; start and in-call instructions give the interview length, question count and roughly 2 minutes per answer; rejoin starts from question 1. Section is already 12 minutes. No database changes or live Bolna agent edits.
- [ ] Owner replace the progression rule in each of the four Bolna canvases with natural progression, set each agent's call time limit to 12 minutes, and run a real microphone interview; publish the app for the public site.

- [x] Replace screening voice silence progression with Next/expiry only; 37 focused tests and five isolated Chromium interview checks pass (answer + silence, manual Next, expiry, full allowance reset, final closing); screening sync function deployed, build OK. No schema, scoring, live Bolna canvas or candidate data changes.

- [x] Simplify Bolna linking to the top Question sets pills, one agent field and selected-set status. Six focused tests and five Chromium checks pass for retained edits, intercepted save/reload, status and published lock; build OK. Shared sync settings labeled honestly; no schema, live mappings or distribution changes.

- [x] Bolna linking follows the selected authoring set with a synchronized dropdown and saved per-set badges. 36 focused tests and Chromium checks pass for both selectors, unsaved edits, intercepted save/reload and published locks; no schema changes or live agent edits.

- [x] Add per-set Bolna agent ID fields and save-only mapping that preserves external canvas prompts; draft locks and random set assignment remain unchanged. 35 focused tests and signed-in Chromium checks for four fields, intercepted save/reload, duplicate protection and published locks pass; save handler deployed, build OK. No schema changes or live agent mappings changed.
- [ ] Owner paste the four real agent IDs and save links in the draft test; real Bolna calls against these mappings remain unverified.

- [x] Correct screening voice to screen-controlled four-second silence progression; Next and expiry send the same cue, final closing waits, and synced prompts never advance independently. 49 focused tests and a five-question Chromium interview with real local audio detection and simulated Bolna cues pass; no database changes. Sync functions deployed, no existing agents or candidate records changed.

- [x] Hands-free screening voice progression and post-question timer reset added; screening-only prompt deployed. 34 focused tests and a five-question Chromium walkthrough with simulated interviewer speech and real browser audio analysis pass. No database changes; real Bolna conversation remains unverified.
- [ ] Publish the updated app and perform a real microphone interview with the owner-updated Bolna canvas; live recognition of cues and long thinking pauses remains unverified. Future Sync with Bolna uses the corrected screen-controlled rule.

- [x] Voice interview: question countdown starts after the interviewer finishes asking; Next / time-up speaks "Please move on to the next question." into the call; interviewer rules updated and deployed. 29 focused tests pass and a real-browser call loopback confirmed the spoken request reaches the far end, mute still works and the microphone returns. No database or grading changes.
- [ ] Sync with Bolna on each voice test so interviewers get the new move-on rule — owner will do this.
- [ ] Real Bolna interview to confirm the interviewer obeys the spoken request and question timers start at the right moment — needs a person with a microphone.
- [x] Grading ignores the automated "Please move on to the next question." line (transcript marker + scorer and listening instructions); a rejoin after a dropped call opens straight on the reached question with no greeting. 47 focused tests pass; two real calls to a temporary Bolna interviewer confirmed a rejoin at question 2 opens on question 2 and continues to question 3, and a first call greets then asks question 1; temporary interviewer and helper removed. No database changes.
- [ ] Sync with Bolna again on each voice test — until then a rejoin still starts over. After syncing, the Bolna dashboard shows the welcome message as {interview_opening}; edit the welcome in NextStepEd, not in Bolna.

- [x] Screening voice Delivery judged by AI from the saved recording (clarity, pace, composure; accents never marked down), transcript fallback, admin playback and override unchanged; no database changes. 39 focused tests pass; a temporary two-question interview was graded end to end on the deployed function (one listening pass, 0.015 credits for 46 seconds) and shown in admin Results; fixture and helper removed. Real Bolna recording not exercised: none exists yet.

- [x] Add screening header quick rename for draft, published, and closed tests; three focused tests, rollback-only database guard checks, and signed-in browser save/cancel/validation/header/list checks pass. Browser saves were intercepted; real test names remain unchanged.

- [x] Update and deploy patient Bolna sync defaults (1000ms endpointing, 800ms delay, four-word interruption threshold and hesitation guidance); seven focused tests pass and both deployed sync functions reject invalid authentication. Existing agents require an admin sync; real hesitation behavior requires a microphone call.

- [x] Add live-voice question countdowns, authored timing instructions, Next/expiry progress: 38 focused checks and simulated candidate browser checks pass; runner deployed, no database or grading changes. Real Bolna conversation remains unverified.

- [x] Add admin grading worker selector (1, 2, 5, 10, 20, 50), default 5, disabled during grading, with high-load warning for 20/50. Six concurrency tests and simulated browser checks (2/50 workers, all choices and narrow screen) pass; no live grading or database changes.
- [ ] Prior parallel-grading test harness failure remains awaiting approval to fix; new selector checks do not resolve that earlier test.

- [x] Resend NRIIT invitations only to still-invited candidates with unchanged codes: 115 initially eligible, 112 resent and logged sent, 2 skipped after starting, 1 suppressed due to opt-out. All 112 invite counters updated; inbox delivery remains unverified.

- [x] Add screening submission saving bar, visible confirmed transition and exit warning; 24 focused tests and simulated online/offline browser submission checks pass without database changes or live candidate writes.

- [x] Add and locally verify the explicit single 200-candidate unthrottled real-Judge0 burst, reusing the passed canary and retaining the 2,000-execution cap.
- [x] Run the approved burst immediately if final preflight finds no real candidate mid-test; verify 200 completions, inspect Results, report and remove the exact temporary fixture.
- [x] Include owner-reported Judge0 price ($0.0017/submission) in estimated costs.
- [x] Owner chose one four-wave run (800 candidates), three grading cases, no sample runs during load, within the 2,000-execution cap.
- [x] Approved CLI test setup correction and local command checks pass: two-step sign-in, accepted/wrong samples, pending/resumable grading, repeated claims, inspection and fixture cleanup use a local fake transport only.
- [x] Extend screening load pipeline: one four-wave run of 200, both pacing styles, real Judge0, scenario-specific integrity checks, checkpoints, reports and safe cleanup; 20 pipeline checks and all 123 screening regression checks pass; no live load executed.
- [x] Fix harness page IDs to 32 lowercase hex characters and enforce the format in local transport tests; 125 screening checks pass.
- [x] Load-test hall codes now use the stored uppercase format and all test data is checked locally before any write; 127 screening checks pass.
- [x] Sequential real-Judge0 canary (canary-20261214-2329) passed: 2 made-up candidates, hall-code sign-in, 10/10 answers and evaluations, scores 100 and 30 as expected, 8 execution reservations at peak 1, 0 failed requests. Report in Files: screening-canary-2026-12-14-passed.md.
- [x] Removed the canary's temporary test (canary-20261214-2329) through the admin-only unlock with a real administrator session; verified no test, candidates, attempts or sections remain.
- [ ] Full four-wave load remains blocked pending confirmed Judge0 rate/concurrency limits and an assessment-free window. The run also needs a passed canary in the same run record.

- [x] Screening one-device lock: attempt tied to the browser from sign-in, any other browser/device submits it, 30-second reopen allowance after the test page closes (once a section has begun), admin Allow retake for submitted candidates. 11 focused tests; live service checks and a real browser run on a temporary test (reload continues, second device refused, window closed 50s submitted, late close report ignored, retake RPC admin-only) pass; fixture removed.
- [ ] Click Allow retake for a submitted candidate in the admin page — not exercised in a browser (no admin session); the retake itself was run as an admin on temporary candidates.

- [x] Submit the two stuck NRIIT attempts as-is (saved answers kept; read back as submitted). Add 5-minute between-section break with server auto-submit, test-closing submit, admin Force submit and Submit expired, and answer saving on navigation/page close with on-device backup and retry. 22 focused tests and simulated candidate checks (save on Next, offline restore/resend, save on close, break countdown → submitted) pass; runner deployed.
- [ ] Verify admin Force submit / Submit expired on a real in-progress candidate — not exercised: no open attempts exist and live candidates must not be force-closed for a check.

- [x] Add candidate total-test answered-question progress across sections; 13 focused tests and simulated browser checks pass for unequal sections, skipped/cleared answers, refresh, 100% completion and mobile layout. Live interview questions count after an ended connected conversation; runner deployed and invalid-token rejection verified. No database changes or live candidate writes; real candidate aggregate readback was not exercised.

- [x] Fix screening set deletion with coding test cases, individual coding-question deletion, and draft-section cascades; rollback-only database regressions passed for cleanup, other-set preservation, admin access, published locks, missing sets, and final-set protection. Browser-only admin confirmation/refresh passed; NRIIT content remains unchanged.

- [x] Screening voice sections: several interview questions per set, one Bolna interviewer per set holding all of them, live in-browser conversation with one reconnect, per-question scoring from the conversation transcript, recorded-answer fallback when no interviewer is synced. 34 focused tests and simulated candidate screens pass.
- [ ] Verify a real Bolna conversation end to end (Create/Sync, live call, transcript retrieval, scoring) — needs a disposable draft test, a microphone and Bolna minutes; not exercised.

- [x] Build and run isolated 25-candidate baseline and 200-candidate technical screening burst; 3,401 measured requests at 200 candidates, zero errors, 200 submitted and 1,000 correct persisted evaluations; p95 final submission 5.88s. Admin Results readback passed; temporary fixtures and mock functions removed; real Judge0/browser/soak capacity remains outside this simulated-provider benchmark.

- [x] Screening parallel question sets: test-wide sets, optional cloning, strict equal per-section counts, random attempt assignment, set-scoped grading and results/export.
- [x] Verify set management, publishing parity, random assignment and set-isolated scoring with focused tests and isolated end-to-end fixtures; 36 focused tests, clean typecheck/build, real eight-candidate assignment and narrow-screen rendering pass. Temporary fixtures and admin profile removed; existing screening submissions unchanged. Live Bolna sync not exercised.

- [x] Add live invitation percentages and two-stage recording/candidate deletion progress bars; nine focused tests and signed-in narrow-screen simulated workflows pass with no runtime errors, emails, or live deletions.

- [x] Delete all screening candidate recordings from private storage before deleting selected candidates and their cascaded submissions; shared single/bulk flow, 11 focused tests, real signed-in storage-then-record deletion and readback passed with isolated temporary data only.

- [x] Add screening invitation emails with test details, schedule, candidate email and four-digit code; support optional post-import sends and manual selected/uninvited/resend actions.
- [x] Track successfully queued screening invitations and show a waiting page for valid candidates whose draft/scheduled test has not opened.
- [x] Deploy email and runner functions; nine focused tests, typecheck and simulated-send mobile browser checks pass with no runtime errors. No real candidate emails were sent; live inbox delivery remains unverified.

- [x] Screening Phase 4: admin-triggered resumable objective/Judge0/voice evaluation, shared behavioral rubric, SQL ranking, audited score overrides, results/export, and repeat-safe batch course/pathway admission.
- [x] Phase 4: 46 focused tests and rollback-only ranking/cutoff/permission regressions pass; live isolated candidate submissions, sample/private Judge0 grading, synthetic voice upload/transcription/scoring/playback, overrides, tied ranks, pathway admission UI, course roster handoff, repeat safety and CSV readback pass. Desktop/mobile have no page overflow; preview build clean. Created fixtures and synthetic audio removed.
- [ ] Phase 4 peak-concurrency grading and live Bolna Create/Sync — not exercised; requires load/provider allowance and a disposable agent. Existing-student direct course enrollment remains unverified; new-candidate roster handoff passed.

- [x] Screening Phase 3: /screening portal with email + code sign-in, full-screen two-warning lock, strict server-timed sections, choice of six coding languages with sample tests, voice recording to private storage without playback, and admin Allow retake for a fresh restart.
- [ ] Verify sample-test runs and a voice upload in a real candidate session — not exercised to avoid using code-runner quota and microphone access.

- [x] Screening Phase 2: add admin-only multi-section authoring for aptitude, coding and voice; strict per-section timers, weights, question/test-case editors, ranking settings and validated publishing.
- [x] Pass 13 focused checks and rollback-only database safeguards; verify temporary-admin create → Aptitude/Coding/Voice authoring → Top-N settings → publish → locked reload on desktop/mobile with no runtime errors or horizontal overflow. All temporary tests and the temporary profile were removed; existing screening tests were unchanged.

- [x] Add owner-only rename controls to the professor pathway list, setup overview headings and step heading using existing permissions, with no database changes; 57 tests pass and signed-in preview-intercepted saves/readback/reload pass on desktop/mobile without changing live pathway names. Live rename persistence was not exercised.

- [x] Standardize server-side academic void recording/reopening and submission gates; preserve separate audit tables and existing pathway enforcement.
- [x] Reuse Proctoring Locks controls for pathways with bulk reopening, private live updates, and shared client helpers.
- [x] Pass 73 focused tests and rollback-only database checks; verify real academic/pathway bulk reopening and reload with temporary test-account fixtures, desktop/mobile rendering, and a clean preview. Remove test courses/pathways; no existing student lock changed. Live notification delivery and peak-concurrency load remain untested.

- [x] Update Employment behavioral scoring to Delivery 20%, Language 20%, Structure 25%, Substance 35% on the standard 1–4 scale; preserve legacy results and zero credit for missing speech, with no database changes.
- [x] Deploy scorer; 62 focused tests pass, synthetic live AI evaluation succeeds, signed-in setup and preview-only populated professor score details render on desktop/mobile with no runtime errors. Live student submission/save-readback was not exercised to avoid changing real results.

- [x] Add unified technical/behavioral diagnostic set editing with independent voice questions and no database changes.
- [x] Replace Bolna pool sampling with one agent instructed to choose one complete behavioral set; 55 tests and preview-only save/sync/reload checks pass without live writes.
- [ ] Verify model-directed random set selection in a real Bolna interview — requires a live test call; no live agent was changed for this verification.

- [x] Add technical diagnostic set switching, labels and independent question editing using existing save/load support; retain Combination and shared behavioral agent pool, with no database changes.
- [x] Pass 55 focused checks and signed-in desktop/mobile set switching, upload, edit, remove, exclusive sections and Combination; preview-intercepted generation/save/reload verified without live data writes. Live persistence and student random assignment not exercised in this request.

- [x] Add single-agent behavioral question-pool count controls and shared sampling prompts without database changes; 32 tests pass, function deployed, signed-in desktop/mobile controls and simulated sync verified without live writes. Live call sampling remains unverified and model-directed, not guaranteed random assignment.

- [x] Add Employment-only diagnostic question calibration, active-time/integrity capture, weighted technical and structured voice scoring, and persisted score breakdowns.
- [x] Add admin composite ranking, advisory flags, low-technical filtering, detailed score review, and scoring retry without automatic disqualification.
- [x] Apply migration 0054; deploy generation/scoring functions; pass 69 focused checks and all 659 executed full-suite tests, with clean typecheck/build and anonymous-request rejection. Two unrelated test files cannot load because document.queryCommandSupported is missing.
- [ ] Verify a populated live admin ranking and AI-scored submission — the available signed-in account is a student, no pathway attempts exist, and live verification must remain read-only.

- [x] Create independent Employment pathway tables for jobs/target role, capstones, communication, story bank, mocks, student page access, unit progress, concept mastery and assistant chats, with Employment-only, scope and ownership checks.
- [x] Move pathway content and student page access saving to these tables (no prior saved files existed to copy); signed-out requests are refused.
- [ ] Show saved unit progress, mastery and pathway chat history on student screens — no student pathway assistant or scoring exists yet to feed these tables.
- [ ] Save mock interview recordings as single submitted attempts for professor review.
- [ ] Verify signed-in professor save and student read on the new tables — no matching signed-in professor/student session available.

- [x] Mark Employment Target Role & Job Listings and Capstone Project optional through the shared step resolver, preserving publication, existing content, permissions, and student empty states without database changes; 54 focused checks pass and preview build is clean.
- [ ] Verify these optional steps in the live signed-in professor setup — blocked because the requesting admin has no matching app account; no live pathway content or publication settings changed.

- [x] Enforce enrollment-code uniqueness within and across academic courses and learning pathways, ignoring case and surrounding spaces while preserving existing codes.
- [x] Pass seven rollback-only database regression checks and five existing enrollment UI tests; confirm 14 matching reservations, no duplicates, both triggers enabled, and a clean preview build without changing live offerings.

- [x] Add admin Student navigation column for student-facing sections, private JSON persistence, student sidebar/direct-page and content enforcement without database changes. Diagnostic navigation does not revoke existing RPC round permissions.
- [x] Verify 41 passing checks and real signed-in admin read/toggle controls on tablet/mobile with no overflow or runtime errors; four functions deployed, no live settings changed.
- [x] Apply the approved file-text mock correction, isolate backend tests from browser compilation, and rerun storage permission checks; all 41 checks pass and preview build is clean.
- [ ] Verify live student section revocation and admin save/read-back — blocked by read-only live verification; simulated save/reload passes and no live settings were changed.

- [x] Removed (Dec 2026): Employment Pathway Daily DSA step. Was: Add an Employment Pathway Setup Daily DSA step using the academic coding generator, with pathway-scoped private question-bank storage and no schema changes; the step follows existing Lesson Plan permissions.
- [x] Show students the next sequential unsolved published DSA question on the pathway home, with server-side hidden-test grading, per-student solved progress, and streaks stored in private pathway documents rather than academic grading tables.
- [x] Pass 67 focused checks and a clean preview build; verify the deployed signed-in student read and resolved desktop/mobile empty state without changing live pathway content.
- [ ] Verify live professor AI generation/save and a populated student solve — blocked by the available session being a student and no live question bank being created for verification.

- [ ] Add module-first Employment student curriculum and separate Communication & Soft Skills, Capstone Project, and Job Listings sidebar tabs.
- [ ] Add professor module/unit visibility controls in Lesson Plan using existing publication and lock fields; verify student filtering without schema changes.
- [ ] Replace Employment device-only drafts with permission-gated shared pathway documents for communication, capstone, target role, and individual job listings; render the same saved content for students.
- [ ] Run focused tests and signed-in desktop/mobile verification without changing live pathway content.
- [x] Apply the approved target-role test expectation and sidebar type correction; all 38 focused pathway tests pass and the preview build is clean.

- [x] Add grouped student academic/pathway switching and preserve pathway selection through dashboard navigation without database changes; deployed a read-only, authenticated enrolled-pathway catalog function because direct student roster/curriculum reads are not granted.
- [x] Show pathway-scoped dashboard and published modules/units with honest progress states; 23 focused tests passed and real signed-in diagnostic → dashboard, grouped menu, reload, mobile layout, unchanged academic selection and zero profile updates verified. Populated curriculum and review holds verified with preview-only examples; live pathway has no published modules.
- [x] Correct the approved switcher test sign-in mock; stable user identity resolves the update loop without production changes.
- [x] Add approved test-browser scrolling support and rerun the switcher and related student pathway checks; all 26 checks passed, with no production changes. Curriculum approval still requires a persisted permission and remains unavailable without database changes.

- [x] Repair the student diagnostic listing and add a no-diagnostics card with dashboard navigation; preserve admin round gating and distinguish load failures from empty results. Five tests passed; signed-in listing returned 200 and desktop/mobile dashboard navigation verified without changing live access. Main pathway curriculum approval remains blocked by the missing persisted permission.

- [x] Centralize diagnostic round approval controls in Admin Diagnostics; professor review remains read-only.
- [ ] Enable curriculum approval and student curriculum gating — blocked by missing persisted curriculum-access permission; database changes prohibited for this request.
- [x] Pass 33 focused tests and confirm the signed-in student is redirected away from admin approvals; live admin approval flow unverified because the available session is a student. No live access or database changes made.

- [x] Add publication control to Pathway Enrollment and save status atomically with enrollment settings through a permission-gated RPC overload; existing callers remain compatible.
- [x] Pass 18 enrollment/publication tests and verify signed-in desktop/mobile controls and unsaved-state reload; live publication save intentionally unverified to avoid changing the user's pathway status.

- [x] Detect academic/pathway enrollment codes, dynamically label the student dialog, and open pathway diagnostics without schema changes.
- [x] Enforce pathway publication/schedule and optional roster restriction; 13 tests passed and live test-student detection, open enrollment, restricted rejection and repeat enrollment verified. Populated diagnostics unverified: existing diagnostic guard rejects saving rounds; no schema changes made.

- [x] Cap Python notebook cell growth at 25 lines before scrolling for both code and text cells

- [x] Connect pathway Assistant, Content Library and Support within the teacher sidebar, preserving path scope and existing permissions without schema changes
- [x] Verify focused tests and signed-in sidebar navigation, real assistant replies and device history; verify content actions with preview-only fixtures without changing live curriculum (live uploads unverified; new files remain unindexed)

- [x] Build Employment pathway setup pages and add Diagnostic as Step 3 without database changes
- [x] Enable saved module/unit JSON concept editing and lesson outlines with existing pathway permissions; relational concept grading/generation remains unconnected
- [x] Provide device-local, exportable drafts for diagnostic, target roles, projects and communication where shared storage is unavailable
- [x] Pass 60 focused tests; verify real signed-in empty pages, seven-step navigation, preview-intercepted module/unit/concept and outline saves, local draft reload/export and desktop/mobile layouts without live pathway writes

- [x] Match Employment Pathway dashboard to the academic dashboard shell, tabs, metric cards and collapsible mastery/performance sections; retain existing data boundaries and no database changes
- [x] Pass 27 pathway checks; verify signed-in desktop/mobile tabs, sidebar, collapse and reload, plus unit/student drawers and roster search using temporary preview-only examples

- [x] Add Employment Pathway dashboard tabs for Course Content and Interview Prep using existing path-scoped data only; interview results remain unavailable because provider logs store admin-only connection checks
- [x] Pass 32 focused tests; verify real signed-in pathway empty states, tab switching and collapse on desktop/mobile, plus populated module/concept expansion and roster search with preview-only fixtures; no database changes

- [x] Align academic Theory/Coding mastery layouts, collapsible sections and compact tiles; add four-tier coding problem/unit drawers without database changes
- [x] Pass 16 dashboard tests; verify real signed-in theory drilldowns and coding empty state, plus populated coding groups/search/detail links and desktop/mobile collapse with preview-only fixtures (coding-enabled live courses have no published problems)

- [x] Add academic unit/concept heatmap and side drawer with student mastery groups; make both student performance tables collapsible
- [x] Pass 14 mastery tests; verify real student concept/unit drilldowns, student detail links and mobile layout, and both theory/coding collapse controls using read-only signed-in academic courses

- [x] Rebuild the academic Course Dashboard with conditional Theory/Coding tabs, section-filtered existing-data metrics, real student names, searchable tables and detail panels; no database changes
- [x] Pass nine focused metric tests and verify signed-in academic desktop/mobile views, tab switching, search, unit expansion and student details without modifying live course data

- [x] Add disposable Markdown text cells with Edit/Preview alongside Python cells; preserve reorder and restart, and exclude text from execution
- [x] Pass 13 focused tests and verify signed-in Markdown edit/preview, tables, safe HTML handling, reorder, real mixed Run all and restart across tablet/mobile/desktop

- [x] Add automatic supported-package import loading and syntax-colored Python notebook cells
- [x] Correct approved test setup and pass 12 focused tests; verify real browser NumPy automatic download and execution
- [x] Signed-in notebook desktop/mobile editor verification — admin session available; syntax-colored code and mixed Markdown notebook verified

- [x] Build Python Notebook template preview with multi-cell browser execution and sample demo cells
- [x] Pass 11 focused tests; verify real Python, shared variables, errors, cell controls, restart/stop, reopen and signed-in desktop/tablet/mobile layouts without changing saved environments

- [x] Add Judge0 to Provider Connections with an admin-only handshake using existing credentials
- [x] Apply approved test-browser timeout support; all 17 focused tests passed
- [x] Verify signed-in Judge0 connection test and saved status on reload, tablet/mobile layout, and signed-out rejection without submitting code

- [x] Add local-only global template preview modal, simulated controls and template configuration tabs
- [x] Pass 14 focused tests and signed-in preview checks for all six templates at desktop, tablet and mobile sizes without changing saved environments

- [x] RunPod connection: secure key, admin Test connection card, status record
- [x] RunPod settings on external environments (hardware, image/startup, storage/idle pause, Git repo) with browser + database validation
- [x] Move provider connections into a third Project Environments tab
- [ ] Later: launching, pausing and deleting RunPod machines (not in this plan)

- [x] Move company interview notes into Student Home target-role examples

- [x] Replace every permitted learning-path setup step with a blank page, return link and ordered Next/Finish navigation
- [x] Pass 23 focused tests and verify all six configured steps, Finish and mobile return navigation in the signed-in professor view without changing curriculum

- [x] Remove professor setup course/path tabs and duplicate path dropdown; use only the sidebar-selected entity
- [x] Pass 16 focused tests and verify signed-in course/path switching, reload and mobile setup without changing curriculum

- [x] Add one professor dropdown for assigned courses and standalone learning paths, preserving separate context and permissions
- [x] Pass 29 focused tests; verify signed-in path selection, reload, module navigation, course return and mobile layout without changing live curriculum

- [x] Match professor Learning Paths setup to the course step-card format with the confirmed top dropdown
- [x] Pass 17 focused tests and verify the signed-in teacher dropdown, module editor and mobile layout without changing live curriculum

- [x] Show pending learning path requests above the Learning Paths list; open Configure for review before approval
- [x] Test request filtering and review-only behavior; verify the admin screen without changing live paths

- [x] Add learning-path types, type-specific ordered setup steps, and nullable catalog type link without changing existing course workflows
- [x] Validate seeded profiles, relationships, constraints and admin-only configuration access; regenerate types

- [x] Add standalone learning-path catalog, ordered modules, and module-scoped setup tracking
- [x] Extend shared curriculum and RAG schema with consistent path/module relationships; preserve course settings and data
- [x] Correct the approved rollback-only validation fixture and retry the schema migration
- [x] Validate schema constraints, access rules, and migration outcome without changing the UI
- [x] Add approved composite index for module setup tracking and verify it in the database

- [x] Rework the student coding terminal with an editor-first resizable desktop layout, shared Run/Submit output, drawers, and stacked mobile sections
- [x] Polish Prepare text and Common prompts colors
- [x] Make Practice accessible without a STAR story lock
- [x] Add focused tests and verify desktop/mobile behavior
- [x] Add tailored ready screens for System Design, ML Depth, Behavioral, and Agent Design mocks
- [x] Compensation matrix: retired with Resources in migration 0022; no longer in project scope
- [x] Companies: 16 featured companies, brand-aligned aesthetic, consistent About format, per-company interview detail (DSA matrix + round breakdown + what they look for + pro tip)
- [x] Companies: remove careers page links (unreliable destinations) — button removed from detail view, saved URLs cleared
- [x] Refine Resources comparison UI: distinct category/tier colors, multi-open compensation details, unique company marks, lighter interview-round progression
- [x] Restore Skill Training Test course (6 units, republished) after accidental syllabus cascade reset
- [x] Guard destructive syllabus resets: typed course-code confirmation, student-impact warning, admin approval gate, admin approvals list
- [x] What's new: fix 401 auth failure in course-news (service-role token verification)
- [x] What's new guardrails: role/topic-anchored searches with lesson-plan fallback, ~2:1 India/global mix, keyword pre-filter, job-board and social host blocklist, India badge on cards

- [x] Coding lab weeks: 3-attempt Submit cap with best-of-3 scoring (80% accuracy + 20% pace), server-enforced, student-facing badges on terminal + Learning Path (2026-09-27)
- [x] Create shared project environments with three allowed types, nullable configuration without defaults, multiple named entries per course/module, and admin-only management
- [x] Revoke inherited anonymous privileges and validate environment schema and role access with rollback-only regression fixtures
- [x] Create single-row internal coding environment settings for academic and employment courses, with admin-managed Judge0/Serverless GPU multi-select and nullable configuration
- [x] Validate internal environment constraints and role access using rollback-only fixtures; verify schema and existing tests
- [x] Course requests: professors submit course details + type, admin approves/rejects on /admin/courses, setup locked until approved
- [x] Teacher-level creation permissions (courses, learning paths) on /admin/teachers
- [x] Admin Coding Environment tab in Course Profile dialog (internal Judge0/GPU multi-select, external environments per entry)
- [x] Adopt internal/external coding environment names across admin UI and active database access while preserving deprecated compatibility copies
- [ ] Learning-path external environment configuration — outside this type-configuration request; module environment controls remain unimplemented

- [x] Add optional employment capstone setup, course-scoped projects and approved environment bindings
- [x] Validate capstone schema constraints in rollback-only fixtures and pass eight capstone rule tests
- [ ] Fix and rerun three capstone screen tests — awaiting approval to correct loading waits and missing test-browser support
- [ ] Verify a live professor capstone save — current available session belongs to a student

- [x] Add Admin Courses → Learning Paths tab, creation/assignment and type-step preview
- [x] Gate standalone professor path setup until admin type assignment; preserve course workflows
- [x] Run focused automated tests and signed-in verification

- [x] Allow admin type changes with an explicit warning; preserve existing content

- [x] Add two-level academic-course / standalone learning-path creation with requested track
- [x] Show requested track in admin review and require admin type confirmation before path setup
- [x] Test request separation, permissions and admin confirmation; verify signed-in screens

- [x] Move academic navigation to course-level owner/collaborator controls and retire teacher navigation controls
- [x] Pass 17 focused permission/save tests and signed-in desktop/mobile admin checks; no live course settings changed
- [ ] Live professor navigation verification — needs a professor session; role resolution and course switching covered by automated tests

- [x] Add separate pathway navigation rules and collaborator membership with server-enforced setup permissions
- [x] Add Configure dialog tabs and professor pathway navigation/collaborator controls without opening course editors
- [x] Test owner/collaborator access, denial, persistence and mobile layout — 30 tests and temporary-account browser checks passed; test data removed
- [x] Correct approved rollback-only permission fixture and rerun pathway schema migration

# Project Environment Integration
- [x] Add global templates and unified template-derived environments, with scoped access and external uniqueness.
- [x] Add admin catalog and course/module configuration; update course dialog and capstone bindings.
- [x] Verify rules and signed-in admin workflows, then commit.
- [x] Update approved screen-test mocks and ResizeObserver setup, then rerun affected tests.

- [x] Update Employment diagnostic drafts with four-format 10% controls, adjustable Standard/adaptive pools, tier filtering and compatible uploads; no database changes
- [x] Pass 14 diagnostic tests and verify signed-in teacher draft editing, save/reload, tier filters and desktop/mobile layouts; AI generation and student delivery remain unconnected

- [x] Phase 1: Employment-only six-section professor communication setup and matching student views, private shared content/documents and own story bank, browser voice plus Bolna configuration; no database changes.
- [x] Verify Phase 1: 78 focused checks pass, preview build clean, live authenticated content read returns 200; preview-only professor publish/reload, student story save/reload and microphone playback verified on desktop/mobile with no overflow or runtime errors. Diagnostic holds preserved and no live content/settings changed.
- [x] Apply the approved communication test question ID correction and rerun all focused checks.
- [ ] Phase 1 live professor/student save and document upload read-back — blocked by available session being an admin and read-only live verification; preview-only workflows pass.
- [ ] Live Bolna interview orchestration and persisted mock response/evaluation data — deferred to Phase 2 approval; Phase 1 stores Agent IDs only and captures downloadable audio in-session.

- [x] Screening forward-only navigation: server-kept question place, no going back or viewing earlier questions, confirm before skipping a blank — 64 tests, live temporary-fixture server check and simulated candidate check passed; needs publishing
- [x] Screening offline test-taking: whole written test preloaded, on-device step queue with in-order replay on reconnect, offline banner/hold screen, sample runs disabled offline — unit tests, live temporary-fixture replay and a real offline browser run passed; needs publishing
- [x] Screening desktop-only: phones and tablets blocked before sign-in and on the server, window resizing counted as a strike, invitation email note — unit tests, live server check and a browser run on a temporary test passed; needs publishing
- [x] Screening exam hall code: admin-set code per test asked after email and access code, enforced at sign-in on the server, changeable after publishing — unit tests, live server check and candidate/admin browser runs on a temporary test passed; needs publishing
- [x] Single 200-candidate burst (run burst-20261215-0001): checkpoint grouping fix, 134 checks pass; live candidate side 3,200 requests with 0 failures, 200 submitted, 1,000 answers saved
- [x] Burst grading resumed after one Judge0 HTTP 500 via the new grading reconcile step: 1,000 evaluations complete, 200 ranked, scores verified (601 runs requested, 600 saved); temporary test removed and absence verified
- [x] Screening interview recordings in FLAC are saved and reviewed for Delivery — sample FLAC reviewed by the audio model, 6 tests pass, grading function deployed; no database changes, no re-grading. Open: FLAC recordings over 20 MB (about 9 minutes) are not saved, so a full 12-minute interview keeps transcript-based Delivery until the storage limit is raised (owner decision).
