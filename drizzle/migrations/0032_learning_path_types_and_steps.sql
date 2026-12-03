CREATE TABLE public.learning_path_types (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
 name text NOT NULL CHECK (btrim(name) <> ''),
 description text NOT NULL DEFAULT '',
 is_active boolean NOT NULL DEFAULT true,
 sort_order integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_types TO authenticated;
GRANT ALL ON public.learning_path_types TO service_role;
REVOKE ALL ON public.learning_path_types FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.learning_path_types FROM authenticated;
ALTER TABLE public.learning_path_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY learning_path_types_select ON public.learning_path_types FOR SELECT TO authenticated USING (is_active OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_types_insert ON public.learning_path_types FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_types_update ON public.learning_path_types FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_types_delete ON public.learning_path_types FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER learning_path_types_updated_at BEFORE UPDATE ON public.learning_path_types FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TABLE public.learning_path_type_steps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 type_id uuid NOT NULL REFERENCES public.learning_path_types(id) ON DELETE CASCADE,
 step_key text NOT NULL CHECK (btrim(step_key) <> ''),
 display_name text NOT NULL CHECK (btrim(display_name) <> ''),
 description text NOT NULL DEFAULT '',
 sort_order integer NOT NULL DEFAULT 0,
 is_required boolean NOT NULL DEFAULT true,
 scope text NOT NULL DEFAULT 'path' CHECK (scope IN ('path','module')),
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT learning_path_type_steps_type_step_unique UNIQUE (type_id,step_key)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_type_steps TO authenticated;
GRANT ALL ON public.learning_path_type_steps TO service_role;
REVOKE ALL ON public.learning_path_type_steps FROM PUBLIC, anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON public.learning_path_type_steps FROM authenticated;
ALTER TABLE public.learning_path_type_steps ENABLE ROW LEVEL SECURITY;
CREATE POLICY learning_path_type_steps_select ON public.learning_path_type_steps FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR type_id IN (SELECT id FROM public.learning_path_types WHERE is_active));
CREATE POLICY learning_path_type_steps_insert ON public.learning_path_type_steps FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_type_steps_update ON public.learning_path_type_steps FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_type_steps_delete ON public.learning_path_type_steps FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX learning_path_type_steps_order_idx ON public.learning_path_type_steps(type_id,sort_order);
ALTER TABLE public.learning_paths ADD COLUMN type_id uuid REFERENCES public.learning_path_types(id) ON DELETE RESTRICT;
CREATE INDEX learning_paths_type_id_idx ON public.learning_paths(type_id);
COMMENT ON COLUMN public.learning_paths.type_id IS 'Optional catalog classification; existing paths remain unclassified until explicitly assigned. Does not alter linked course runtime settings.';
COMMENT ON TABLE public.learning_path_type_steps IS 'Admin-managed setup definitions inherited by type; metadata only. Course-scoped diagnostics, exams and enrollment runtime settings remain unchanged.';
INSERT INTO public.learning_path_types(code,name,sort_order) VALUES ('employment','Employment Pathway',1),('academic_specialization','Academic Specialization',2),('research','Research Track',3);
INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name,sort_order,scope)
 SELECT t.id,s.step_key,s.display_name,s.sort_order,s.scope FROM public.learning_path_types t JOIN (VALUES
 ('employment','modules_and_units','Add Modules & Units',1,'module'),
 ('employment','lesson_plan','Lesson Plan Generation & Review',2,'module'),
 ('employment','job_listings','Target Role & Job Listings',3,'path'),
 ('employment','capstone_project','Industry Capstone Projects',4,'path'),
 ('employment','communication','Communication & Soft Skills Module',5,'path'),
 ('employment','enrollment','Cohort & Enrollment Settings',6,'path'),
 ('academic_specialization','modules_and_units','Add Modules & Units',1,'module'),
 ('academic_specialization','lesson_plan','Lesson Plan Generation & Review',2,'module'),
 ('academic_specialization','diagnostic','Diagnostic Generation',3,'path'),
 ('academic_specialization','capstone_project','Specialization Capstone Project',4,'path'),
 ('academic_specialization','exam_mode','Exam Mode & Proctored Assessments',5,'path'),
 ('academic_specialization','enrollment','Cohort & Prerequisite Settings',6,'path'),
 ('research','modules_and_units','Research Modules & Phases',1,'module'),
 ('research','literature_review','Literature Review & Reading Pool',2,'path'),
 ('research','research_methodology','Research Methodology & Lab Protocol',3,'path'),
 ('research','thesis_milestones','Milestone Deliverables & Defense Rubric',4,'path'),
 ('research','advisor_settings','Advisor & Reviewer Settings',5,'path'),
 ('research','enrollment','Cohort & Candidate Enrollment',6,'path')
 ) AS s(code,step_key,display_name,sort_order,scope) ON t.code=s.code;
-- Executable regression tests. The sentinel rolls back every fixture and role change.
DO $tests$
DECLARE fixture_type uuid; fixture_path uuid; creator uuid; admin_id uuid; changed integer; row_count integer;
BEGIN
 IF (SELECT array_agg(code ORDER BY code) FROM public.learning_path_types) IS DISTINCT FROM ARRAY['academic_specialization','employment','research']::text[] THEN RAISE EXCEPTION 'Expected the three approved initial types'; END IF;
 IF (SELECT array_agg(s.step_key ORDER BY s.sort_order) FROM public.learning_path_type_steps s JOIN public.learning_path_types t ON t.id=s.type_id WHERE t.code='employment') IS DISTINCT FROM ARRAY['modules_and_units','lesson_plan','job_listings','capstone_project','communication','enrollment']::text[] THEN RAISE EXCEPTION 'Employment step mapping differs'; END IF;
 IF (SELECT array_agg(s.step_key ORDER BY s.sort_order) FROM public.learning_path_type_steps s JOIN public.learning_path_types t ON t.id=s.type_id WHERE t.code='academic_specialization') IS DISTINCT FROM ARRAY['modules_and_units','lesson_plan','diagnostic','capstone_project','exam_mode','enrollment']::text[] THEN RAISE EXCEPTION 'Academic specialization mapping differs'; END IF;
 IF (SELECT array_agg(s.step_key ORDER BY s.sort_order) FROM public.learning_path_type_steps s JOIN public.learning_path_types t ON t.id=s.type_id WHERE t.code='research') IS DISTINCT FROM ARRAY['modules_and_units','literature_review','research_methodology','thesis_milestones','advisor_settings','enrollment']::text[] THEN RAISE EXCEPTION 'Research mapping differs'; END IF;
 IF EXISTS (SELECT 1 FROM public.learning_path_type_steps WHERE NOT is_required OR scope <> CASE WHEN step_key IN ('modules_and_units','lesson_plan') THEN 'module' ELSE 'path' END) THEN RAISE EXCEPTION 'Step required defaults or scope mismatch'; END IF;
 IF has_table_privilege('anon','public.learning_path_types','SELECT') OR has_table_privilege('anon','public.learning_path_type_steps','SELECT') OR has_table_privilege('authenticated','public.learning_path_types','TRUNCATE') OR has_table_privilege('authenticated','public.learning_path_type_steps','TRUNCATE') THEN RAISE EXCEPTION 'Unexpected bypass privileges'; END IF;
 BEGIN
 INSERT INTO public.learning_path_types(code,name,is_active) VALUES ('__rollback_type_fixture','Fixture',false) RETURNING id INTO fixture_type;
 BEGIN
 INSERT INTO public.learning_path_types(code,name) VALUES ('research','Duplicate');
 RAISE EXCEPTION 'Duplicate type code accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name) VALUES (fixture_type,'fixture_step','Fixture');
 BEGIN
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name) VALUES (fixture_type,'fixture_step','Duplicate');
 RAISE EXCEPTION 'Duplicate type step accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name,scope) VALUES (fixture_type,'bad_scope','Fixture','course');
 RAISE EXCEPTION 'Invalid scope accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name) VALUES (gen_random_uuid(),'missing_type','Fixture');
 RAISE EXCEPTION 'Missing step parent accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 SELECT id INTO creator FROM public.profiles LIMIT 1;
 IF creator IS NOT NULL THEN
 INSERT INTO public.learning_paths(name,created_by,type_id) VALUES ('__rollback_path_fixture',creator,fixture_type) RETURNING id INTO fixture_path;
 BEGIN
 UPDATE public.learning_paths SET type_id=gen_random_uuid() WHERE id=fixture_path;
 RAISE EXCEPTION 'Invalid catalog type accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
 DELETE FROM public.learning_path_types WHERE id=fixture_type;
 RAISE EXCEPTION 'Referenced type deletion accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 SELECT count(*) INTO row_count FROM public.learning_path_types;
 IF row_count <> 3 THEN RAISE EXCEPTION 'Non-admin should see only three active types'; END IF;
 SELECT count(*) INTO row_count FROM public.learning_path_type_steps;
 IF row_count <> 18 THEN RAISE EXCEPTION 'Non-admin should see only 18 active-type steps'; END IF;
 BEGIN
 INSERT INTO public.learning_path_types(code,name) VALUES ('__unauthorized','Forbidden');
 RAISE EXCEPTION 'Non-admin type creation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name) SELECT id,'__unauthorized','Forbidden' FROM public.learning_path_types WHERE code='research';
 RAISE EXCEPTION 'Non-admin step creation accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.learning_path_types SET name='Forbidden' WHERE code='research'; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 0 THEN RAISE EXCEPTION 'Non-admin type update accepted'; END IF;
 UPDATE public.learning_path_type_steps SET display_name='Forbidden' WHERE step_key='literature_review'; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 0 THEN RAISE EXCEPTION 'Non-admin step update accepted'; END IF;
 DELETE FROM public.learning_path_types WHERE id=fixture_type; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 0 THEN RAISE EXCEPTION 'Non-admin type deletion accepted'; END IF;
 DELETE FROM public.learning_path_type_steps WHERE type_id=fixture_type; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 0 THEN RAISE EXCEPTION 'Non-admin step deletion accepted'; END IF;
 EXECUTE 'RESET ROLE';
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 IF admin_id IS NOT NULL THEN
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 SELECT count(*) INTO row_count FROM public.learning_path_types WHERE id=fixture_type;
 IF row_count <> 1 THEN RAISE EXCEPTION 'Admin cannot read inactive fixture'; END IF;
 INSERT INTO public.learning_path_types(code,name) VALUES ('__admin_rollback_fixture','Admin fixture');
 INSERT INTO public.learning_path_type_steps(type_id,step_key,display_name) VALUES (fixture_type,'__admin_step','Admin fixture');
 UPDATE public.learning_path_types SET name='Admin updated' WHERE id=fixture_type; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 1 THEN RAISE EXCEPTION 'Admin type update denied'; END IF;
 UPDATE public.learning_path_type_steps SET display_name='Admin updated' WHERE type_id=fixture_type AND step_key='__admin_step'; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 1 THEN RAISE EXCEPTION 'Admin step update denied'; END IF;
 DELETE FROM public.learning_path_type_steps WHERE type_id=fixture_type AND step_key='__admin_step'; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 1 THEN RAISE EXCEPTION 'Admin step deletion denied'; END IF;
 DELETE FROM public.learning_path_types WHERE code='__admin_rollback_fixture'; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed <> 1 THEN RAISE EXCEPTION 'Admin type deletion denied'; END IF;
 EXECUTE 'RESET ROLE';
 END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback successful schema test fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL; END;
END $tests$;