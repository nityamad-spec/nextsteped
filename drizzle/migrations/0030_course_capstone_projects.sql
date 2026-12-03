CREATE TABLE public.course_capstone_projects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
 title text NOT NULL CHECK (btrim(title) <> ''), summary text, description text NOT NULL CHECK (btrim(description) <> ''),
 difficulty text CHECK (difficulty IN ('beginner','intermediate','advanced')), estimated_hours numeric CHECK (estimated_hours > 0),
 rubric jsonb NOT NULL DEFAULT '[]'::jsonb, deliverables text[] NOT NULL DEFAULT '{}'::text[] CHECK (deliverables <@ ARRAY['repository','deployment','report']::text[]),
 starter_repository_url text, status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
 created_by uuid DEFAULT auth.uid(), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,course_id)
);
REVOKE ALL ON public.course_capstone_projects FROM anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_capstone_projects TO authenticated;
GRANT ALL ON public.course_capstone_projects TO service_role;
ALTER TABLE public.course_capstone_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY capstone_select ON public.course_capstone_projects FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())) OR (status='published' AND public.is_active_enrollment(course_id,(select auth.uid()))));
CREATE POLICY capstone_insert ON public.course_capstone_projects FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE POLICY capstone_update ON public.course_capstone_projects FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid()))) WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE POLICY capstone_delete ON public.course_capstone_projects FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE INDEX capstone_course_created_idx ON public.course_capstone_projects(course_id,created_at);
CREATE INDEX capstone_created_by_idx ON public.course_capstone_projects(created_by);
CREATE TABLE public.course_capstone_project_environments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), project_id uuid NOT NULL, course_id uuid NOT NULL,
 internal_environment text CHECK (internal_environment IN ('judge0','serverless_gpu')),
 external_environment_id uuid REFERENCES public.external_coding_environments(id) ON DELETE CASCADE,
 FOREIGN KEY(project_id,course_id) REFERENCES public.course_capstone_projects(id,course_id) ON DELETE CASCADE,
 CHECK ((internal_environment IS NOT NULL)::int + (external_environment_id IS NOT NULL)::int = 1)
);
REVOKE ALL ON public.course_capstone_project_environments FROM anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_capstone_project_environments TO authenticated;
GRANT ALL ON public.course_capstone_project_environments TO service_role;
ALTER TABLE public.course_capstone_project_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY capstone_env_select ON public.course_capstone_project_environments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.course_capstone_projects p WHERE p.id=project_id));
CREATE POLICY capstone_env_insert ON public.course_capstone_project_environments FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE POLICY capstone_env_update ON public.course_capstone_project_environments FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid()))) WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE POLICY capstone_env_delete ON public.course_capstone_project_environments FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE UNIQUE INDEX capstone_internal_unique ON public.course_capstone_project_environments(project_id,internal_environment) WHERE internal_environment IS NOT NULL;
CREATE UNIQUE INDEX capstone_external_unique ON public.course_capstone_project_environments(project_id,external_environment_id) WHERE external_environment_id IS NOT NULL;
CREATE INDEX capstone_env_course_idx ON public.course_capstone_project_environments(course_id);
CREATE INDEX capstone_env_external_idx ON public.course_capstone_project_environments(external_environment_id);
CREATE FUNCTION public.validate_capstone_project() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE criterion jsonb; total numeric:=0;
BEGIN
 IF TG_OP='UPDATE' AND NEW.course_id IS DISTINCT FROM OLD.course_id THEN RAISE EXCEPTION 'Project course cannot be changed' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.courses WHERE id=NEW.course_id AND course_type='employment' AND approval_status='approved') THEN RAISE EXCEPTION 'Capstone projects require an approved upskilling course' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(NEW.rubric) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Rubric must be a list' USING ERRCODE='23514'; END IF;
 FOR criterion IN SELECT value FROM jsonb_array_elements(NEW.rubric) LOOP
 IF jsonb_typeof(criterion) IS DISTINCT FROM 'object' OR coalesce(btrim(criterion->>'title'),'')='' OR coalesce(btrim(criterion->>'description'),'')='' OR jsonb_typeof(criterion->'weight') IS DISTINCT FROM 'number' THEN RAISE EXCEPTION 'Each criterion requires a title, guidelines and numeric weight' USING ERRCODE='23514'; END IF;
 IF (criterion->>'weight')::numeric <= 0 OR (criterion->>'weight')::numeric > 100 THEN RAISE EXCEPTION 'Criterion weights must be between 0 and 100' USING ERRCODE='23514'; END IF;
 total:=total+(criterion->>'weight')::numeric;
 END LOOP;
 IF (jsonb_array_length(NEW.rubric)>0 OR NEW.status='published') AND total<>100 THEN RAISE EXCEPTION 'Grading weights must total 100 percent' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_capstone BEFORE INSERT OR UPDATE ON public.course_capstone_projects FOR EACH ROW EXECUTE FUNCTION public.validate_capstone_project();
CREATE TRIGGER capstone_updated BEFORE UPDATE ON public.course_capstone_projects FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.validate_capstone_environment() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.internal_environment IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.internal_coding_environments WHERE course_id=NEW.course_id AND internal_coding_environments_enabled AND NEW.internal_environment=ANY(environments)) THEN RAISE EXCEPTION 'Internal environment is not currently approved for this course' USING ERRCODE='23514'; END IF;
 IF NEW.external_environment_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.external_coding_environments e JOIN public.courses c ON c.id=e.course_id WHERE e.id=NEW.external_environment_id AND e.course_id=NEW.course_id AND e.is_enabled AND c.external_coding_environments_enabled) THEN RAISE EXCEPTION 'External environment is not currently approved for this course' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER validate_capstone_env BEFORE INSERT OR UPDATE ON public.course_capstone_project_environments FOR EACH ROW EXECUTE FUNCTION public.validate_capstone_environment();
CREATE FUNCTION public.save_course_capstone(_course_id uuid, _project_id uuid, _project jsonb, _internal text[], _external uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE saved_id uuid;
BEGIN
 IF _project_id IS NULL THEN
 INSERT INTO public.course_capstone_projects(course_id,title,summary,description,difficulty,estimated_hours,rubric,deliverables,starter_repository_url,status)
 VALUES(_course_id,_project->>'title',nullif(_project->>'summary',''),_project->>'description',nullif(_project->>'difficulty',''),nullif(_project->>'estimated_hours','')::numeric,_project->'rubric',ARRAY(SELECT jsonb_array_elements_text(_project->'deliverables')),nullif(_project->>'starter_repository_url',''),_project->>'status') RETURNING id INTO saved_id;
 ELSE
 UPDATE public.course_capstone_projects SET title=_project->>'title',summary=nullif(_project->>'summary',''),description=_project->>'description',difficulty=nullif(_project->>'difficulty',''),estimated_hours=nullif(_project->>'estimated_hours','')::numeric,rubric=_project->'rubric',deliverables=ARRAY(SELECT jsonb_array_elements_text(_project->'deliverables')),starter_repository_url=nullif(_project->>'starter_repository_url',''),status=_project->>'status' WHERE id=_project_id AND course_id=_course_id RETURNING id INTO saved_id;
 IF saved_id IS NULL THEN RAISE EXCEPTION 'Project not found or access denied' USING ERRCODE='42501'; END IF;
 END IF;
 DELETE FROM public.course_capstone_project_environments WHERE project_id=saved_id;
 INSERT INTO public.course_capstone_project_environments(project_id,course_id,internal_environment) SELECT saved_id,_course_id,unnest(_internal);
 INSERT INTO public.course_capstone_project_environments(project_id,course_id,external_environment_id) SELECT saved_id,_course_id,unnest(_external);
 RETURN saved_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_course_capstone(uuid,uuid,jsonb,text[],uuid[]) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.save_course_capstone(uuid,uuid,jsonb,text[],uuid[]) TO authenticated,service_role;
REVOKE EXECUTE ON FUNCTION public.validate_capstone_project(),public.validate_capstone_environment() FROM public,anon;
GRANT EXECUTE ON FUNCTION public.validate_capstone_project(),public.validate_capstone_environment() TO authenticated,service_role;