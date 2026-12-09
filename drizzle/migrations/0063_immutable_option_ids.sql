CREATE OR REPLACE FUNCTION public.option_id_for(_options jsonb, _answer text, _format text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE ans text := lower(btrim(coalesce(_answer, ''))); i int;
BEGIN
  IF ans = '' THEN RETURN NULL; END IF;
  IF _format IN ('true_false','tf') THEN
    IF ans IN ('true','t') THEN RETURN 'opt_1'; END IF;
    IF ans IN ('false','f') THEN RETURN 'opt_2'; END IF;
    RETURN NULL;
  END IF;
  IF ans ~ '^opt_[0-9]+$' THEN RETURN ans; END IF;
  IF _options IS NULL OR jsonb_typeof(_options) <> 'array' THEN RETURN NULL; END IF;
  FOR i IN 0 .. jsonb_array_length(_options) - 1 LOOP
    IF lower(btrim(coalesce(CASE WHEN jsonb_typeof(_options->i) = 'object' THEN _options->i->>'text' ELSE _options->>i END, ''))) = ans THEN
      RETURN 'opt_' || (i + 1);
    END IF;
  END LOOP;
  IF ans ~ '^[a-h]$' AND ascii(ans) - 97 < jsonb_array_length(_options) THEN RETURN 'opt_' || (ascii(ans) - 96); END IF;
  RETURN NULL;
END $$;

ALTER TABLE public.assessment_questions ADD COLUMN correct_option_id text GENERATED ALWAYS AS (public.option_id_for(options, answer, coalesce(format, question_type))) STORED;
ALTER TABLE public.diagnostic_questions ADD COLUMN correct_option_id text GENERATED ALWAYS AS (public.option_id_for(options, answer, format)) STORED;
ALTER TABLE public.learning_path_diagnostic_questions ADD COLUMN correct_option_id text GENERATED ALWAYS AS (public.option_id_for(options, answer, format)) STORED;
COMMENT ON COLUMN public.assessment_questions.correct_option_id IS 'Positional immutable option ID (opt_1..) derived from options + answer; auto-assigned.';
COMMENT ON COLUMN public.diagnostic_questions.correct_option_id IS 'Positional immutable option ID (opt_1..) derived from options + answer; auto-assigned.';
COMMENT ON COLUMN public.learning_path_diagnostic_questions.correct_option_id IS 'Positional immutable option ID (opt_1..) derived from options + answer; auto-assigned.';

CREATE OR REPLACE FUNCTION public.lpd_option_text(_q public.learning_path_diagnostic_questions, _id text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN _id !~ '^opt_[0-9]+$' THEN NULL
    WHEN _q.format = 'true_false' THEN CASE _id WHEN 'opt_1' THEN 'True' WHEN 'opt_2' THEN 'False' END
    ELSE _q.options->>((substring(_id from 5))::int - 1) END
$$;

CREATE OR REPLACE FUNCTION public.lpd_is_correct(_q learning_path_diagnostic_questions, _resp text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $function$
DECLARE ans text := lower(btrim(_q.answer)); r text := lower(btrim(coalesce(_resp,'')));
BEGIN
  IF _q.format NOT IN ('mcq','true_false') OR ans = '' THEN RETURN NULL; END IF;
  IF r ~ '^opt_[0-9]+$' THEN RETURN _q.correct_option_id IS NOT NULL AND r = _q.correct_option_id; END IF;
  IF r = ans THEN RETURN true; END IF;
  IF _q.format = 'mcq' AND ans ~ '^[a-h]$' THEN
    RETURN r = lower(btrim(coalesce(_q.options->>(ascii(ans) - 97), '')));
  END IF;
  IF _q.format = 'true_false' THEN
    RETURN (ans IN ('t','true') AND r = 'true') OR (ans IN ('f','false') AND r = 'false');
  END IF;
  RETURN false;
END $function$;

CREATE OR REPLACE FUNCTION public.lpd_save_responses(_attempt uuid, _path uuid, _d uuid, _responses jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE q learning_path_diagnostic_questions; v jsonb; resp text; ok boolean; secs int;
BEGIN
  FOR q IN SELECT * FROM learning_path_diagnostic_questions WHERE diagnostic_id = _d AND _responses ? id::text LOOP
    v := _responses->q.id::text;
    IF jsonb_typeof(v) = 'object' THEN resp := v->>'answer'; secs := LEAST(GREATEST((v->>'seconds')::int, 0), 86400);
    ELSE resp := v #>> '{}'; secs := NULL; END IF;
    resp := left(coalesce(resp, ''), 20000);
    ok := public.lpd_is_correct(q, resp);
    -- Store readable option text for reviews; grading above used the immutable ID.
    IF q.format IN ('mcq','true_false') AND resp ~ '^opt_[0-9]+$' THEN resp := coalesce(public.lpd_option_text(q, resp), resp); END IF;
    INSERT INTO learning_path_diagnostic_responses (attempt_id, learning_path_id, question_id, difficulty, format, response, is_correct, points, time_spent_seconds)
    VALUES (_attempt, _path, q.id, q.difficulty, q.format, resp, ok, CASE WHEN ok THEN 1 ELSE 0 END, secs)
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET response = EXCLUDED.response, is_correct = EXCLUDED.is_correct, points = EXCLUDED.points,
      time_spent_seconds = COALESCE(EXCLUDED.time_spent_seconds, learning_path_diagnostic_responses.time_spent_seconds);
  END LOOP;
END $function$;
REVOKE EXECUTE ON FUNCTION public.lpd_save_responses(uuid, uuid, uuid, jsonb) FROM public, anon, authenticated;