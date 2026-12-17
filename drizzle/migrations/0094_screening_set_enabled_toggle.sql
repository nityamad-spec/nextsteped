CREATE OR REPLACE FUNCTION public.screening_sets_valid(value jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v_item jsonb; ids integer; v_enabled integer := 0;
BEGIN
 IF jsonb_typeof(value) IS DISTINCT FROM 'array' OR jsonb_array_length(value) NOT BETWEEN 1 AND 8 THEN RETURN false; END IF;
 FOR v_item IN SELECT * FROM jsonb_array_elements(value) LOOP
  IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_item->'id') IS DISTINCT FROM 'string'
     OR v_item->>'id' !~ '^set_[A-Za-z0-9_-]{1,40}$'
     OR jsonb_typeof(v_item->'label') IS DISTINCT FROM 'string'
     OR length(btrim(v_item->>'label')) NOT BETWEEN 1 AND 60 THEN RETURN false; END IF;
  -- Optional on/off flag; a missing flag means the set is on.
  IF v_item ? 'enabled' AND jsonb_typeof(v_item->'enabled') IS DISTINCT FROM 'boolean' THEN RETURN false; END IF;
  IF coalesce((v_item->>'enabled')::boolean, true) THEN v_enabled := v_enabled + 1; END IF;
 END LOOP;
 IF v_enabled < 1 THEN RETURN false; END IF;
 SELECT count(DISTINCT x.value->>'id') INTO ids FROM jsonb_array_elements(value) x;
 RETURN ids=jsonb_array_length(value);
END $$;

CREATE OR REPLACE FUNCTION public.screening_tests_publish_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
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
    NEW.ranking_criteria,NEW.window_start,NEW.window_end
  ) IS DISTINCT FROM ROW(
    OLD.title,OLD.description,OLD.instructions,OLD.duration_minutes,
    OLD.ranking_criteria,OLD.window_start,OLD.window_end
  ) THEN RAISE EXCEPTION 'Only draft screening test settings can be edited'; END IF;
 -- After publishing, sets may only change through set_screening_set_enabled (on/off flag only).
 IF OLD.status IS DISTINCT FROM 'draft' AND NEW.sets IS DISTINCT FROM OLD.sets
    AND NOT (OLD.status = 'published' AND current_setting('app.screening_set_toggle', true) = 'on') THEN
  RAISE EXCEPTION 'Only draft screening test settings can be edited';
 END IF;
 IF NEW.sets IS DISTINCT FROM OLD.sets AND EXISTS(
  SELECT 1 FROM public.screening_questions q JOIN public.screening_sections s ON s.id=q.section_id
  WHERE s.test_id=OLD.id AND NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(NEW.sets) x WHERE x.value->>'id'=q.set_id
  )
 ) THEN RAISE EXCEPTION 'Delete a set before removing it from the test'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.set_screening_set_enabled(_test_id uuid, _set_id text, _enabled boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sets jsonb; v_status text; v_next jsonb;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can manage screening sets'; END IF;
 IF _enabled IS NULL THEN RAISE EXCEPTION 'Choose whether the set is on or off'; END IF;
 SELECT status,sets INTO v_status,v_sets FROM screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS NULL THEN RAISE EXCEPTION 'Screening test not found'; END IF;
 IF v_status NOT IN ('draft','published') THEN RAISE EXCEPTION 'Sets cannot be changed on a closed screening test'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=_set_id) THEN RAISE EXCEPTION 'Set not found'; END IF;
 SELECT jsonb_agg(CASE WHEN x.value->>'id'=_set_id
   THEN CASE WHEN _enabled THEN x.value - 'enabled' ELSE jsonb_set(x.value,'{enabled}','false'::jsonb) END
   ELSE x.value END ORDER BY x.ord)
 INTO v_next FROM jsonb_array_elements(v_sets) WITH ORDINALITY x(value,ord);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_next) x WHERE coalesce((x.value->>'enabled')::boolean, true)) THEN
  RAISE EXCEPTION 'At least one set must stay on';
 END IF;
 PERFORM set_config('app.screening_set_toggle','on',true);
 UPDATE screening_tests SET sets=v_next WHERE id=_test_id;
 PERFORM set_config('app.screening_set_toggle','off',true);
END $$;

REVOKE ALL ON FUNCTION public.set_screening_set_enabled(uuid,text,boolean) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.set_screening_set_enabled(uuid,text,boolean) TO authenticated,service_role;