CREATE FUNCTION public.environment_config_safe(value jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE k text; v jsonb;
BEGIN
 IF jsonb_typeof(value)='object' THEN
 FOR k,v IN SELECT * FROM jsonb_each(value) LOOP
 IF lower(k) ~ '^(password|secret|api_key|apikey|access_token|refresh_token|token|authorization|client_secret|private_key|x-api-key)$' AND v <> 'null'::jsonb THEN RETURN false; END IF;
 IF NOT public.environment_config_safe(v) THEN RETURN false; END IF;
 END LOOP;
 ELSIF jsonb_typeof(value)='array' THEN
 FOR v IN SELECT * FROM jsonb_array_elements(value) LOOP IF NOT public.environment_config_safe(v) THEN RETURN false; END IF; END LOOP;
 END IF; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.environment_config_safe(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.environment_config_safe(jsonb) TO authenticated,service_role;
CREATE TABLE public.global_environment_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), title text NOT NULL CHECK(btrim(title)<>''), slug text UNIQUE NOT NULL CHECK(btrim(slug)<>''),
 category text NOT NULL CHECK(category IN ('internal','external')), description text,
 integration_config jsonb CHECK(integration_config IS NULL OR (jsonb_typeof(integration_config)='object' AND public.environment_config_safe(integration_config))),
 is_active boolean NOT NULL DEFAULT true, created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.global_environment_templates TO authenticated;
GRANT ALL ON public.global_environment_templates TO service_role;
REVOKE ALL ON public.global_environment_templates FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.global_environment_templates FROM authenticated;
ALTER TABLE public.global_environment_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY templates_admin ON public.global_environment_templates FOR ALL TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE TRIGGER templates_updated BEFORE UPDATE ON public.global_environment_templates FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
INSERT INTO public.global_environment_templates(title,slug,category) VALUES ('Judge0','judge0','internal'),('Serverless GPU','serverless-gpu','internal'),('Full Stack (CPU)','full-stack-cpu','external'),('ML (GPU)','ml-gpu','external'),('Full Stack + ML (CPU + GPU)','full-stack-ml-cpu-gpu','external');
CREATE TABLE public.configured_environments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), template_id uuid NOT NULL REFERENCES public.global_environment_templates(id) ON DELETE RESTRICT,
 course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE, learning_path_id uuid REFERENCES public.learning_paths(id) ON DELETE CASCADE, module_id uuid,
 custom_title text,custom_description text,is_enabled boolean NOT NULL DEFAULT true,position integer NOT NULL DEFAULT 1 CHECK(position>0),
 access_type text CHECK(access_type IN ('container','web_interface')), dockerfile_content text, container_port integer CHECK(container_port BETWEEN 1 AND 65535),
 resource_specs jsonb CHECK(resource_specs IS NULL OR (jsonb_typeof(resource_specs)='object' AND public.environment_config_safe(resource_specs))),
 env_vars jsonb CHECK(env_vars IS NULL OR (jsonb_typeof(env_vars)='object' AND public.environment_config_safe(env_vars))),
 launch_url text CHECK(launch_url IS NULL OR launch_url ~ '^https://[^/@]+'),auth_mode text CHECK(auth_mode IN ('none','sso','token')),
 max_execution_timeout_seconds integer CHECK(max_execution_timeout_seconds>0),idle_shutdown_minutes integer CHECK(idle_shutdown_minutes>0),
 config jsonb CHECK(config IS NULL OR (jsonb_typeof(config)='object' AND public.environment_config_safe(config))),
 created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((course_id IS NOT NULL AND learning_path_id IS NULL AND module_id IS NULL) OR (course_id IS NULL AND learning_path_id IS NOT NULL AND module_id IS NOT NULL)),
 FOREIGN KEY(learning_path_id,module_id) REFERENCES public.learning_path_modules(learning_path_id,id) ON DELETE CASCADE, UNIQUE(id,course_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.configured_environments TO authenticated;
GRANT ALL ON public.configured_environments TO service_role;
REVOKE ALL ON public.configured_environments FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.configured_environments FROM authenticated;
ALTER TABLE public.configured_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY configured_select ON public.configured_environments FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR (course_id IS NOT NULL AND (public.is_course_member(course_id,(select auth.uid())) OR public.is_active_enrollment(course_id,(select auth.uid())))) OR (learning_path_id IS NOT NULL AND public.is_learning_path_owner(learning_path_id)));
CREATE POLICY configured_insert ON public.configured_environments FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY configured_update ON public.configured_environments FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY configured_delete ON public.configured_environments FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX configured_course_template_idx ON public.configured_environments(course_id,template_id);
CREATE INDEX configured_module_template_idx ON public.configured_environments(learning_path_id,module_id,template_id);
CREATE INDEX configured_template_idx ON public.configured_environments(template_id);
CREATE FUNCTION public.validate_configured_environment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE kind text; active boolean;
BEGIN
 IF TG_OP='UPDATE' AND (NEW.template_id IS DISTINCT FROM OLD.template_id OR NEW.course_id IS DISTINCT FROM OLD.course_id OR NEW.learning_path_id IS DISTINCT FROM OLD.learning_path_id OR NEW.module_id IS DISTINCT FROM OLD.module_id) THEN RAISE EXCEPTION 'Environment template and scope cannot be changed' USING ERRCODE='23514'; END IF;
 SELECT category,is_active INTO kind,active FROM public.global_environment_templates WHERE id=NEW.template_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Template does not exist' USING ERRCODE='23503'; END IF;
 IF TG_OP='INSERT' AND NOT active THEN RAISE EXCEPTION 'Template is inactive' USING ERRCODE='23514'; END IF;
 IF kind='external' THEN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.template_id::text||coalesce(NEW.course_id::text,NEW.module_id::text),0));
 IF EXISTS(SELECT 1 FROM public.configured_environments WHERE template_id=NEW.template_id AND id<>NEW.id AND (course_id=NEW.course_id OR (learning_path_id=NEW.learning_path_id AND module_id=NEW.module_id))) THEN RAISE EXCEPTION 'Only one environment per external template is allowed for a course or module' USING ERRCODE='23505'; END IF;
 END IF; RETURN NEW;
END $$;
CREATE TRIGGER configured_validate BEFORE INSERT OR UPDATE ON public.configured_environments FOR EACH ROW EXECUTE FUNCTION public.validate_configured_environment();
CREATE TRIGGER configured_updated BEFORE UPDATE ON public.configured_environments FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE FUNCTION public.guard_template_category() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF NEW.category IS DISTINCT FROM OLD.category AND EXISTS(SELECT 1 FROM public.configured_environments WHERE template_id=OLD.id) THEN RAISE EXCEPTION 'Referenced template category cannot be changed' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
CREATE TRIGGER template_category_guard BEFORE UPDATE ON public.global_environment_templates FOR EACH ROW EXECUTE FUNCTION public.guard_template_category();
ALTER TABLE public.courses ADD COLUMN internal_coding_environments_enabled boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.guard_internal_environment_switch() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$ BEGIN
 IF ((TG_OP='INSERT' AND NEW.internal_coding_environments_enabled) OR (TG_OP='UPDATE' AND NEW.internal_coding_environments_enabled IS DISTINCT FROM OLD.internal_coding_environments_enabled)) AND NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can change internal environment access' USING ERRCODE='42501'; END IF; RETURN NEW; END $$;
CREATE TRIGGER internal_switch_guard BEFORE INSERT OR UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.guard_internal_environment_switch();
CREATE TABLE public.course_capstone_configured_environments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),project_id uuid NOT NULL,course_id uuid NOT NULL,environment_id uuid NOT NULL,
 FOREIGN KEY(project_id,course_id) REFERENCES public.course_capstone_projects(id,course_id) ON DELETE CASCADE,
 FOREIGN KEY(environment_id,course_id) REFERENCES public.configured_environments(id,course_id) ON DELETE RESTRICT, UNIQUE(project_id,environment_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_capstone_configured_environments TO authenticated;
GRANT ALL ON public.course_capstone_configured_environments TO service_role;
REVOKE ALL ON public.course_capstone_configured_environments FROM PUBLIC,anon;
REVOKE TRUNCATE,REFERENCES,TRIGGER ON public.course_capstone_configured_environments FROM authenticated;
ALTER TABLE public.course_capstone_configured_environments ENABLE ROW LEVEL SECURITY;
CREATE POLICY unified_capstone_select ON public.course_capstone_configured_environments FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.course_capstone_projects p WHERE p.id=project_id));
CREATE POLICY unified_capstone_write ON public.course_capstone_configured_environments FOR ALL TO authenticated USING((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid()))) WITH CHECK((select public.is_admin((select auth.uid()))) OR public.is_course_member(course_id,(select auth.uid())));
CREATE INDEX unified_capstone_env_idx ON public.course_capstone_configured_environments(environment_id,course_id);
CREATE FUNCTION public.validate_configured_capstone_binding() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.configured_environments e JOIN public.global_environment_templates t ON t.id=e.template_id JOIN public.courses c ON c.id=e.course_id WHERE e.id=NEW.environment_id AND e.course_id=NEW.course_id AND e.is_enabled AND t.is_active AND c.approval_status='approved' AND CASE WHEN t.category='internal' THEN c.internal_coding_environments_enabled ELSE c.external_coding_environments_enabled END) THEN RAISE EXCEPTION 'Environment is not currently approved for this course' USING ERRCODE='23514'; END IF; RETURN NEW; END $$;
CREATE TRIGGER unified_capstone_validate BEFORE INSERT OR UPDATE ON public.course_capstone_configured_environments FOR EACH ROW EXECUTE FUNCTION public.validate_configured_capstone_binding();
CREATE FUNCTION public.configured_environment_choices(_course_id uuid) RETURNS TABLE(id uuid,title text,category text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT e.id,coalesce(nullif(e.custom_title,''),t.title),t.category FROM public.configured_environments e JOIN public.global_environment_templates t ON t.id=e.template_id JOIN public.courses c ON c.id=e.course_id WHERE e.course_id=_course_id AND (public.is_admin(auth.uid()) OR public.is_course_member(_course_id,auth.uid()) OR public.is_active_enrollment(_course_id,auth.uid())) AND e.is_enabled AND t.is_active AND CASE WHEN t.category='internal' THEN c.internal_coding_environments_enabled ELSE c.external_coding_environments_enabled END ORDER BY e.position;
$$;
CREATE FUNCTION public.save_configured_capstone(_course_id uuid,_project_id uuid,_project jsonb,_environments uuid[]) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$ DECLARE saved_id uuid; BEGIN
 IF _project_id IS NULL THEN
 INSERT INTO public.course_capstone_projects(course_id,title,summary,description,difficulty,estimated_hours,rubric,deliverables,starter_repository_url,status)
 VALUES(_course_id,_project->>'title',nullif(_project->>'summary',''),_project->>'description',nullif(_project->>'difficulty',''),nullif(_project->>'estimated_hours','')::numeric,_project->'rubric',ARRAY(SELECT jsonb_array_elements_text(_project->'deliverables')),nullif(_project->>'starter_repository_url',''),_project->>'status') RETURNING id INTO saved_id;
 ELSE
 UPDATE public.course_capstone_projects SET title=_project->>'title',summary=nullif(_project->>'summary',''),description=_project->>'description',difficulty=nullif(_project->>'difficulty',''),estimated_hours=nullif(_project->>'estimated_hours','')::numeric,rubric=_project->'rubric',deliverables=ARRAY(SELECT jsonb_array_elements_text(_project->'deliverables')),starter_repository_url=nullif(_project->>'starter_repository_url',''),status=_project->>'status' WHERE id=_project_id AND course_id=_course_id RETURNING id INTO saved_id;
 IF saved_id IS NULL THEN RAISE EXCEPTION 'Project not found or access denied' USING ERRCODE='42501'; END IF; END IF;
 DELETE FROM public.course_capstone_configured_environments WHERE project_id=saved_id;
 INSERT INTO public.course_capstone_configured_environments(project_id,course_id,environment_id) SELECT saved_id,_course_id,unnest(_environments); RETURN saved_id;
END $$;
REVOKE ALL ON FUNCTION public.validate_configured_environment(), public.guard_template_category(),public.guard_internal_environment_switch(),public.validate_configured_capstone_binding(),public.configured_environment_choices(uuid),public.save_configured_capstone(uuid,uuid,jsonb,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.validate_configured_environment(),public.guard_template_category(),public.guard_internal_environment_switch(),public.validate_configured_capstone_binding(),public.configured_environment_choices(uuid),public.save_configured_capstone(uuid,uuid,jsonb,uuid[]) TO authenticated,service_role;
COMMENT ON TABLE public.internal_coding_environments IS 'DEPRECATED: use configured_environments and courses.internal_coding_environments_enabled. Existing rows retained for older app versions.';
COMMENT ON TABLE public.external_coding_environments IS 'DEPRECATED: use configured_environments with mandatory global template reference. Existing rows retained for older app versions.';
COMMENT ON TABLE public.course_capstone_project_environments IS 'DEPRECATED: use course_capstone_configured_environments. Legacy assignments are not copied into the new empty environment configuration.';