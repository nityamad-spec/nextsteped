ALTER TABLE public.learning_paths ADD COLUMN requested_type_id uuid REFERENCES public.learning_path_types(id);
CREATE INDEX learning_paths_requested_type_id_idx ON public.learning_paths(requested_type_id);
COMMENT ON COLUMN public.learning_paths.requested_type_id IS 'Professor requested track; does not authorize setup. Admin confirmation assigns type_id.';
CREATE OR REPLACE FUNCTION public.learning_path_type_assignment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
  IF TG_OP='INSERT' THEN
   IF NEW.type_id IS NOT NULL THEN RAISE EXCEPTION 'Only an admin may assign a learning path type' USING ERRCODE='42501'; END IF;
   IF NEW.requested_type_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.learning_path_types WHERE id=NEW.requested_type_id AND is_active) THEN
    RAISE EXCEPTION 'Select an active learning path track for admin review' USING ERRCODE='23514';
   END IF;
   NEW.status := 'draft';
  ELSE
   IF NEW.type_id IS DISTINCT FROM OLD.type_id THEN RAISE EXCEPTION 'Only an admin may assign a learning path type' USING ERRCODE='42501'; END IF;
   IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN RAISE EXCEPTION 'Only an admin may reassign a learning path' USING ERRCODE='42501'; END IF;
   IF NEW.requested_type_id IS DISTINCT FROM OLD.requested_type_id AND (NEW.requested_type_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.learning_path_types WHERE id=NEW.requested_type_id AND is_active)) THEN
    RAISE EXCEPTION 'Select an active learning path track for admin review' USING ERRCODE='23514';
   END IF;
  END IF;
 END IF;
 IF NEW.status='published' AND NEW.type_id IS NULL THEN RAISE EXCEPTION 'Admin must assign a learning path type before publication' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DO $tests$
DECLARE owner_id uuid; admin_id uuid; requested uuid; confirmed uuid; fixture uuid; affected integer;
BEGIN
 SELECT id INTO owner_id FROM public.profiles WHERE role='teacher' LIMIT 1;
 SELECT id INTO admin_id FROM public.profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO requested FROM public.learning_path_types WHERE code='employment' AND is_active;
 SELECT id INTO confirmed FROM public.learning_path_types WHERE code='research' AND is_active;
 IF owner_id IS NULL OR admin_id IS NULL OR requested IS NULL OR confirmed IS NULL THEN RAISE EXCEPTION 'Missing request test fixtures'; END IF;
 BEGIN
  INSERT INTO public.teacher_nav_permissions(teacher_id,can_create_learning_paths) VALUES(owner_id,true) ON CONFLICT(teacher_id) DO UPDATE SET can_create_learning_paths=true;
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  BEGIN
   INSERT INTO public.learning_paths(name,created_by) VALUES('__rollback_missing_track',owner_id);
   RAISE EXCEPTION 'Missing requested track accepted'; EXCEPTION WHEN check_violation THEN NULL; END;
  INSERT INTO public.learning_paths(name,created_by,requested_type_id) VALUES('__rollback_requested_track',owner_id,requested) RETURNING id INTO fixture;
  IF NOT EXISTS(SELECT 1 FROM public.learning_paths WHERE id=fixture AND requested_type_id=requested AND type_id IS NULL AND status='draft') THEN RAISE EXCEPTION 'Request was not kept pending'; END IF;
  BEGIN
   UPDATE public.learning_paths SET type_id=requested WHERE id=fixture;
   RAISE EXCEPTION 'Professor self-confirmed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
   INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES(fixture,1,'Blocked');
   RAISE EXCEPTION 'Requested track unlocked setup'; EXCEPTION WHEN check_violation THEN NULL; END;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  UPDATE public.learning_paths SET type_id=confirmed WHERE id=fixture; GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>1 OR NOT EXISTS(SELECT 1 FROM public.learning_paths WHERE id=fixture AND requested_type_id=requested AND type_id=confirmed) THEN RAISE EXCEPTION 'Admin adjustment lost request'; END IF;
  EXECUTE 'RESET ROLE';
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  EXECUTE 'SET LOCAL ROLE authenticated';
  INSERT INTO public.learning_path_modules(learning_path_id,module_number,title) VALUES(fixture,1,'Unlocked');
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Rollback request fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $tests$;