# Learning Path Database Setup

## Goal
Give learning paths their own proper storage for job listings, capstones, communication and soft skills, student page access, and student progress, mastery and assistant chats. Everything stays separate from academic courses. The curriculum tables that are shared today stay shared.

## What stays shared (no change)
- Curriculum: concepts, lesson plan weeks, uploaded materials and search indexing of those materials. Each row belongs to either a course or a pathway module, never both.
- Platform: admin environment templates, configured environments, provider connections (RunPod, Bolna, Judge0), the enrollment code registry and the AI usage log.
- People: profiles and roles.

## What stays pathway-only (already built)
Pathway details and types, modules, team members, navigation rules, roster, diagnostics (setup, attempts, answers, round access) and academic profile.

## New pathway-only tables
1. Jobs: `learning_path_target_roles` (one per path) and `learning_path_job_listings` (ordered, with a published flag).
2. Capstones: `learning_path_capstone_projects` (title, brief, requirements, due info, published flag).
3. Communication and soft skills:
   - `learning_path_communication_settings` (per-path section text and published state)
   - `learning_path_communication_documents` (file details only; files stay in private storage under the pathway's folder)
   - `learning_path_story_questions` and `learning_path_story_responses` (the five story fields, one row per student per question)
   - `learning_path_mock_questions` (behavioral or technical, per-question timer 15–900s, optional Bolna agent ID)
   - `learning_path_mock_attempts` (one take per question, link to the recording, status, a review field for later)
4. Student page access: `learning_path_student_navigation_rules` (one row per path and section, enabled or disabled).
5. Progress:
   - `learning_path_student_progress` (per student and unit: status, started and completed dates)
   - `learning_path_concept_mastery` (per student and concept: score, tier, last assessed)
   - `learning_path_chat_sessions` and `learning_path_chat_messages` (the pathway assistant, kept apart from academic chats)

## Access rules
- Every new table is limited to Employment pathways. A database check rejects rows for other pathway types.
- Professors and team members with the matching setup step permission can edit content. Admins can do everything.
- Students on the roster can read published content only when the admin's student page access allows that section, and curriculum only after release.
- Students can read and write only their own story bank answers, mock attempts, progress and chats.
- Professors can read their students' story bank answers and mock attempts. Private chat content stays hidden from professors, as with academic courses.
- Saves go through secure functions that check permission on the server, so the browser can't skip a rule.

## Build order
1. Migration: tables, grants, security rules, Employment-only checks, indexes and secure save functions, with rollback-only regression checks.
2. One-time copy: move the existing private-file content (jobs, capstones, communication, story banks, student page access) into the tables. Keep the files as a backup.
3. Switch the backend functions to read and write the tables instead of files, without changing what screens show.
4. Switch the professor setup screens and student screens to the new data sources.
5. Add progress, mastery and chat saving to the student pathway view and the pathway assistant.
6. Verify: automated checks, read-only checks on live data and a signed-in walkthrough.

## Risks and mitigations
- Data loss during the copy: copy first, compare counts, keep the files and switch reads only after the counts match.
- Two copies drifting apart during the switch: switch each feature's reads and writes together, and stop writing files once it moves.
- Access gaps: matrix-style tests for admin, owner, collaborator, roster student and outsider.
- Wrong pathway type: the database check blocks non-Employment pathways, and type changes keep existing rows.
- Mixing with academic data: no new table references courses, and academic tables are untouched.
- Missing navigation rows: a missing row falls back to the current defaults (show the section) and a failed lookup hides it, as today.

## Technical details
- Everything references `learning_paths(id) ON DELETE CASCADE`, with user IDs as plain UUIDs. Validation uses triggers rather than CHECK constraints for anything that depends on the pathway type.
- Policies use `(select auth.uid())`, existing helpers (`is_learning_path_owner`, `can_edit_learning_path_step`, `is_path_roster_student`, `is_admin`) and one permissive policy per command.
- Indexes on `(learning_path_id)`, `(learning_path_id, user_id)` and `(user_id, created_at desc)` where lists are sorted.
- Edge functions affected: `pathway-content`, `pathway-student-navigation` and `student-pathway-catalog`. Shared zod schemas in `_shared/path-communication.ts` stay as the validation source.

## Optional ideas
- Instructor scoring for mock attempts.
- Live Bolna call records.
