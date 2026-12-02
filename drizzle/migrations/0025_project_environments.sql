CREATE TABLE public.project_environments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,
 learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 module_id uuid,
 title text NOT NULL,
 description text,
 position integer NOT NULL DEFAULT 1,
 environment_type text NOT NULL CHECK (environment_type IN ('full_stack_cpu','ml_gpu','full_stack_ml_cpu_gpu')),
 config jsonb,
 is_enabled boolean NOT NULL DEFAULT true,
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT project_environments_scope_check CHECK (
  (course_id IS NOT NULL AND learning_path_id IS NULL AND module_id IS NULL)
  OR (course_id IS NULL AND learning_path_id IS NOT NULL AND module_id IS NOT NULL)
 ),
 CONSTRAINT project_environments_module_path_fkey FOREIGN KEY (learning_path_id,module_id)
  REFERENCES public.learning_path_modules(learning_path_id,id) ON DELETE CASCADE
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.project_environments TO authenticated;
GRANT ALL ON public.project_environments TO service_role;
REVOKE ALL ON public.project_environments FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.project_environments FROM authenticated;
ALTER TABLE public.project_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY project_environments_select ON public.project_environments FOR SELECT TO authenticated USING (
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
CREATE POLICY project_environments_insert ON public.project_environments FOR INSERT TO authenticated
 WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY project_environments_update ON public.project_environments FOR UPDATE TO authenticated
 USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY project_environments_delete ON public.project_environments FOR DELETE TO authenticated
 USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX project_environments_course_position_idx ON public.project_environments(course_id,position);
CREATE INDEX project_environments_path_module_position_idx ON public.project_environments(learning_path_id,module_id,position);
CREATE INDEX project_environments_module_idx ON public.project_environments(module_id);
CREATE INDEX project_environments_creator_idx ON public.project_environments(created_by);
CREATE TRIGGER project_environments_updated_at BEFORE UPDATE ON public.project_environments
 FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
COMMENT ON TABLE public.project_environments IS 'Admin-managed project environments scoped to one academic course or one learning-path module; no global templates. No compute provisioning is performed by this table.';
COMMENT ON COLUMN public.project_environments.config IS 'Nullable optional configuration, with no defaults or preset fields. Never store secret values here: environment rows are readable by authorized professors and students.';

-- Behavioral regression tests: all fixtures and session changes are rolled back.
-- Each expected constraint violation is isolated in its own subtransaction.
DO $validation$
DECLARE
 admin_id uuid; teacher_id uuid; v_student_id uuid;
 path_a uuid := gen_random_uuid(); path_b uuid := gen_random_uuid(); module_a uuid := gen_random_uuid();
 course_a uuid := gen_random_uuid(); course_b uuid := gen_random_uuid();
 env_a uuid := gen_random_uuid(); env_disabled uuid := gen_random_uuid(); env_path uuid := gen_random_uuid(); env_other uuid := gen_random_uuid();
 n integer; v jsonb; typ text;
BEGIN
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO teacher_id FROM public.profiles WHERE role='teacher' LIMIT 1;
 SELECT id INTO v_student_id FROM public.profiles WHERE role='student' LIMIT 1;
 IF admin_id IS NULL OR teacher_id IS NULL OR v_student_id IS NULL THEN
  RAISE EXCEPTION 'Environment access validation requires existing admin, teacher and student profiles';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='project_environments' AND column_name='config' AND is_nullable='YES' AND column_default IS NULL) THEN
  RAISE EXCEPTION 'config must be nullable with no default';
 END IF;
 IF has_table_privilege('anon','public.project_environments','SELECT') THEN RAISE EXCEPTION 'Anonymous reads must not be granted'; END IF;
 IF has_table_privilege('authenticated','public.project_environments','TRUNCATE') THEN RAISE EXCEPTION 'Authenticated users must not bypass RLS with truncate'; END IF;
 BEGIN
  INSERT INTO public.learning_paths(id,name,created_by) VALUES(path_a,'Environment validation A',teacher_id),(path_b,'Environment validation B',teacher_id);
  INSERT INTO public.learning_path_modules(id,learning_path_id,module_number,title) VALUES(module_a,path_a,1,'Environment validation module');
  INSERT INTO public.courses(id,teacher_id,name,term,published,learning_path_id) VALUES
   (course_a,teacher_id,'Environment validation A','First Semester',true,path_a),
   (course_b,teacher_id,'Environment validation B','First Semester',true,NULL);
  INSERT INTO public.enrollments(student_id,course_id) VALUES(v_student_id,course_a);
  INSERT INTO public.project_environments(id,course_id,title,environment_type) VALUES(env_a,course_a,'Validation CPU','full_stack_cpu');
  SELECT config INTO v FROM public.project_environments WHERE id=env_a;
  IF v IS NOT NULL THEN RAISE EXCEPTION 'Omitted configuration must remain SQL NULL'; END IF;
  INSERT INTO public.project_environments(id,course_id,title,environment_type,is_enabled) VALUES(env_disabled,course_a,'Validation disabled','ml_gpu',false);
  SELECT count(*) INTO n FROM public.project_environments WHERE course_id=course_a;
  IF n<>2 THEN RAISE EXCEPTION 'Multiple environments per course must be supported'; END IF;
  INSERT INTO public.project_environments(id,learning_path_id,module_id,title,environment_type) VALUES(env_path,path_a,module_a,'Validation combined','full_stack_ml_cpu_gpu');
  FOREACH typ IN ARRAY ARRAY['full_stack_cpu','ml_gpu','full_stack_ml_cpu_gpu'] LOOP
   INSERT INTO public.project_environments(learning_path_id,module_id,title,environment_type,config) VALUES(path_a,module_a,'Validation type',typ,NULL);
  END LOOP;
  SELECT count(*) INTO n FROM public.project_environments WHERE learning_path_id=path_a AND module_id=module_a;
  IF n<>4 THEN RAISE EXCEPTION 'Multiple environments per module and all three types must be supported'; END IF;
  INSERT INTO public.project_environments(id,course_id,title,environment_type) VALUES(env_other,course_b,'Validation unrelated','full_stack_cpu');
  BEGIN
   INSERT INTO public.project_environments(title,environment_type) VALUES('Invalid global','full_stack_cpu');
   RAISE EXCEPTION 'Global environments must be rejected';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.project_environments(course_id,learning_path_id,module_id,title,environment_type) VALUES(course_a,path_a,module_a,'Invalid mixed','full_stack_cpu');
   RAISE EXCEPTION 'Mixed scope must be rejected';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.project_environments(learning_path_id,title,environment_type) VALUES(path_a,'Invalid missing module','ml_gpu');
   RAISE EXCEPTION 'Path environments must require a module';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.project_environments(learning_path_id,module_id,title,environment_type) VALUES(path_b,module_a,'Invalid module mismatch','ml_gpu');
   RAISE EXCEPTION 'Cross-path module reference must be rejected';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.project_environments(course_id,title,environment_type) VALUES(course_a,'Invalid type','judge0');
   RAISE EXCEPTION 'Unsupported project environment type must be rejected';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
   INSERT INTO public.project_environments(course_id,environment_type) VALUES(course_a,'full_stack_cpu');
   RAISE EXCEPTION 'Title must be required';
  EXCEPTION WHEN not_null_violation THEN NULL; END;

  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  SET LOCAL ROLE authenticated;
  INSERT INTO public.project_environments(course_id,title,description,environment_type,config) VALUES(course_a,'Admin validation','Optional description','ml_gpu','{"custom":true}') RETURNING config INTO v;
  IF v IS DISTINCT FROM '{"custom":true}'::jsonb THEN RAISE EXCEPTION 'Admin create and custom config failed'; END IF;
  UPDATE public.project_environments SET description='Admin edited' WHERE id=env_a;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Admin update must succeed'; END IF;
  DELETE FROM public.project_environments WHERE id=env_other;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Admin delete must succeed'; END IF;
  RESET ROLE;
  INSERT INTO public.project_environments(id,course_id,title,environment_type) VALUES(env_other,course_b,'Validation unrelated','full_stack_cpu');

  PERFORM set_config('request.jwt.claim.sub',teacher_id::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.project_environments WHERE id IN (env_a,env_disabled,env_path);
  IF n<>3 THEN RAISE EXCEPTION 'Assigned professor must read course and linked module environments'; END IF;
  BEGIN
   INSERT INTO public.project_environments(course_id,title,environment_type) VALUES(course_a,'Forbidden teacher','ml_gpu');
   RAISE EXCEPTION 'Professor insert must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.project_environments SET description='Forbidden teacher' WHERE id=env_a;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Professor update must be denied'; END IF;
  DELETE FROM public.project_environments WHERE id=env_a;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Professor delete must be denied'; END IF;
  RESET ROLE;

  PERFORM set_config('request.jwt.claim.sub',v_student_id::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.project_environments WHERE id IN (env_a,env_disabled,env_path,env_other);
  IF n<>2 THEN RAISE EXCEPTION 'Student must read only enabled enrolled course and linked module environments'; END IF;
  BEGIN
   INSERT INTO public.project_environments(course_id,title,environment_type) VALUES(course_a,'Forbidden student','ml_gpu');
   RAISE EXCEPTION 'Student insert must be denied';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.project_environments SET description='Forbidden student' WHERE id=env_a;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Student update must be denied'; END IF;
  DELETE FROM public.project_environments WHERE id=env_a;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Student delete must be denied'; END IF;
  RESET ROLE;
  UPDATE public.enrollments e SET suspended_at=now() WHERE e.student_id=v_student_id AND e.course_id=course_a;
  PERFORM set_config('request.jwt.claim.sub',v_student_id::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.project_environments WHERE id IN (env_a,env_path);
  IF n<>0 THEN RAISE EXCEPTION 'Suspended student must not read course or linked module environments'; END IF;
  RESET ROLE;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  SET LOCAL ROLE authenticated;
  SELECT count(*) INTO n FROM public.project_environments WHERE id IN (env_a,env_disabled,env_path,env_other);
  IF n<>0 THEN RAISE EXCEPTION 'Unrelated account must not read environments'; END IF;
  RESET ROLE;
  RAISE EXCEPTION USING ERRCODE='P9001',MESSAGE='Rollback environment validation fixtures';
 EXCEPTION WHEN SQLSTATE 'P9001' THEN NULL;
 END;
 RAISE NOTICE 'Project environment schema and role-access regression tests passed; fixtures rolled back';
END
$validation$;