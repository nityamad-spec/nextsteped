CREATE TABLE public.learning_paths (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 name text NOT NULL CHECK (length(btrim(name)) > 0),
 description text NOT NULL DEFAULT '',
 created_by uuid NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_paths TO authenticated;
GRANT ALL ON public.learning_paths TO service_role;
ALTER TABLE public.learning_paths ENABLE ROW LEVEL SECURITY;
CREATE INDEX learning_paths_creator_idx ON public.learning_paths (created_by, created_at DESC);

CREATE TABLE public.learning_path_modules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE RESTRICT,
 module_number integer NOT NULL CHECK (module_number > 0),
 title text NOT NULL CHECK (length(btrim(title)) > 0),
 description text NOT NULL DEFAULT '', estimated_hours numeric CHECK (estimated_hours >= 0),
 status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
 syllabus_uploaded boolean NOT NULL DEFAULT false, materials_uploaded boolean NOT NULL DEFAULT false,
 syllabus_json_path text, lesson_plan_path text, lesson_plan_draft_path text,
 lesson_plan_overall_outcomes text, lesson_plan_published_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (learning_path_id, module_number), UNIQUE (learning_path_id, id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_modules TO authenticated;
GRANT ALL ON public.learning_path_modules TO service_role;
ALTER TABLE public.learning_path_modules ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.learning_path_setup_progress (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), teacher_id uuid NOT NULL,
 learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 module_id uuid, step_id text NOT NULL,
 opened_at timestamptz NOT NULL DEFAULT now(), completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY (learning_path_id, module_id) REFERENCES public.learning_path_modules(learning_path_id, id) ON DELETE CASCADE,
 CHECK ((module_id IS NULL AND step_id IN ('metadata','module_structure','publish')) OR
        (module_id IS NOT NULL AND step_id IN ('syllabus_upload','concept_review','lesson_plan_generation')))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_setup_progress TO authenticated;
GRANT ALL ON public.learning_path_setup_progress TO service_role;
ALTER TABLE public.learning_path_setup_progress ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX learning_path_setup_path_step_unique ON public.learning_path_setup_progress (teacher_id, learning_path_id, step_id) WHERE module_id IS NULL;
CREATE UNIQUE INDEX learning_path_setup_module_step_unique ON public.learning_path_setup_progress (teacher_id, module_id, step_id) WHERE module_id IS NOT NULL;
CREATE INDEX learning_path_setup_path_idx ON public.learning_path_setup_progress (learning_path_id);
CREATE INDEX learning_path_setup_module_idx ON public.learning_path_setup_progress (module_id);

ALTER TABLE public.courses ADD COLUMN learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE RESTRICT;
CREATE INDEX courses_learning_path_idx ON public.courses (learning_path_id);

CREATE FUNCTION public.is_learning_path_owner(_path_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT EXISTS (SELECT 1 FROM public.learning_paths WHERE id = _path_id AND created_by = (select auth.uid()));
$$;
REVOKE EXECUTE ON FUNCTION public.is_learning_path_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_learning_path_owner(uuid) TO authenticated, service_role;

CREATE POLICY learning_paths_select ON public.learning_paths FOR SELECT TO authenticated USING (
 created_by = (select auth.uid()) OR (select public.is_admin((select auth.uid())))
 OR id IN (SELECT c.learning_path_id FROM public.courses c WHERE public.is_course_teacher(c.id, (select auth.uid())))
 OR (status = 'published' AND (
   EXISTS (SELECT 1 FROM public.profiles WHERE id = (select auth.uid()) AND role = 'teacher')
   OR id IN (SELECT c.learning_path_id FROM public.courses c WHERE c.published AND public.is_active_student(c.id, (select auth.uid())))
 ))
);
CREATE POLICY learning_paths_insert ON public.learning_paths FOR INSERT TO authenticated WITH CHECK (
 (select public.is_admin((select auth.uid()))) OR (created_by = (select auth.uid()) AND EXISTS (SELECT 1 FROM public.profiles WHERE id = (select auth.uid()) AND role = 'teacher'))
);
CREATE POLICY learning_paths_update ON public.learning_paths FOR UPDATE TO authenticated USING (created_by = (select auth.uid()) OR (select public.is_admin((select auth.uid())))) WITH CHECK (created_by = (select auth.uid()) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_paths_delete ON public.learning_paths FOR DELETE TO authenticated USING (created_by = (select auth.uid()) OR (select public.is_admin((select auth.uid()))));

CREATE POLICY learning_path_modules_select ON public.learning_path_modules FOR SELECT TO authenticated USING (
 (select public.is_admin((select auth.uid()))) OR public.is_learning_path_owner(learning_path_id)
 OR (learning_path_id IN (SELECT id FROM public.learning_paths) AND (status = 'published' OR EXISTS (SELECT 1 FROM public.profiles WHERE id = (select auth.uid()) AND role = 'teacher')))
);
CREATE POLICY learning_path_modules_insert ON public.learning_path_modules FOR INSERT TO authenticated WITH CHECK (public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_modules_update ON public.learning_path_modules FOR UPDATE TO authenticated USING (public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid())))) WITH CHECK (public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_modules_delete ON public.learning_path_modules FOR DELETE TO authenticated USING (public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));

CREATE POLICY learning_path_setup_select ON public.learning_path_setup_progress FOR SELECT TO authenticated USING ((teacher_id = (select auth.uid()) AND public.is_learning_path_owner(learning_path_id)) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_setup_insert ON public.learning_path_setup_progress FOR INSERT TO authenticated WITH CHECK ((teacher_id = (select auth.uid()) AND public.is_learning_path_owner(learning_path_id)) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_setup_update ON public.learning_path_setup_progress FOR UPDATE TO authenticated USING ((teacher_id = (select auth.uid()) AND public.is_learning_path_owner(learning_path_id)) OR (select public.is_admin((select auth.uid())))) WITH CHECK ((teacher_id = (select auth.uid()) AND public.is_learning_path_owner(learning_path_id)) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY learning_path_setup_delete ON public.learning_path_setup_progress FOR DELETE TO authenticated USING ((teacher_id = (select auth.uid()) AND public.is_learning_path_owner(learning_path_id)) OR (select public.is_admin((select auth.uid()))));

CREATE TRIGGER learning_paths_updated_at BEFORE UPDATE ON public.learning_paths FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER learning_path_modules_updated_at BEFORE UPDATE ON public.learning_path_modules FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER learning_path_setup_updated_at BEFORE UPDATE ON public.learning_path_setup_progress FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

ALTER TABLE public.course_material_files ADD COLUMN learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE RESTRICT, ADD COLUMN module_id uuid;
ALTER TABLE public.concepts ADD COLUMN learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE RESTRICT, ADD COLUMN module_id uuid;
ALTER TABLE public.lesson_plan_weeks ADD COLUMN learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE RESTRICT, ADD COLUMN module_id uuid, ADD COLUMN unit_number integer;
ALTER TABLE public.rag_chunks ADD COLUMN learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE RESTRICT, ADD COLUMN module_id uuid;
ALTER TABLE public.course_material_files ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE public.concepts ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE public.lesson_plan_weeks ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE public.rag_chunks ALTER COLUMN course_id DROP NOT NULL;

DO $scope$
DECLARE tbl text;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['course_material_files','concepts','lesson_plan_weeks','rag_chunks'] LOOP
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK ((course_id IS NOT NULL AND learning_path_id IS NULL AND module_id IS NULL) OR (course_id IS NULL AND learning_path_id IS NOT NULL AND module_id IS NOT NULL))', tbl, tbl || '_parent_scope_check');
  EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (learning_path_id, module_id) REFERENCES public.learning_path_modules(learning_path_id, id) ON DELETE RESTRICT', tbl, tbl || '_module_path_fkey');
  EXECUTE format('CREATE INDEX %I ON public.%I (learning_path_id, module_id)', tbl || '_path_module_idx', tbl);
  EXECUTE format('CREATE INDEX %I ON public.%I (module_id)', tbl || '_module_idx', tbl);
 END LOOP;
END
$scope$;
ALTER TABLE public.lesson_plan_weeks ADD CONSTRAINT lesson_plan_weeks_unit_scope_check CHECK ((course_id IS NOT NULL AND unit_number IS NULL) OR (course_id IS NULL AND unit_number IS NOT NULL AND unit_number > 0 AND week_number > 0));
CREATE UNIQUE INDEX lesson_plan_weeks_module_unit_unique ON public.lesson_plan_weeks (module_id, unit_number) WHERE module_id IS NOT NULL;
CREATE UNIQUE INDEX course_material_files_module_path_unique ON public.course_material_files (module_id, storage_path) WHERE module_id IS NOT NULL;
COMMENT ON COLUMN public.lesson_plan_weeks.unit_number IS 'Module-local unit sequence for standalone learning-path content; NULL for existing course rows.';
COMMENT ON COLUMN public.courses.learning_path_id IS 'Optional catalog link only; existing course-scoped consumers and settings are unchanged.';
COMMENT ON TABLE public.learning_paths IS 'Standalone academic curriculum catalog. Module and unit totals are derived from child rows, not duplicated counters.';

-- Preserve the union of existing permissive course policies, command by command.
-- Module branches cannot inherit legacy course-only teacher_id permissions.
DO $policies$
DECLARE tbl text; operation text; rec record; existing_using text; existing_check text; writer text; reader text; clause text; using_parts jsonb; check_parts jsonb;
BEGIN
 FOREACH tbl IN ARRAY ARRAY['course_material_files','concepts','lesson_plan_weeks','rag_chunks'] LOOP
  using_parts := '{}'::jsonb; check_parts := '{}'::jsonb;
  FOREACH operation IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
   SELECT string_agg('(' || coalesce(qual,'true') || ')', ' OR '), string_agg('(' || coalesce(with_check,qual,'true') || ')', ' OR ')
   INTO existing_using, existing_check FROM pg_policies WHERE schemaname='public' AND tablename=tbl AND cmd IN ('ALL',operation) AND 'authenticated'=ANY(roles);
   using_parts := using_parts || jsonb_build_object(operation, coalesce(existing_using,'false'));
   check_parts := check_parts || jsonb_build_object(operation, coalesce(existing_check,'false'));
  END LOOP;
  FOR rec IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=tbl AND 'authenticated'=ANY(roles) LOOP
   EXECUTE format('DROP POLICY %I ON public.%I',rec.policyname,tbl);
  END LOOP;
  writer := '(public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))))';
  reader := '(module_id IN (SELECT id FROM public.learning_path_modules))';
  IF tbl IN ('course_material_files','rag_chunks') THEN
   reader := '(' || reader || ' AND (' || writer || ' OR EXISTS (SELECT 1 FROM public.profiles WHERE id=(select auth.uid()) AND role=''teacher'')))';
  ELSIF tbl='lesson_plan_weeks' THEN
   reader := '(' || writer || ' OR (' || reader || ' AND (EXISTS (SELECT 1 FROM public.profiles WHERE id=(select auth.uid()) AND role=''teacher'') OR (locked=false AND EXISTS (SELECT 1 FROM public.courses c WHERE c.learning_path_id=lesson_plan_weeks.learning_path_id AND c.published AND public.is_active_student(c.id,(select auth.uid())) AND (c.start_date IS NULL OR lesson_plan_weeks.week_number <= GREATEST(1, LEAST(COALESCE(c.total_weeks,16), floor(EXTRACT(epoch FROM (now()-c.start_date::timestamptz))/604800)::integer+1))))))))';
  END IF;
  FOREACH operation IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
   IF tbl='rag_chunks' AND operation <> 'SELECT' THEN CONTINUE; END IF;
   clause := format('CREATE POLICY %I ON public.%I FOR %s TO authenticated ',tbl || '_scope_' || lower(operation),tbl,operation);
   IF operation <> 'INSERT' THEN
    clause := clause || 'USING ((course_id IS NOT NULL AND (' || (using_parts->>operation) || ')) OR (course_id IS NULL AND ' || CASE WHEN operation='SELECT' THEN reader ELSE writer END || ')) ';
   END IF;
   IF operation IN ('INSERT','UPDATE') THEN
    clause := clause || 'WITH CHECK ((course_id IS NOT NULL AND (' || (check_parts->>operation) || ')) OR (course_id IS NULL AND ' || writer || '))';
   END IF;
   EXECUTE clause;
  END LOOP;
 END LOOP;
END
$policies$;

CREATE FUNCTION public.validate_learning_path_course_link() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND NEW.learning_path_id IS NOT DISTINCT FROM OLD.learning_path_id THEN RETURN NEW; END IF;
 IF NEW.learning_path_id IS NOT NULL AND auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid())
 AND NOT EXISTS (SELECT 1 FROM public.learning_paths WHERE id=NEW.learning_path_id AND (created_by=auth.uid() OR status='published')) THEN
  RAISE EXCEPTION 'Learning path must be owned by you or published' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER courses_learning_path_link_guard BEFORE INSERT OR UPDATE OF learning_path_id ON public.courses FOR EACH ROW EXECUTE FUNCTION public.validate_learning_path_course_link();

CREATE FUNCTION public.validate_rag_parent_scope() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.course_material_files f WHERE f.id=NEW.file_id
  AND f.course_id IS NOT DISTINCT FROM NEW.course_id
  AND f.learning_path_id IS NOT DISTINCT FROM NEW.learning_path_id
  AND f.module_id IS NOT DISTINCT FROM NEW.module_id) THEN
  RAISE EXCEPTION 'RAG chunk scope must match its source file' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER rag_chunks_parent_scope_guard BEFORE INSERT OR UPDATE OF file_id, course_id, learning_path_id, module_id ON public.rag_chunks FOR EACH ROW EXECUTE FUNCTION public.validate_rag_parent_scope();
CREATE FUNCTION public.prevent_material_scope_reassignment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.course_id IS DISTINCT FROM OLD.course_id OR NEW.learning_path_id IS DISTINCT FROM OLD.learning_path_id OR NEW.module_id IS DISTINCT FROM OLD.module_id THEN
  RAISE EXCEPTION 'Source file scope is immutable; create a new file record instead' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END;
$$;
CREATE TRIGGER course_material_files_scope_guard BEFORE UPDATE OF course_id, learning_path_id, module_id ON public.course_material_files FOR EACH ROW EXECUTE FUNCTION public.prevent_material_scope_reassignment();

-- Rollback-only regression fixtures: no production rows are changed or retained.
DO $tests$
DECLARE path_a uuid := gen_random_uuid(); path_b uuid := gen_random_uuid(); module_a uuid := gen_random_uuid(); owner_id uuid := gen_random_uuid(); rejected boolean;
BEGIN
 BEGIN
  INSERT INTO public.learning_paths(id,name,created_by) VALUES(path_a,'Schema test A',owner_id),(path_b,'Schema test B',owner_id);
  INSERT INTO public.learning_path_modules(id,learning_path_id,module_number,title) VALUES(module_a,path_a,1,'Module 1');
  INSERT INTO public.lesson_plan_weeks(learning_path_id,module_id,unit_number,week_number,week_name,overview) VALUES(path_a,module_a,1,1,'Unit 1','Test');
  rejected := false;
  BEGIN
   INSERT INTO public.lesson_plan_weeks(learning_path_id,module_id,unit_number,week_number,week_name,overview) VALUES(path_b,module_a,2,2,'Wrong path','Test');
  EXCEPTION WHEN foreign_key_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: mismatched module/path accepted'; END IF;
  rejected := false;
  BEGIN
   INSERT INTO public.lesson_plan_weeks(learning_path_id,module_id,unit_number,week_number,week_name,overview) VALUES(path_a,module_a,1,2,'Duplicate unit','Test');
  EXCEPTION WHEN unique_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: duplicate module unit accepted'; END IF;
  rejected := false;
  BEGIN
   INSERT INTO public.concepts(concept_code,weight) VALUES('SCHEMA_TEST_' || path_a::text,1);
  EXCEPTION WHEN check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: parentless concept accepted'; END IF;
  INSERT INTO public.learning_path_setup_progress(teacher_id,learning_path_id,step_id) VALUES(owner_id,path_a,'metadata');
  rejected := false;
  BEGIN
   INSERT INTO public.learning_path_setup_progress(teacher_id,learning_path_id,step_id) VALUES(owner_id,path_a,'metadata');
  EXCEPTION WHEN unique_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: duplicate path setup step accepted'; END IF;
  rejected := false;
  BEGIN
   INSERT INTO public.learning_path_setup_progress(teacher_id,learning_path_id,module_id,step_id) VALUES(owner_id,path_a,module_a,'publish');
  EXCEPTION WHEN check_violation THEN rejected := true; END;
  IF NOT rejected THEN RAISE EXCEPTION 'TEST FAILED: path-only step accepted for a module'; END IF;
  RAISE EXCEPTION 'ROLLBACK_SCHEMA_TEST_FIXTURES' USING ERRCODE='PT001';
 EXCEPTION WHEN SQLSTATE 'PT001' THEN NULL;
 END;
END
$tests$;