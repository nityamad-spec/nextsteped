CREATE FUNCTION public.learning_path_type_assignment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
  IF TG_OP='INSERT' THEN
   IF NEW.type_id IS NOT NULL THEN RAISE EXCEPTION 'Only an admin may assign a learning path type' USING ERRCODE='42501'; END IF;
  ELSE
   IF NEW.type_id IS DISTINCT FROM OLD.type_id THEN RAISE EXCEPTION 'Only an admin may assign a learning path type' USING ERRCODE='42501'; END IF;
   IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'Only an admin may reassign a learning path' USING ERRCODE='42501'; END IF;
  END IF;
 END IF;
 IF NEW.status='published' AND NEW.type_id IS NULL THEN RAISE EXCEPTION 'Admin must assign a learning path type before publication' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.learning_path_type_assignment_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.learning_path_type_assignment_guard() TO service_role;
CREATE TRIGGER learning_paths_type_assignment_guard BEFORE INSERT OR UPDATE ON public.learning_paths FOR EACH ROW EXECUTE FUNCTION public.learning_path_type_assignment_guard();
CREATE FUNCTION public.learning_path_setup_type_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE assigned_type uuid;
BEGIN
 IF NEW.learning_path_id IS NULL THEN RETURN NEW; END IF;
 SELECT type_id INTO assigned_type FROM public.learning_paths WHERE id=NEW.learning_path_id FOR SHARE;
 IF assigned_type IS NULL THEN RAISE EXCEPTION 'Waiting for admin configuration: a learning path type is required before setup' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.learning_path_setup_type_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.learning_path_setup_type_guard() TO service_role;
DO $triggers$ DECLARE tbl text; BEGIN
 FOREACH tbl IN ARRAY ARRAY['learning_path_modules','learning_path_setup_progress','course_material_files','concepts','lesson_plan_weeks','rag_chunks'] LOOP
 EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.learning_path_setup_type_guard()',tbl || '_type_setup_guard',tbl);
 END LOOP;
END $triggers$;
COMMENT ON COLUMN public.learning_paths.type_id IS 'Assigned by admins before standalone path setup or publication. Does not alter linked course runtime settings.';
DO $tests$
DECLARE owner_id uuid; admin_id uuid; fixture uuid; kind uuid; mod_id uuid; changed integer;
BEGIN
 SELECT id INTO owner_id FROM public.profiles WHERE role='teacher' LIMIT 1;
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO kind FROM public.learning_path_types WHERE code='employment';
 IF owner_id IS NULL OR admin_id IS NULL OR kind IS NULL THEN RAISE EXCEPTION 'Missing role/type fixtures'; END IF;
 BEGIN
 PERFORM set_config('request.jwt.claim.sub','',true);
 INSERT INTO public.learning_paths(name,created_by) VALUES ('__rollback_type_gate',owner_id) RETURNING id INTO fixture;
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 BEGIN
 UPDATE public.learning_paths SET type_id=kind WHERE id=fixture;
 RAISE EXCEPTION 'Professor assigned type'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_paths(name,created_by,type_id) VALUES ('__rollback_self_assign',owner_id,kind);
 RAISE EXCEPTION 'Professor created typed path'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES (fixture,1,'Blocked');
 RAISE EXCEPTION 'Unassigned path setup accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.learning_path_setup_progress(learning_path_id,teacher_id,step_id) VALUES (fixture,owner_id,'metadata');
 RAISE EXCEPTION 'Unassigned progress accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 UPDATE public.learning_paths SET status='published' WHERE id=fixture;
 RAISE EXCEPTION 'Unassigned publication accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 UPDATE public.learning_paths SET type_id=kind WHERE id=fixture; GET DIAGNOSTICS changed=ROW_COUNT;
 IF changed<>1 THEN RAISE EXCEPTION 'Admin assignment denied'; END IF;
 EXECUTE 'RESET ROLE';
 PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
 EXECUTE 'SET LOCAL ROLE authenticated';
 INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES (fixture,1,'Unlocked') RETURNING id INTO mod_id;
 INSERT INTO public.lesson_plan_weeks(learning_path_id,module_id,unit_number,week_number,week_name,overview) VALUES (fixture,mod_id,1,1,'Unit 1','Test');
 BEGIN
 UPDATE public.learning_paths SET type_id=NULL WHERE id=fixture;
 RAISE EXCEPTION 'Professor cleared assigned type'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE 'RESET ROLE';
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='Rollback type gate fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $tests$;