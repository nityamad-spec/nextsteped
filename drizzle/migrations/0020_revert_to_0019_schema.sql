DROP FUNCTION IF EXISTS public._student_team_guard(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.admin_gpu_report(date,date,uuid,uuid,uuid) CASCADE;
DROP FUNCTION IF EXISTS public.admin_privacy_consents() CASCADE;
DROP FUNCTION IF EXISTS public.admin_set_gpu_demo(boolean) CASCADE;
DROP FUNCTION IF EXISTS public.course_labs_completion(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.course_labs_dashboard_tiles(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.course_labs_top_errors(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.create_project_team(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.join_project_team(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.lab_launch_status(uuid,uuid) CASCADE;
DROP FUNCTION IF EXISTS public.leave_project_team(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.list_open_project_teams(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.my_project_team(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.project_lab_dashboard(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.project_lab_roster(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.record_privacy_consent(text,text,date,boolean,boolean,boolean,boolean,boolean,text) CASCADE;
DROP FUNCTION IF EXISTS public.reset_interview_approval() CASCADE;
DROP FUNCTION IF EXISTS public.set_my_target_role(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.team_course(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.validate_project_rubric() CASCADE;
DROP FUNCTION IF EXISTS public.withdraw_privacy_consent(uuid,text) CASCADE;

DROP TABLE IF EXISTS public.privacy_consents CASCADE;
DROP TABLE IF EXISTS public.diagnostic_interviews CASCADE;
DROP TABLE IF EXISTS public.course_interview_settings CASCADE;
DROP TABLE IF EXISTS public.course_interview_questions CASCADE;
DROP TABLE IF EXISTS public.course_lab_answers CASCADE;
DROP TABLE IF EXISTS public.course_lab_environments CASCADE;
DROP TABLE IF EXISTS public.gpu_allowance_grants CASCADE;
DROP TABLE IF EXISTS public.lab_platform_settings CASCADE;
DROP TABLE IF EXISTS public.project_lab_milestone_status CASCADE;
DROP TABLE IF EXISTS public.course_gpu_costs CASCADE;

DROP POLICY IF EXISTS "Admins read project labs" ON public.course_project_labs;

ALTER TABLE public.lesson_plan_weeks DROP COLUMN IF EXISTS target_roles;
ALTER TABLE public.enrollments DROP COLUMN IF EXISTS target_role;
ALTER TABLE public.courses DROP COLUMN IF EXISTS target_roles;
ALTER TABLE public.course_labs DROP COLUMN IF EXISTS rubric;
ALTER TABLE public.lab_sessions DROP COLUMN IF EXISTS is_demo;
ALTER TABLE public.lab_sessions DROP COLUMN IF EXISTS idle_autostop_minutes;
ALTER TABLE public.course_project_lab DROP COLUMN IF EXISTS title;
ALTER TABLE public.course_project_lab DROP COLUMN IF EXISTS team_formation;
ALTER TABLE public.course_project_lab DROP COLUMN IF EXISTS published;

UPDATE public.courses SET sandbox_type = NULL WHERE sandbox_type NOT IN ('none','cpu_fullstack','gpu_ml','fullstack_ml');
ALTER TABLE public.courses DROP CONSTRAINT IF EXISTS courses_sandbox_type_check;
ALTER TABLE public.courses ADD CONSTRAINT courses_sandbox_type_check CHECK (sandbox_type IS NULL OR sandbox_type IN ('none','cpu_fullstack','gpu_ml','fullstack_ml'));
DELETE FROM public.gpu_cost_settings WHERE sandbox_type NOT IN ('cpu_fullstack','gpu_ml','fullstack_ml');
ALTER TABLE public.gpu_cost_settings DROP CONSTRAINT IF EXISTS gpu_cost_settings_sandbox_type_check;
ALTER TABLE public.gpu_cost_settings ADD CONSTRAINT gpu_cost_settings_sandbox_type_check CHECK (sandbox_type IN ('cpu_fullstack','gpu_ml','fullstack_ml'));
UPDATE public.course_labs SET environment = 'gpu' WHERE environment NOT IN ('cpu','gpu');
ALTER TABLE public.course_labs DROP CONSTRAINT IF EXISTS course_labs_environment_check;
ALTER TABLE public.course_labs ADD CONSTRAINT course_labs_environment_check CHECK (environment IN ('cpu','gpu'));

CREATE OR REPLACE FUNCTION public.can_launch_lab(_course_id uuid, _student_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE cap numeric; budget numeric; used_student bigint; used_course bigint;
BEGIN
  SELECT per_student_hours_cap, course_budget_hours INTO cap, budget FROM course_gpu_limits WHERE course_id=_course_id;
  IF cap IS NOT NULL THEN
    SELECT COALESCE(sum(gpu_seconds),0) INTO used_student FROM lab_sessions WHERE course_id=_course_id AND student_id=_student_id;
    IF used_student >= cap*3600 THEN RETURN false; END IF;
  END IF;
  IF budget IS NOT NULL THEN
    SELECT COALESCE(sum(gpu_seconds),0) INTO used_course FROM lab_sessions WHERE course_id=_course_id;
    IF used_course >= budget*3600 THEN RETURN false; END IF;
  END IF;
  RETURN true;
END $$;

CREATE OR REPLACE FUNCTION public.lab_session_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF (NEW.course_lab_id IS NULL) = (NEW.project_lab_id IS NULL) THEN
    RAISE EXCEPTION 'A session needs exactly one lab';
  END IF;
  IF NOT can_launch_lab(NEW.course_id, NEW.student_id) THEN
    RAISE EXCEPTION 'GPU hour limit reached for this course';
  END IF;
  IF NEW.course_lab_id IS NOT NULL AND (SELECT course_id FROM course_labs WHERE id=NEW.course_lab_id) <> NEW.course_id THEN
    RAISE EXCEPTION 'Lab does not belong to this course';
  END IF;
  IF NEW.project_lab_id IS NOT NULL AND project_lab_course(NEW.project_lab_id) <> NEW.course_id THEN
    RAISE EXCEPTION 'Project lab does not belong to this course';
  END IF;
  RETURN NEW;
END $$;