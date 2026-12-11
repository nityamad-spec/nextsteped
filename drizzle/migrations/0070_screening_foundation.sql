CREATE TABLE public.screening_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  description text,
  instructions text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','closed')),
  window_start timestamptz,
  window_end timestamptz,
  duration_minutes integer NOT NULL DEFAULT 60 CHECK (duration_minutes BETWEEN 5 AND 600),
  ranking_criteria jsonb NOT NULL DEFAULT '{"type":"percentile","top_percent":25}'::jsonb,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT screening_window_order CHECK (window_start IS NULL OR window_end IS NULL OR window_end > window_start),
  CONSTRAINT screening_ranking_shape CHECK (
    (ranking_criteria->>'type' = 'percentile' AND (ranking_criteria->>'top_percent')::numeric > 0 AND (ranking_criteria->>'top_percent')::numeric <= 100)
    OR (ranking_criteria->>'type' = 'top_n' AND (ranking_criteria->>'count')::int >= 1)
  )
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.screening_tests TO authenticated;
GRANT ALL ON public.screening_tests TO service_role;
ALTER TABLE public.screening_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage screening tests" ON public.screening_tests FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_tests_created_at_idx ON public.screening_tests (created_at DESC);

CREATE TABLE public.screening_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.screening_tests(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 1 AND 200),
  email text NOT NULL CHECK (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  candidate_ref text,
  tags text[] NOT NULL DEFAULT '{}',
  access_code_hash text,
  access_code_last4 text,
  code_issued_at timestamptz,
  code_used_at timestamptz,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','verified','in_progress','submitted','voided','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX screening_candidates_test_email_uq ON public.screening_candidates (test_id, lower(email));
CREATE UNIQUE INDEX screening_candidates_test_ref_uq ON public.screening_candidates (test_id, candidate_ref) WHERE candidate_ref IS NOT NULL;
CREATE INDEX screening_candidates_test_created_idx ON public.screening_candidates (test_id, created_at DESC);
GRANT SELECT, UPDATE, DELETE ON public.screening_candidates TO authenticated;
GRANT ALL ON public.screening_candidates TO service_role;
ALTER TABLE public.screening_candidates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read screening candidates" ON public.screening_candidates FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Admins update screening candidates" ON public.screening_candidates FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Admins delete screening candidates" ON public.screening_candidates FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));

-- Codes and their hashes may only change through the RPCs below.
CREATE OR REPLACE FUNCTION public.screening_candidates_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF current_setting('app.screening_code_write', true) IS DISTINCT FROM 'on' THEN
    IF NEW.access_code_hash IS DISTINCT FROM OLD.access_code_hash OR NEW.access_code_last4 IS DISTINCT FROM OLD.access_code_last4
       OR NEW.code_issued_at IS DISTINCT FROM OLD.code_issued_at OR NEW.test_id IS DISTINCT FROM OLD.test_id THEN
      RAISE EXCEPTION 'Access codes and test assignment can only change through screening functions';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER screening_candidates_guard BEFORE UPDATE ON public.screening_candidates FOR EACH ROW EXECUTE FUNCTION public.screening_candidates_guard();

CREATE OR REPLACE FUNCTION public.screening_touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;
CREATE TRIGGER screening_tests_touch BEFORE UPDATE ON public.screening_tests FOR EACH ROW EXECUTE FUNCTION public.screening_touch_updated_at();

CREATE OR REPLACE FUNCTION public.screening_hash_code(_test_id uuid, _code text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = public, extensions AS $$
  SELECT encode(extensions.digest(_test_id::text || ':' || upper(_code), 'sha256'), 'hex')
$$;
REVOKE EXECUTE ON FUNCTION public.screening_hash_code(uuid, text) FROM public, anon;

CREATE OR REPLACE FUNCTION public.screening_new_code() RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = public, extensions AS $$
DECLARE alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; b bytea := extensions.gen_random_bytes(10); r text := ''; i int;
BEGIN
  FOR i IN 0..9 LOOP r := r || substr(alphabet, (get_byte(b, i) % length(alphabet)) + 1, 1); END LOOP;
  RETURN r;
END $$;
REVOKE EXECUTE ON FUNCTION public.screening_new_code() FROM public, anon, authenticated;

-- Import roster rows: [{full_name,email,candidate_ref?,tags?:[]}]. Existing emails are updated (code kept).
-- Returns plaintext codes for newly created candidates only (shown once).
CREATE OR REPLACE FUNCTION public.import_screening_candidates(_test_id uuid, _rows jsonb)
RETURNS TABLE(candidate_id uuid, email text, full_name text, candidate_ref text, access_code text, created boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r jsonb; v_id uuid; v_code text; v_new boolean; v_email text; v_name text; v_ref text; v_tags text[];
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can import screening candidates'; END IF;
  IF NOT EXISTS (SELECT 1 FROM screening_tests WHERE id = _test_id) THEN RAISE EXCEPTION 'Screening test not found'; END IF;
  IF jsonb_typeof(_rows) <> 'array' OR jsonb_array_length(_rows) = 0 THEN RAISE EXCEPTION 'No rows to import'; END IF;
  IF jsonb_array_length(_rows) > 20000 THEN RAISE EXCEPTION 'Import at most 20000 rows at a time'; END IF;
  PERFORM set_config('app.screening_code_write', 'on', true);
  FOR r IN SELECT * FROM jsonb_array_elements(_rows) LOOP
    v_email := lower(btrim(r->>'email'));
    v_name := btrim(r->>'full_name');
    v_ref := nullif(btrim(coalesce(r->>'candidate_ref','')), '');
    v_tags := coalesce(ARRAY(SELECT btrim(t) FROM jsonb_array_elements_text(coalesce(r->'tags','[]'::jsonb)) t WHERE btrim(t) <> ''), '{}');
    SELECT c.id INTO v_id FROM screening_candidates c WHERE c.test_id = _test_id AND lower(c.email) = v_email;
    IF v_id IS NULL THEN
      v_code := screening_new_code();
      INSERT INTO screening_candidates (test_id, full_name, email, candidate_ref, tags, access_code_hash, access_code_last4, code_issued_at)
      VALUES (_test_id, v_name, v_email, v_ref, v_tags, screening_hash_code(_test_id, v_code), right(v_code, 4), now())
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
END $$;
REVOKE EXECUTE ON FUNCTION public.import_screening_candidates(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.import_screening_candidates(uuid, jsonb) TO authenticated;

-- Issue fresh codes (invalidates old ones). Returns plaintext once.
CREATE OR REPLACE FUNCTION public.regenerate_screening_codes(_test_id uuid, _candidate_ids uuid[])
RETURNS TABLE(candidate_id uuid, email text, full_name text, candidate_ref text, access_code text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE c record; v_code text;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can issue access codes'; END IF;
  PERFORM set_config('app.screening_code_write', 'on', true);
  FOR c IN SELECT s.id, s.email, s.full_name, s.candidate_ref FROM screening_candidates s
           WHERE s.test_id = _test_id AND s.id = ANY(_candidate_ids) AND s.code_used_at IS NULL LOOP
    v_code := screening_new_code();
    UPDATE screening_candidates SET access_code_hash = screening_hash_code(_test_id, v_code), access_code_last4 = right(v_code, 4), code_issued_at = now() WHERE id = c.id;
    candidate_id := c.id; email := c.email; full_name := c.full_name; candidate_ref := c.candidate_ref; access_code := v_code;
    RETURN NEXT;
  END LOOP;
  PERFORM set_config('app.screening_code_write', 'off', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.regenerate_screening_codes(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.regenerate_screening_codes(uuid, uuid[]) TO authenticated;