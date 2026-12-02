DROP TRIGGER IF EXISTS trg_courses_seed_job_source ON public.courses;
DROP TRIGGER IF EXISTS courses_sandbox_academic ON public.courses;
DROP TRIGGER IF EXISTS courses_sandbox_admin ON public.courses;

DROP TABLE IF EXISTS public.lab_session_events CASCADE;
DROP TABLE IF EXISTS public.lab_sessions CASCADE;
DROP TABLE IF EXISTS public.project_lab_team_members CASCADE;
DROP TABLE IF EXISTS public.project_lab_teams CASCADE;
DROP TABLE IF EXISTS public.project_lab_milestones CASCADE;
DROP TABLE IF EXISTS public.course_project_lab CASCADE;
DROP TABLE IF EXISTS public.course_labs CASCADE;
DROP TABLE IF EXISTS public.course_gpu_limits CASCADE;
DROP TABLE IF EXISTS public.gpu_cost_settings CASCADE;
DROP TABLE IF EXISTS public.setup_step_overrides CASCADE;
DROP TABLE IF EXISTS public.setup_step_defaults CASCADE;

DROP TABLE IF EXISTS public.course_job_source_secrets CASCADE;
DROP TABLE IF EXISTS public.course_jobs CASCADE;
DROP TABLE IF EXISTS public.course_job_refreshes CASCADE;
DROP TABLE IF EXISTS public.course_job_rejections CASCADE;
DROP TABLE IF EXISTS public.course_job_sources CASCADE;

DROP TABLE IF EXISTS public.star_stories CASCADE;
DROP TABLE IF EXISTS public.course_career_readiness CASCADE;
DROP TABLE IF EXISTS public.course_soft_skills CASCADE;

DROP TABLE IF EXISTS public.daily_dsa_attempts CASCADE;
DROP TABLE IF EXISTS public.daily_dsa_question_private CASCADE;
DROP TABLE IF EXISTS public.daily_dsa_questions CASCADE;

DROP TABLE IF EXISTS public.practice_pool_seen CASCADE;
DROP TABLE IF EXISTS public.practice_pool_topups CASCADE;
DROP TABLE IF EXISTS public.practice_pool_private CASCADE;
DROP TABLE IF EXISTS public.practice_pool_questions CASCADE;

DROP FUNCTION IF EXISTS public.lab_session_guard() CASCADE;
DROP FUNCTION IF EXISTS public.can_launch_lab(uuid, uuid);
DROP FUNCTION IF EXISTS public.owns_session(uuid, uuid);
DROP FUNCTION IF EXISTS public.course_lab_usage_summary(uuid);
DROP FUNCTION IF EXISTS public.seed_default_job_source() CASCADE;
DROP FUNCTION IF EXISTS public.enforce_sandbox_academic() CASCADE;
DROP FUNCTION IF EXISTS public.guard_sandbox_admin() CASCADE;
DROP FUNCTION IF EXISTS public.resolve_setup_steps(uuid);
DROP FUNCTION IF EXISTS public.project_lab_course(uuid);
DROP FUNCTION IF EXISTS public.is_team_member(uuid, uuid);
DROP FUNCTION IF EXISTS public.enforce_team_size() CASCADE;
DROP FUNCTION IF EXISTS public.ensure_solo_team(uuid, uuid);

ALTER TABLE public.courses DROP COLUMN IF EXISTS sandbox_type;