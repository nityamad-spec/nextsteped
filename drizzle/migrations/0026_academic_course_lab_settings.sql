CREATE TABLE public.course_lab_settings (
 course_id uuid PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
 environments text[] NOT NULL DEFAULT '{}'::text[],
 config jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT course_lab_settings_environments_check CHECK (environments IN (
  '{}'::text[], ARRAY['judge0'], ARRAY['serverless_gpu'],
  ARRAY['judge0','serverless_gpu'], ARRAY['serverless_gpu','judge0']
 ))
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_lab_settings TO authenticated;
GRANT ALL ON public.course_lab_settings TO service_role;
REVOKE ALL ON public.course_lab_settings FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.course_lab_settings FROM authenticated;
ALTER TABLE public.course_lab_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY course_lab_settings_select ON public.course_lab_settings FOR SELECT TO authenticated USING (
 (select public.is_admin((select auth.uid())))
 OR course_id IN (SELECT c.id FROM public.courses c WHERE public.is_course_member(c.id,(select auth.uid())))
 OR course_id IN (SELECT e.course_id FROM public.enrollments e WHERE e.student_id=(select auth.uid()) AND e.suspended_at IS NULL)
);
CREATE POLICY course_lab_settings_insert ON public.course_lab_settings FOR INSERT TO authenticated
 WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY course_lab_settings_update ON public.course_lab_settings FOR UPDATE TO authenticated
 USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY course_lab_settings_delete ON public.course_lab_settings FOR DELETE TO authenticated
 USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER course_lab_settings_academic BEFORE INSERT OR UPDATE OF course_id ON public.course_lab_settings
 FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_course();
CREATE TRIGGER course_lab_settings_updated_at BEFORE UPDATE ON public.course_lab_settings
 FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.guard_course_lab_academic_type() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF NEW.course_type IS DISTINCT FROM 'academic' AND EXISTS (SELECT 1 FROM public.course_lab_settings WHERE course_id=NEW.id) THEN
  RAISE EXCEPTION 'Courses with course lab settings must remain academic' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.guard_course_lab_academic_type() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.guard_course_lab_academic_type() TO authenticated,service_role;
CREATE TRIGGER courses_course_lab_academic_type BEFORE UPDATE OF course_type ON public.courses
 FOR EACH ROW EXECUTE FUNCTION public.guard_course_lab_academic_type();
COMMENT ON TABLE public.course_lab_settings IS 'One admin-managed lab setting per academic course. Empty environments disables course labs. No path/module scope, lab instances or compute provisioning; does not change existing Judge0 grading.';
COMMENT ON COLUMN public.course_lab_settings.config IS 'Optional configuration with SQL NULL and no default or preset fields. Do not store secrets: authorized professors and students can read settings.';

-- Regression fixtures and session changes exist only inside the rolled-back subtransaction.
DO $validation$
DECLARE
 a uuid; t uuid; s uuid;
 c uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid(); nonacademic_c uuid:=gen_random_uuid();
 n integer; v jsonb; env text[];
BEGIN
 SELECT id INTO a FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO t FROM public.profiles WHERE role='teacher' LIMIT 1;
 SELECT id INTO s FROM public.profiles WHERE role='student' LIMIT 1;
 IF a IS NULL OR t IS NULL OR s IS NULL THEN RAISE EXCEPTION 'Validation requires existing admin, teacher and student profiles'; END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='course_lab_settings' AND column_name='config' AND is_nullable='YES' AND column_default IS NULL) THEN RAISE EXCEPTION 'Configuration must be nullable without a default'; END IF;
 IF has_table_privilege('anon','public.course_lab_settings','SELECT') OR has_table_privilege('authenticated','public.course_lab_settings','TRUNCATE') THEN RAISE EXCEPTION 'Unexpected bypass privileges'; END IF;
 BEGIN
  INSERT INTO public.courses(id,teacher_id,name,term,course_type,published) VALUES
   (c,t,'Course lab validation','First Semester','academic',true),
   (other_c,a,'Unrelated course lab validation','First Semester','academic',true),
   (nonacademic_c,a,'Nonacademic course lab validation','First Semester','employment',false);
  INSERT INTO public.enrollments(course_id,student_id) VALUES(c,s);
  INSERT INTO public.course_lab_settings(course_id) VALUES(c);
  SELECT config,environments INTO v,env FROM public.course_lab_settings WHERE course_id=c;
  IF v IS NOT NULL OR env IS DISTINCT FROM '{}'::text[] THEN RAISE EXCEPTION 'Omitted config must be NULL and empty environments must disable labs'; END IF;
  UPDATE public.course_lab_settings SET environments=ARRAY['judge0'] WHERE course_id=c;
  UPDATE public.course_lab_settings SET environments=ARRAY['serverless_gpu'] WHERE course_id=c;
  UPDATE public.course_lab_settings SET environments=ARRAY['judge0','serverless_gpu'] WHERE course_id=c;
  SELECT environments INTO env FROM public.course_lab_settings WHERE course_id=c;
  IF env IS DISTINCT FROM ARRAY['judge0','serverless_gpu'] THEN RAISE EXCEPTION 'Both environments must be supported'; END IF;
  BEGIN
   INSERT INTO public.course_lab_settings(course_id) VALUES(c);
   RAISE EXCEPTION 'Duplicate course settings accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
   UPDATE public.course_lab_settings SET environments=ARRAY['full_stack_cpu'] WHERE course_id=c;
   RAISE EXCEPTION 'Unsupported environment accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   UPDATE public.course_lab_settings SET environments=ARRAY['judge0','judge0'] WHERE course_id=c;
   RAISE EXCEPTION 'Duplicate environment accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   UPDATE public.course_lab_settings SET environments=ARRAY[NULL::text] WHERE course_id=c;
   RAISE EXCEPTION 'Null environment element accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.course_lab_settings(course_id) VALUES(nonacademic_c);
   RAISE EXCEPTION 'Nonacademic lab setting accepted' USING ERRCODE='23514';
  EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'Labs apply to academic courses only' THEN RAISE; END IF;
  END;
  BEGIN
   UPDATE public.courses SET course_type='employment' WHERE id=c;
   RAISE EXCEPTION 'Course type change bypassed academic-only settings';
  EXCEPTION WHEN check_violation THEN NULL; END;

  PERFORM set_config('request.jwt.claim.sub',a::text,true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.course_lab_settings(course_id,environments,config) VALUES(other_c,ARRAY['judge0'],'{"custom":true}');
  SELECT count(*) INTO n FROM public.course_lab_settings WHERE course_id IN (c,other_c);
  IF n<>2 THEN RAISE EXCEPTION 'Admin reads must succeed'; END IF;
  UPDATE public.course_lab_settings SET config='{"custom":true}' WHERE course_id=c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Admin updates must succeed'; END IF;
  DELETE FROM public.course_lab_settings WHERE course_id=other_c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Admin deletes must succeed'; END IF;
  RESET ROLE;
  INSERT INTO public.course_lab_settings(course_id) VALUES(other_c);

  PERFORM set_config('request.jwt.claim.sub',t::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.course_lab_settings WHERE course_id IN (c,other_c);
  IF n<>1 THEN RAISE EXCEPTION 'Teacher must read assigned course only'; END IF;
  UPDATE public.course_lab_settings SET config=NULL WHERE course_id=c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Teacher updates must be denied'; END IF;
  DELETE FROM public.course_lab_settings WHERE course_id=c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Teacher deletes must be denied'; END IF;
  BEGIN
   INSERT INTO public.course_lab_settings(course_id) VALUES(nonacademic_c);
   RAISE EXCEPTION 'Teacher creation must be denied' USING ERRCODE='23514';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
   WHEN raise_exception THEN
    IF SQLERRM <> 'Labs apply to academic courses only' THEN RAISE; END IF;
  END;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub',s::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.course_lab_settings WHERE course_id IN (c,other_c);
  IF n<>1 THEN RAISE EXCEPTION 'Student must read actively enrolled course only'; END IF;
  UPDATE public.course_lab_settings SET config=NULL WHERE course_id=c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Student updates must be denied'; END IF;
  DELETE FROM public.course_lab_settings WHERE course_id=c;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Student deletes must be denied'; END IF;
  RESET ROLE;
  UPDATE public.enrollments SET suspended_at=now() WHERE course_id=c AND student_id=s;
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.course_lab_settings WHERE course_id=c;
  IF n<>0 THEN RAISE EXCEPTION 'Suspended student must not read settings'; END IF;
  RESET ROLE;
  RAISE EXCEPTION 'course_lab_settings_validation_rollback' USING ERRCODE='ZX001';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 IF EXISTS (SELECT 1 FROM public.courses WHERE id IN (c,other_c,nonacademic_c)) OR EXISTS (SELECT 1 FROM public.course_lab_settings WHERE course_id IN (c,other_c,nonacademic_c)) THEN RAISE EXCEPTION 'Validation fixtures retained'; END IF;
END;
$validation$;