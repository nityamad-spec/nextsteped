## Technical details

The whole change goes into one additive migration (0019) with GRANTs and RLS. Nothing is dropped or renamed. Only this draft's database changes now; the migration reaches the app only if you accept the draft.

**New columns and tables**
- `courses.sandbox_type` is nullable text with a check constraint (`none`, `cpu_fullstack`, `gpu_ml`, `fullstack_ml`), enforced as academic-only by a trigger.
- `setup_step_overrides`: `scope` (`course` or `teacher`), `course_id` or `teacher_id`, `step_id`, `visible`, with one row per scope and step.
- `public.resolve_setup_steps(course_id)`: a security-definer function that returns the step list after applying course, then professor, then the type default. The defaults live in a `setup_step_defaults(course_type, step_id, position)` table. The employment-pathway default contains `capstone`, which the UI maps to the existing `project-lab` route. Existing `course_project_labs` data stays where it is.
- `course_labs`: `course_id`, `position`, `title`, `description`, `environment` (`cpu` or `gpu`), `est_gpu_hours`, `dataset_notes`, `status` (`draft` or `approved`), `approved_by`, `approved_at`.
- `course_project_lab`: one row per course (unique), holding `brief`, `mode` (`individual` or `team`), `max_team_size`, `deadline`, `gpu_budget_hours_per_team`, and `rubric` (jsonb).
  - `project_lab_milestones` stores each milestone with a title and due date.
  - `project_lab_teams` and `project_lab_team_members` hold the teams. A student can belong to only one team per course. In individual mode, the system creates a solo team automatically.
- `lab_sessions`: `student_id`, `course_id`, `lab_id` (a course lab or the project lab), `started_at`, `ended_at`, `gpu_seconds`, `idle_seconds`.
- `lab_session_events`: `session_id`, `kind` (`snapshot`, `run`, `error`, or `submission`), `payload` (jsonb), `created_at`.
- `gpu_cost_settings` (per sandbox type: `cost_per_gpu_hour`), plus `course_gpu_limits` (`per_student_hours_cap`, `course_budget_hours`).
- `public.can_launch_lab(course_id)` checks the student's used GPU hours against their cap and the course budget. A BEFORE INSERT trigger on `lab_sessions` rejects the launch when the limit is exceeded.

**Access (RLS)**
- Admins have full access through `has_role(auth.uid(),'admin')`. Only admins can write overrides and cost or cap settings.
- Course teachers (via `course_teachers`) can read and write labs, the project lab, milestones and teams for their own courses. They have no direct SELECT on `lab_sessions` or events. Instead, `course_lab_usage_summary(course_id)`, a security-definer function, returns class-level totals.
- Students can read approved labs and the project lab for their enrolled courses. They can read and insert only their own sessions and events, and can read their own team.

**Unchanged**
- The current Setup page, the Project Lab tab and all existing data stay as they are. Wiring the UI to `resolve_setup_steps` comes in the later screens round.
- I'll add tests for step precedence, the cap block and access isolation.
