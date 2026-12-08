# Diagnostic Question Sets (Employment pathways, database only)

## Goal
Each Employment pathway diagnostic can hold several question sets. When a student starts, they get one set at random, so batches taking the test at different times don't all see the same questions. No screen changes in this step.

## Decisions
- Professor sets how many sets a diagnostic has.
- Random set per student, picked when they start. The pick is saved, so resuming or retaking keeps the same set.
- Both technical and behavioral voice questions belong to a set.
- All sets in a diagnostic share the same timer, question count, format mix and voice length; only the questions differ, so scores stay comparable.
- Questions already saved become Set 1. Nothing is deleted.

## What changes
1. Each diagnostic gets a "number of sets" value (default 1).
2. A new list of sets per diagnostic (Set 1, Set 2, ...).
3. Every technical and voice question is tagged with its set.
4. Every attempt records which set the student got.
5. Starting a diagnostic picks a random set that has questions, saves it on the attempt, and only shows that set's questions.
6. Saving diagnostics accepts questions per set; old-style saves (no set given) go to Set 1, so the current setup screen keeps working.
7. Scoring and admin review read the attempt's set, unchanged otherwise.

## Risks
- A set with fewer questions per difficulty than "questions shown" would give a short test: start skips sets that can't fill the count, falling back to any complete set.
- Students in progress keep Set 1 (backfilled), so nothing breaks mid-attempt.
- The current setup screen can't yet add Set 2+; sets beyond 1 can only be filled once the screen is updated later.

## Technical details
- New table `learning_path_diagnostic_sets` (id, diagnostic_id FK cascade, learning_path_id, set_number, label, unique(diagnostic_id, set_number)); grants to authenticated/service_role; RLS mirroring `learning_path_diagnostic_questions` (admin or `can_edit_learning_path_step(path,'diagnostic')` edit; students get no direct read, only via RPC).
- `learning_path_diagnostics.set_count int not null default 1` with trigger validation 1–20.
- Nullable `set_id` FK on `learning_path_diagnostic_questions`, `learning_path_diagnostic_voice_questions`, `learning_path_diagnostic_attempts`; backfill Set 1 for every existing diagnostic and point all rows at it; indexes on (diagnostic_id, set_id).
- Trigger: a question's/attempt's set must belong to the same diagnostic; Employment-only via existing `is_employment_learning_path`.
- `start_path_diagnostic`: on new attempt choose `ORDER BY random()` among sets that meet the count; reuse saved `set_id` on resume. `lpd_question_json` and voice fetch filter by set.
- `save_employment_diagnostics`: read optional `sets[]` per round with questions/voiceQuestions; else treat round questions as Set 1; sync `set_count`.
- `score-pathway-diagnostic` and admin detail queries already go through attempt responses; add set number to the breakdown only.
- Rollback-only regression checks in `db/tests/` for random pick, resume stability, cross-diagnostic set rejection and Set 1 backfill.
- No application screen changes; regenerate types.
