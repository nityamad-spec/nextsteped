CREATE OR REPLACE FUNCTION public.screening_new_code(_test_id uuid)
RETURNS text LANGUAGE plpgsql SET search_path TO 'public', 'extensions' AS $$
DECLARE v text; n int := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('screening_code:' || _test_id::text));
  LOOP
    n := n + 1;
    v := (1000 + ((get_byte(extensions.gen_random_bytes(1),0) * 256 + get_byte(extensions.gen_random_bytes(1),0)) % 9000))::text;
    EXIT WHEN NOT EXISTS (SELECT 1 FROM screening_candidates WHERE test_id = _test_id AND access_code = v);
    IF n > 200 THEN
      SELECT s::text INTO v FROM generate_series(1000, 9999) s
       WHERE NOT EXISTS (SELECT 1 FROM screening_candidates c WHERE c.test_id = _test_id AND c.access_code = s::text)
       ORDER BY random() LIMIT 1;
      IF v IS NULL THEN RAISE EXCEPTION 'No unused 4-digit access codes left for this test (maximum 9000 candidates)'; END IF;
      EXIT;
    END IF;
  END LOOP;
  RETURN v;
END $$;
REVOKE ALL ON FUNCTION public.screening_new_code(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.import_screening_candidates(_test_id uuid, _rows jsonb)
 RETURNS TABLE(candidate_id uuid, email text, full_name text, candidate_ref text, access_code text, created boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r jsonb; v_id uuid; v_code text; v_new boolean; v_email text; v_name text; v_ref text; v_tags text[];
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can import screening candidates'; END IF;
  IF NOT EXISTS (SELECT 1 FROM screening_tests WHERE id = _test_id) THEN RAISE EXCEPTION 'Screening test not found'; END IF;
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN RAISE EXCEPTION 'No rows to import'; END IF;
  IF jsonb_array_length(_rows) > 9000 THEN RAISE EXCEPTION 'Import at most 9000 rows at a time'; END IF;
  PERFORM set_config('app.screening_code_write', 'on', true);
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    v_email := lower(btrim(r->>'email'));
    v_name := btrim(r->>'full_name');
    v_ref := nullif(btrim(coalesce(r->>'candidate_ref','')), '');
    v_tags := coalesce(ARRAY(SELECT btrim(t) FROM jsonb_array_elements_text(coalesce(r->'tags','[]'::jsonb)) t WHERE btrim(t) <> ''), '{}');
    SELECT c.id INTO v_id FROM screening_candidates c WHERE c.test_id = _test_id AND lower(c.email) = v_email;
    IF v_id IS NULL THEN
      v_code := screening_new_code(_test_id);
      INSERT INTO screening_candidates (test_id, full_name, email, candidate_ref, tags, access_code, access_code_hash, access_code_last4, code_issued_at)
      VALUES (_test_id, v_name, v_email, v_ref, v_tags, v_code, screening_hash_code(_test_id, v_code), right(v_code, 4), now())
      RETURNING id INTO v_id;
      v_new := true;
    ELSE
      UPDATE screening_candidates c SET full_name = v_name, candidate_ref = v_ref, tags = v_tags WHERE c.id = v_id;
      v_code := NULL; v_new := false;
    END IF;
    candidate_id := v_id; email := v_email; full_name := v_name; candidate_ref := v_ref; access_code := v_code; created := v_new;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('app.screening_code_write', 'off', true);
END $function$;

CREATE OR REPLACE FUNCTION public.regenerate_screening_codes(_test_id uuid, _candidate_ids uuid[])
 RETURNS TABLE(candidate_id uuid, email text, full_name text, candidate_ref text, access_code text)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE c record; v_code text;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can issue access codes'; END IF;
  PERFORM set_config('app.screening_code_write', 'on', true);
  FOR c IN SELECT s.id, s.email, s.full_name, s.candidate_ref FROM screening_candidates s
           WHERE s.test_id = _test_id AND s.id = ANY(_candidate_ids) AND s.code_used_at IS NULL LOOP
    v_code := screening_new_code(_test_id);
    UPDATE screening_candidates SET access_code = v_code, access_code_hash = screening_hash_code(_test_id, v_code), access_code_last4 = right(v_code, 4), code_issued_at = now() WHERE id = c.id;
    candidate_id := c.id; email := c.email; full_name := c.full_name; candidate_ref := c.candidate_ref; access_code := v_code;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('app.screening_code_write', 'off', true);
END $function$;