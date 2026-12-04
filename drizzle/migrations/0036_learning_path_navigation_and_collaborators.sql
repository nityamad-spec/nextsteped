CREATE TABLE public.learning_path_collaborators (
 learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 teacher_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 role text NOT NULL DEFAULT 'collaborator' CHECK(role='collaborator'),
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(learning_path_id,teacher_id)
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.learning_path_collaborators TO authenticated;
GRANT ALL ON public.learning_path_collaborators TO service_role;
REVOKE ALL ON public.learning_path_collaborators FROM anon;
ALTER TABLE public.learning_path_collaborators ENABLE ROW LEVEL SECURITY;
CREATE INDEX learning_path_collaborators_teacher_idx ON public.learning_path_collaborators(teacher_id,learning_path_id);
CREATE FUNCTION public.is_learning_path_teacher(_path_id uuid,_user_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT EXISTS(SELECT 1 FROM public.learning_paths WHERE id=_path_id AND created_by=_user_id) OR EXISTS(SELECT 1 FROM public.learning_path_collaborators WHERE learning_path_id=_path_id AND teacher_id=_user_id);
$$;
REVOKE EXECUTE ON FUNCTION public.is_learning_path_teacher(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.is_learning_path_teacher(uuid,uuid) TO authenticated,service_role;
CREATE POLICY path_collaborators_select ON public.learning_path_collaborators FOR SELECT TO authenticated USING(teacher_id=(select auth.uid()) OR public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY path_collaborators_insert ON public.learning_path_collaborators FOR INSERT TO authenticated WITH CHECK(public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY path_collaborators_update ON public.learning_path_collaborators FOR UPDATE TO authenticated USING(public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid())))) WITH CHECK(public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY path_collaborators_delete ON public.learning_path_collaborators FOR DELETE TO authenticated USING(public.is_learning_path_owner(learning_path_id) OR (select public.is_admin((select auth.uid()))));
CREATE FUNCTION public.validate_learning_path_collaborator() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=NEW.teacher_id AND role='teacher') THEN RAISE EXCEPTION 'Collaborator must be a professor' USING ERRCODE='23514'; END IF;
 IF EXISTS(SELECT 1 FROM public.learning_paths WHERE id=NEW.learning_path_id AND created_by=NEW.teacher_id) THEN RAISE EXCEPTION 'The owner cannot also be a collaborator' USING ERRCODE='23514'; END IF;
 IF TG_OP='UPDATE' AND (NEW.teacher_id IS DISTINCT FROM OLD.teacher_id OR NEW.learning_path_id IS DISTINCT FROM OLD.learning_path_id) THEN RAISE EXCEPTION 'Remove and reassign collaborator membership instead' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_learning_path_collaborator() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_learning_path_collaborator() TO service_role;
CREATE TRIGGER validate_path_collaborator BEFORE INSERT OR UPDATE ON public.learning_path_collaborators FOR EACH ROW EXECUTE FUNCTION public.validate_learning_path_collaborator();
CREATE TABLE public.learning_path_navigation_rules (
 learning_path_id uuid PRIMARY KEY REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 enabled_sections text[] NOT NULL DEFAULT '{}', owner_allowed_sections text[] NOT NULL DEFAULT '{}', collaborator_allowed_sections text[] NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.learning_path_navigation_rules TO authenticated;
GRANT ALL ON public.learning_path_navigation_rules TO service_role;
REVOKE ALL ON public.learning_path_navigation_rules FROM anon;
ALTER TABLE public.learning_path_navigation_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY path_navigation_select ON public.learning_path_navigation_rules FOR SELECT TO authenticated USING(public.is_learning_path_teacher(learning_path_id,(select auth.uid())) OR (select public.is_admin((select auth.uid()))));
CREATE POLICY path_navigation_insert ON public.learning_path_navigation_rules FOR INSERT TO authenticated WITH CHECK((select public.is_admin((select auth.uid()))));
CREATE POLICY path_navigation_update ON public.learning_path_navigation_rules FOR UPDATE TO authenticated USING((select public.is_admin((select auth.uid())))) WITH CHECK((select public.is_admin((select auth.uid()))));
CREATE POLICY path_navigation_delete ON public.learning_path_navigation_rules FOR DELETE TO authenticated USING((select public.is_admin((select auth.uid()))));
CREATE FUNCTION public.validate_learning_path_navigation() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE key text;
BEGIN
 FOREACH key IN ARRAY NEW.enabled_sections || NEW.owner_allowed_sections || NEW.collaborator_allowed_sections LOOP
 IF key IS NULL OR (key NOT IN ('setup','assistant','content','analytics','support') AND NOT EXISTS(SELECT 1 FROM public.learning_path_type_steps WHERE 'step:'||step_key=key)) THEN RAISE EXCEPTION 'Unknown learning path navigation section' USING ERRCODE='23514'; END IF;
 END LOOP;
 NEW.updated_at:=now(); RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.validate_learning_path_navigation() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validate_learning_path_navigation() TO service_role;
CREATE TRIGGER validate_path_navigation BEFORE INSERT OR UPDATE ON public.learning_path_navigation_rules FOR EACH ROW EXECUTE FUNCTION public.validate_learning_path_navigation();
CREATE FUNCTION public.can_access_learning_path_section(_path_id uuid,_section text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE owner_id uuid; assigned_type uuid; rules public.learning_path_navigation_rules; uid uuid := (select auth.uid());
BEGIN
 IF uid IS NULL THEN RETURN false; END IF;
 IF public.is_admin(uid) THEN RETURN true; END IF;
 SELECT created_by,type_id INTO owner_id,assigned_type FROM public.learning_paths WHERE id=_path_id;
 IF owner_id IS NULL OR NOT public.is_learning_path_teacher(_path_id,uid) THEN RETURN false; END IF;
 IF _section NOT IN ('setup','assistant','content','analytics','support') AND NOT EXISTS(SELECT 1 FROM public.learning_path_type_steps WHERE type_id=assigned_type AND 'step:'||step_key=_section) THEN RETURN false; END IF;
 SELECT * INTO rules FROM public.learning_path_navigation_rules WHERE learning_path_id=_path_id;
 IF NOT FOUND THEN RETURN true; END IF;
 RETURN _section=ANY(rules.enabled_sections) AND _section=ANY(CASE WHEN owner_id=uid THEN rules.owner_allowed_sections ELSE rules.collaborator_allowed_sections END);
END $$;
REVOKE EXECUTE ON FUNCTION public.can_access_learning_path_section(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_access_learning_path_section(uuid,text) TO authenticated,service_role;
CREATE FUNCTION public.can_edit_learning_path_step(_path_id uuid,_step text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.can_access_learning_path_section(_path_id,'setup') AND public.can_access_learning_path_section(_path_id,'step:'||_step);
$$;
REVOKE EXECUTE ON FUNCTION public.can_edit_learning_path_step(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_edit_learning_path_step(uuid,text) TO authenticated,service_role;
DO $policies$
DECLARE p record; expr text; check_expr text; replacement text;
BEGIN
 FOR p IN SELECT * FROM pg_policies WHERE schemaname='public' AND tablename IN ('learning_paths','learning_path_modules','learning_path_setup_progress','concepts','course_material_files','lesson_plan_weeks','rag_chunks','external_coding_environments') LOOP
 expr:=p.qual; check_expr:=p.with_check;
 IF p.cmd='SELECT' AND p.tablename IN ('learning_paths','learning_path_modules','lesson_plan_weeks','concepts','course_material_files','rag_chunks','external_coding_environments') THEN
 expr:='('||expr||') OR public.is_learning_path_teacher('||CASE WHEN p.tablename='learning_paths' THEN 'id' ELSE 'learning_path_id' END||',(select auth.uid()))';
 ELSIF p.cmd IN ('INSERT','UPDATE','DELETE') AND p.tablename IN ('learning_path_modules','lesson_plan_weeks','concepts','course_material_files','learning_path_setup_progress') THEN
 replacement:=CASE WHEN p.tablename IN ('learning_path_modules','lesson_plan_weeks') THEN 'public.can_edit_learning_path_step(learning_path_id,''modules_and_units'')' WHEN p.tablename='learning_path_setup_progress' THEN 'public.can_edit_learning_path_step(learning_path_id,step_id)' ELSE 'public.can_edit_learning_path_step(learning_path_id,''lesson_plan'')' END;
 expr:=replace(expr,'is_learning_path_owner(learning_path_id)',replacement);
 check_expr:=replace(check_expr,'is_learning_path_owner(learning_path_id)',replacement);
 ELSE CONTINUE;
 END IF;
 EXECUTE format('ALTER POLICY %I ON public.%I %s %s',p.policyname,p.tablename,CASE WHEN expr IS NOT NULL THEN 'USING ('||expr||')' ELSE '' END,CASE WHEN check_expr IS NOT NULL THEN 'WITH CHECK ('||check_expr||')' ELSE '' END);
 END LOOP;
END $policies$;
COMMENT ON TABLE public.learning_path_navigation_rules IS 'Standalone path portal and type-defined step access, independent of course_navigation_rules. Missing rows preserve assigned-teacher defaults.';
DO $tests$
DECLARE owner_id uuid; collaborator uuid; admin_id uuid; kind uuid; fixture uuid; module_uuid uuid; count_rows integer;
BEGIN
 SELECT id INTO owner_id FROM public.profiles WHERE role='teacher' ORDER BY id LIMIT 1;
 SELECT id INTO collaborator FROM public.profiles WHERE role='teacher' AND id<>owner_id ORDER BY id LIMIT 1;
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO kind FROM public.learning_path_types WHERE code='employment';
 IF owner_id IS NULL OR collaborator IS NULL OR admin_id IS NULL THEN RAISE EXCEPTION 'Missing role fixtures'; END IF;
 BEGIN
 PERFORM set_config('request.jwt.claim.sub','',true);
 INSERT INTO public.learning_paths(name,created_by,type_id,requested_type_id) VALUES('__rollback_path_navigation',owner_id,kind,kind) RETURNING id INTO fixture;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 INSERT INTO public.learning_path_collaborators(learning_path_id,teacher_id) VALUES(fixture,collaborator);
 BEGIN
 INSERT INTO public.learning_path_collaborators(learning_path_id,teacher_id) VALUES(fixture,owner_id);
 RAISE EXCEPTION 'Owner also collaborator'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_navigation_rules(learning_path_id) VALUES(fixture);
 RAISE EXCEPTION 'Owner changed admin access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 INSERT INTO public.learning_path_navigation_rules(learning_path_id,enabled_sections,owner_allowed_sections,collaborator_allowed_sections) VALUES(fixture,ARRAY['setup','step:modules_and_units','support'],ARRAY['setup','step:modules_and_units'],ARRAY['setup','step:modules_and_units']);
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',collaborator::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 SELECT count(*) INTO count_rows FROM public.learning_paths WHERE id=fixture;
 IF count_rows<>1 THEN RAISE EXCEPTION 'Assigned collaborator cannot read path'; END IF;
 IF public.can_access_learning_path_section(fixture,'support') THEN RAISE EXCEPTION 'Master switch bypassed role permission'; END IF;
 INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES(fixture,1,'Allowed') RETURNING id INTO module_uuid;
 INSERT INTO public.lesson_plan_weeks(learning_path_id,module_id,unit_number,week_number,week_name,overview) VALUES(fixture,module_uuid,1,1,'Allowed unit','');
 BEGIN
 INSERT INTO public.learning_path_collaborators(learning_path_id,teacher_id) VALUES(fixture,owner_id);
 RAISE EXCEPTION 'Collaborator managed assignments'; EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 UPDATE public.learning_path_navigation_rules SET enabled_sections=ARRAY['setup'] WHERE learning_path_id=fixture;
 PERFORM set_config('request.jwt.claim.sub',collaborator::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 IF public.can_edit_learning_path_step(fixture,'modules_and_units') THEN RAISE EXCEPTION 'Disabled step accessible'; END IF;
 BEGIN
 INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES(fixture,2,'Forbidden');
 RAISE EXCEPTION 'Disabled step API write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 UPDATE public.learning_path_navigation_rules SET enabled_sections=ARRAY['step:modules_and_units'] WHERE learning_path_id=fixture;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 IF public.can_edit_learning_path_step(fixture,'modules_and_units') THEN RAISE EXCEPTION 'Setup parent bypassed'; END IF;
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 DELETE FROM public.learning_path_collaborators WHERE learning_path_id=fixture AND teacher_id=collaborator;
 PERFORM set_config('request.jwt.claim.sub',collaborator::text,true);
 IF public.can_access_learning_path_section(fixture,'setup') THEN RAISE EXCEPTION 'Removed collaborator retained access'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback path navigation fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $tests$;