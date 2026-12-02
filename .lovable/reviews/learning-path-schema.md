# Learning-path schema implementation

Applied `0023_standalone_learning_path_schema` to the project's database.

## New entities

- `learning_paths`: standalone academic catalogs with a creator, name, description, and draft/published/archived lifecycle. Module/unit totals are derived rather than stored as redundant counters.
- `learning_path_modules`: ordered modules with their own syllabus review artifact, lesson-plan draft/published artifact paths, outcomes, setup flags, and estimated hours.
- `learning_path_setup_progress`: per-teacher path-level metadata/module-structure/publish steps and module-level syllabus-upload/concept-review/lesson-plan-generation steps. Partial unique indexes prevent duplicate progress records even when `module_id` is null.

## Shared content

Materials, concepts, lesson-plan units, and RAG chunks now support exactly one parent scope: an existing course **or** a standalone path/module. Composite foreign keys prevent assigning a module from another path. Units have a positive module-local `unit_number`; the existing `week_number` remains the release-week field. Existing course rows retain their original fields and relationships.

Courses have an optional `learning_path_id` link. Linking does not clone content or change any current UI, generation function, retrieval RPC, grading, or student-progress query. Diagnostics, exams, enrollment, and roster settings remain course-scoped.

RAG chunks must match their source file's scope. A source file cannot be moved between scopes by updating its parent fields. Path/module deletion is restricted while curriculum content still references it.

## Access

- Creators and admins manage catalogs, modules, and curriculum content.
- Other professors can read published catalogs and linked curricula; they cannot edit another creator's template.
- Students can read published path/module concepts and unlocked/date-visible units through an active enrollment in a published linked course.
- Source-file and RAG-chunk reads remain professor/admin-only; RAG writes remain service-only.
- Setup tracking is creator-scoped, with admin oversight.
- Existing course-policy permissions were preserved command-by-command and constrained to course rows; legacy file `teacher_id` permissions cannot grant writes into someone else's module.

## Verification

- Five rollback-only database tests passed: mismatched module/path rejected, duplicate module unit rejected, parentless concept rejected, duplicate path setup step rejected, and path-only setup step rejected for a module.
- Eight existing coding-exercise regression tests passed.
- Confirmed all three new tables exist, have RLS enabled, and have authenticated/service grants.
- Confirmed nullable shared scope columns and composite/check constraints are present in the database.
- Confirmed no path/module/setup fixtures remained and no existing courses were linked.
- Preview build reported success. No UI or live-account workflow was changed or tested.

## Review findings and next-phase boundaries

- The database advisor recommends a composite `(learning_path_id, module_id)` index on setup tracking. Adding it is pending the user's approval; existing individual indexes are already present.
- The authenticated-only ownership helper is intentionally security-definer to avoid recursive policy evaluation. It only returns whether the current user owns a path, has a fixed search path, and is not executable anonymously.
- Existing unrelated advisor warnings were left unchanged, including legacy callable functions, mutable email-function search paths, policy performance warnings, and duplicate indexes.
- The inherited global unique constraint on `concept_code` remains unchanged: path/module concepts still need globally unique codes.
- UI, storage-upload authorization for standalone modules, parser/generation/retrieval support for module-scoped requests, catalog versioning, and student consumers are not implemented in this database-only step.