CREATE OR REPLACE FUNCTION public.screening_tests_publish_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.updated_at := now();
 IF TG_OP = 'INSERT' THEN NEW.status := 'draft'; RETURN NEW; END IF;
 IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
    AND current_setting('app.screening_publish', true) IS DISTINCT FROM 'on' THEN
  RAISE EXCEPTION 'Use validated publishing for screening tests';
 END IF;
 IF OLD.status IS DISTINCT FROM 'draft' AND NEW.status = 'draft'
    AND NOT (OLD.status = 'published' AND current_setting('app.screening_unpublish', true) = 'on') THEN
  RAISE EXCEPTION 'Published or closed screening tests cannot return to draft';
 END IF;
 IF OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed' THEN
  RAISE EXCEPTION 'A closed screening test cannot be reopened';
 END IF;
 IF OLD.status IS DISTINCT FROM 'draft' AND ROW(
    NEW.title,NEW.description,NEW.instructions,NEW.duration_minutes,
    NEW.ranking_criteria,NEW.window_start,NEW.window_end,NEW.sets
  ) IS DISTINCT FROM ROW(
    OLD.title,OLD.description,OLD.instructions,OLD.duration_minutes,
    OLD.ranking_criteria,OLD.window_start,OLD.window_end,OLD.sets
  ) THEN RAISE EXCEPTION 'Only draft screening test settings can be edited'; END IF;
 IF NEW.sets IS DISTINCT FROM OLD.sets AND EXISTS(
  SELECT 1 FROM public.screening_questions q JOIN public.screening_sections s ON s.id=q.section_id
  WHERE s.test_id=OLD.id AND NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(NEW.sets) x WHERE x.value->>'id'=q.set_id
  )
 ) THEN RAISE EXCEPTION 'Delete a set before removing it from the test'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.revert_screening_test_to_draft(_test_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_status text;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can unlock screening tests'; END IF;
 SELECT status INTO v_status FROM public.screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS NULL THEN RAISE EXCEPTION 'Screening test not found'; END IF;
 IF v_status <> 'published' THEN RAISE EXCEPTION 'Only a published screening test can return to draft'; END IF;
 IF EXISTS (SELECT 1 FROM public.screening_attempts WHERE test_id=_test_id) THEN
  RAISE EXCEPTION 'This test cannot be unlocked because candidates have already started it';
 END IF;
 PERFORM set_config('app.screening_unpublish','on',true);
 UPDATE public.screening_tests SET status='draft' WHERE id=_test_id;
 PERFORM set_config('app.screening_unpublish','off',true);
END $$;
REVOKE EXECUTE ON FUNCTION public.revert_screening_test_to_draft(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.revert_screening_test_to_draft(uuid) TO authenticated,service_role;