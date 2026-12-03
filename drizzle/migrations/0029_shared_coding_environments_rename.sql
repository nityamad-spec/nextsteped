-- Add the new internal coding-environment store without interrupting clients still using the old table.
CREATE TABLE public.internal_coding_environments (
 course_id uuid PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
 environments text[] NOT NULL DEFAULT '{}'::text[],
 config jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 internal_coding_environments_enabled boolean NOT NULL DEFAULT false,
 CONSTRAINT internal_coding_environments_environments_check CHECK (environments IN (
  '{}'::text[], ARRAY['judge0'], ARRAY['serverless_gpu'],
  ARRAY['judge0','serverless_gpu'], ARRAY['serverless_gpu','judge0']
 ))
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.internal_coding_environments TO authenticated;
GRANT ALL ON public.internal_coding_environments TO service_role;
REVOKE ALL ON public.internal_coding_environments FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.internal_coding_environments FROM authenticated;
ALTER TABLE public.internal_coding_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_coding_environments_select ON public.internal_coding_environments FOR SELECT TO authenticated USING (
 (select public.is_admin((select auth.uid())))
 OR course_id IN (SELECT c.id FROM public.courses c WHERE public.is_course_member(c.id,(select auth.uid())))
 OR course_id IN (SELECT e.course_id FROM public.enrollments e WHERE e.student_id=(select auth.uid()) AND e.suspended_at IS NULL)
);
CREATE POLICY internal_coding_environments_insert ON public.internal_coding_environments FOR INSERT TO authenticated
 WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY internal_coding_environments_update ON public.internal_coding_environments FOR UPDATE TO authenticated
 USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY internal_coding_environments_delete ON public.internal_coding_environments FOR DELETE TO authenticated
 USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER internal_coding_environments_updated_at BEFORE UPDATE ON public.internal_coding_environments
 FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
INSERT INTO public.internal_coding_environments
 (course_id,environments,config,created_at,updated_at,internal_coding_environments_enabled)
SELECT course_id,environments,config,created_at,updated_at,course_labs_enabled
FROM public.course_lab_settings;

-- Both academic and employment courses may now use internal coding environments.
DROP TRIGGER IF EXISTS course_lab_settings_academic ON public.course_lab_settings;
DROP TRIGGER IF EXISTS courses_course_lab_academic_type ON public.courses;
DROP FUNCTION IF EXISTS public.guard_course_lab_academic_type();
DROP FUNCTION IF EXISTS public.enforce_academic_course();

-- Add the new external coding-environment store and course-level master switch.
CREATE TABLE public.external_coding_environments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,
 learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 module_id uuid,
 title text NOT NULL,
 description text,
 position integer NOT NULL DEFAULT 1,
 environment_type text NOT NULL,
 config jsonb,
 is_enabled boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT external_coding_environments_environment_type_check
  CHECK (environment_type IN ('full_stack_cpu','ml_gpu','full_stack_ml_cpu_gpu')),
 CONSTRAINT external_coding_environments_scope_check CHECK (
  (course_id IS NOT NULL AND learning_path_id IS NULL AND module_id IS NULL)
  OR (course_id IS NULL AND learning_path_id IS NOT NULL AND module_id IS NOT NULL)
 ),
 CONSTRAINT external_coding_environments_module_path_fkey FOREIGN KEY (learning_path_id,module_id)
  REFERENCES public.learning_path_modules(learning_path_id,id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.external_coding_environments TO authenticated;
GRANT ALL ON public.external_coding_environments TO service_role;
REVOKE ALL ON public.external_coding_environments FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.external_coding_environments FROM authenticated;
ALTER TABLE public.external_coding_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY external_coding_environments_select ON public.external_coding_environments FOR SELECT TO authenticated USING (
 (select public.is_admin((select auth.uid())))
 OR (course_id IS NOT NULL AND public.is_course_member(course_id,(select auth.uid())))
 OR (learning_path_id IS NOT NULL AND learning_path_id IN (
  SELECT c.learning_path_id FROM public.courses c WHERE public.is_course_member(c.id,(select auth.uid()))
 ))
 OR (is_enabled AND (
  course_id IN (SELECT c.id FROM public.courses c WHERE c.published AND public.is_active_enrollment(c.id,(select auth.uid())))
  OR learning_path_id IN (SELECT c.learning_path_id FROM public.courses c WHERE c.published AND public.is_active_enrollment(c.id,(select auth.uid())))
 ))
);
CREATE POLICY external_coding_environments_insert ON public.external_coding_environments FOR INSERT TO authenticated
 WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY external_coding_environments_update ON public.external_coding_environments FOR UPDATE TO authenticated
 USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY external_coding_environments_delete ON public.external_coding_environments FOR DELETE TO authenticated
 USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX external_coding_environments_course_position_idx ON public.external_coding_environments(course_id,position);
CREATE INDEX external_coding_environments_path_module_position_idx ON public.external_coding_environments(learning_path_id,module_id,position);
CREATE INDEX external_coding_environments_module_idx ON public.external_coding_environments(module_id);
CREATE INDEX external_coding_environments_creator_idx ON public.external_coding_environments(created_by);
CREATE TRIGGER external_coding_environments_updated_at BEFORE UPDATE ON public.external_coding_environments
 FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
INSERT INTO public.external_coding_environments
 (id,course_id,learning_path_id,module_id,title,description,position,environment_type,config,is_enabled,created_by,created_at,updated_at)
SELECT id,course_id,learning_path_id,module_id,title,description,position,environment_type,config,is_enabled,created_by,created_at,updated_at
FROM public.project_environments;

ALTER TABLE public.courses ADD COLUMN external_coding_environments_enabled boolean NOT NULL DEFAULT false;
UPDATE public.courses SET external_coding_environments_enabled=project_labs_enabled;
CREATE FUNCTION public.courses_external_coding_environments_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF NEW.external_coding_environments_enabled IS DISTINCT FROM OLD.external_coding_environments_enabled
     AND auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
  RAISE EXCEPTION 'Only admins can change external coding environment access' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.courses_external_coding_environments_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.courses_external_coding_environments_guard() TO authenticated, service_role;
CREATE TRIGGER courses_external_coding_environments_guard
 BEFORE UPDATE OF external_coding_environments_enabled ON public.courses
 FOR EACH ROW EXECUTE FUNCTION public.courses_external_coding_environments_guard();

-- sandbox_type and its academic-only trigger were retired in migration 0021; safe for older restored histories.
DROP TRIGGER IF EXISTS courses_sandbox_academic ON public.courses;

COMMENT ON TABLE public.internal_coding_environments IS 'One admin-managed internal coding environment setting per academic or employment course. The master switch and environment selection are independent; choices are retained while off. No path/module scope or compute provisioning.';
COMMENT ON COLUMN public.internal_coding_environments.internal_coding_environments_enabled IS 'Admin master switch for the internal coding environment; selected environments are kept when off.';
COMMENT ON COLUMN public.internal_coding_environments.config IS 'Optional configuration with SQL NULL and no default or preset fields. Do not store secrets: authorized professors and students can read settings.';
COMMENT ON TABLE public.external_coding_environments IS 'Admin-managed external coding environments scoped to one academic or employment course, or one learning-path module; no global templates. No compute provisioning is performed by this table.';
COMMENT ON COLUMN public.external_coding_environments.config IS 'Nullable optional configuration, with no defaults or preset fields. Never store secret values here: environment rows are readable by authorized professors and students.';
COMMENT ON COLUMN public.courses.external_coding_environments_enabled IS 'Admin master switch for all external coding environments on this course; individual environments keep their own is_enabled.';
COMMENT ON TABLE public.course_lab_settings IS 'DEPRECATED: replaced by internal_coding_environments. Retained temporarily for zero-downtime compatibility; the app no longer writes this table.';
COMMENT ON COLUMN public.course_lab_settings.course_labs_enabled IS 'DEPRECATED: replaced by internal_coding_environments.internal_coding_environments_enabled.';
COMMENT ON TABLE public.project_environments IS 'DEPRECATED: replaced by external_coding_environments. Retained temporarily for zero-downtime compatibility; the app no longer writes this table.';
COMMENT ON COLUMN public.courses.project_labs_enabled IS 'DEPRECATED: replaced by external_coding_environments_enabled.';

-- Verify the copy retained every existing setting before validating new behavior.
DO $copy_validation$
BEGIN
 IF (SELECT count(*) FROM public.course_lab_settings) <> (SELECT count(*) FROM public.internal_coding_environments) THEN
  RAISE EXCEPTION 'Internal environment row count changed during copy';
 END IF;
 IF EXISTS (
  SELECT 1 FROM public.course_lab_settings old
  JOIN public.internal_coding_environments new USING (course_id)
  WHERE old.environments IS DISTINCT FROM new.environments
     OR old.config IS DISTINCT FROM new.config
     OR old.course_labs_enabled IS DISTINCT FROM new.internal_coding_environments_enabled
 ) THEN
  RAISE EXCEPTION 'Internal environment values changed during copy';
 END IF;
 IF (SELECT count(*) FROM public.project_environments) <> (SELECT count(*) FROM public.external_coding_environments) THEN
  RAISE EXCEPTION 'External environment row count changed during copy';
 END IF;
 IF EXISTS (
  SELECT 1 FROM public.courses c
  WHERE c.project_labs_enabled IS DISTINCT FROM c.external_coding_environments_enabled
 ) THEN
  RAISE EXCEPTION 'External environment master switches changed during copy';
 END IF;
END
$copy_validation$;

-- Regression fixtures and role changes are isolated and always rolled back.
DO $validation$
DECLARE
 admin_id uuid;
 teacher_id uuid;
 academic_course uuid := gen_random_uuid();
 employment_course uuid := gen_random_uuid();
 selected text[];
 fixture_count integer;
BEGIN
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO teacher_id FROM public.profiles WHERE role='teacher' LIMIT 1;
 IF admin_id IS NULL OR teacher_id IS NULL THEN
  RAISE EXCEPTION 'Validation requires existing admin and teacher profiles';
 END IF;
 IF has_table_privilege('anon','public.internal_coding_environments','SELECT')
    OR has_table_privilege('anon','public.external_coding_environments','SELECT')
    OR has_table_privilege('authenticated','public.internal_coding_environments','TRUNCATE')
    OR has_table_privilege('authenticated','public.external_coding_environments','TRUNCATE') THEN
  RAISE EXCEPTION 'Unexpected anonymous or RLS-bypass privileges';
 END IF;

 BEGIN
  INSERT INTO public.courses(id,teacher_id,name,term,course_type,published) VALUES
   (academic_course,teacher_id,'Academic coding environment validation','First Semester','academic',false),
   (employment_course,teacher_id,'Employment coding environment validation','First Semester','employment',false);

  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.internal_coding_environments(course_id,environments,internal_coding_environments_enabled)
   VALUES (academic_course,ARRAY['judge0'],true);
  INSERT INTO public.internal_coding_environments(course_id,environments,internal_coding_environments_enabled)
   VALUES (employment_course,ARRAY['judge0','serverless_gpu'],true);
  SELECT environments INTO selected FROM public.internal_coding_environments WHERE course_id=employment_course;
  IF selected IS DISTINCT FROM ARRAY['judge0','serverless_gpu'] THEN
   RAISE EXCEPTION 'Employment courses must support Judge0 and Serverless GPU together';
  END IF;
  UPDATE public.internal_coding_environments
   SET environments=ARRAY['serverless_gpu'] WHERE course_id=employment_course;
  UPDATE public.internal_coding_environments
   SET internal_coding_environments_enabled=false WHERE course_id=employment_course;
  SELECT environments INTO selected FROM public.internal_coding_environments WHERE course_id=employment_course;
  IF selected IS DISTINCT FROM ARRAY['serverless_gpu'] THEN
   RAISE EXCEPTION 'Turning off internal coding environments must preserve selections';
  END IF;
  UPDATE public.courses SET external_coding_environments_enabled=true WHERE id=employment_course;
  RESET ROLE;

  -- Changing pathways no longer invalidates an existing internal environment row.
  UPDATE public.courses SET course_type='employment' WHERE id=academic_course;
  UPDATE public.courses SET course_type='academic' WHERE id=employment_course;
  SELECT count(*) INTO fixture_count FROM public.internal_coding_environments
   WHERE course_id IN (academic_course,employment_course);
  IF fixture_count<>2 THEN RAISE EXCEPTION 'Both pathway settings must persist'; END IF;

  RAISE EXCEPTION 'Rollback coding environment validation fixtures' USING ERRCODE='P9001';
 EXCEPTION WHEN SQLSTATE 'P9001' THEN NULL;
 END;
 IF EXISTS (SELECT 1 FROM public.courses WHERE id IN (academic_course,employment_course))
    OR EXISTS (SELECT 1 FROM public.internal_coding_environments WHERE course_id IN (academic_course,employment_course)) THEN
  RAISE EXCEPTION 'Validation fixtures were retained';
 END IF;
 RAISE NOTICE 'Shared coding environment schema validation passed; fixtures rolled back';
END
$validation$;