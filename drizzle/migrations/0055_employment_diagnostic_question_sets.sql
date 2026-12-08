CREATE TABLE public.learning_path_diagnostic_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diagnostic_id uuid NOT NULL REFERENCES public.learning_path_diagnostics(id) ON DELETE CASCADE,
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  set_number integer NOT NULL,
  label text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (diagnostic_id, set_number)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_diagnostic_sets TO authenticated;
GRANT ALL ON public.learning_path_diagnostic_sets TO service_role;
ALTER TABLE public.learning_path_diagnostic_sets ENABLE ROW LEVEL SECURITY;
CREATE INDEX learning_path_diagnostic_sets_path_idx ON public.learning_path_diagnostic_sets (learning_path_id);
CREATE POLICY learning_path_diagnostic_sets_select ON public.learning_path_diagnostic_sets FOR SELECT TO authenticated
  USING ((select public.is_admin((select auth.uid()))) OR public.is_learning_path_owner(learning_path_id) OR public.is_learning_path_teacher(learning_path_id, (select auth.uid())));
CREATE POLICY learning_path_diagnostic_sets_insert ON public.learning_path_diagnostic_sets FOR INSERT TO authenticated
  WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, 'diagnostic'));
CREATE POLICY learning_path_diagnostic_sets_update ON public.learning_path_diagnostic_sets FOR UPDATE TO authenticated
  USING ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, 'diagnostic'))
  WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, 'diagnostic'));
CREATE POLICY learning_path_diagnostic_sets_delete ON public.learning_path_diagnostic_sets FOR DELETE TO authenticated
  USING ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, 'diagnostic'));

ALTER TABLE public.learning_path_diagnostics ADD COLUMN set_count integer NOT NULL DEFAULT 1;
ALTER TABLE public.learning_path_diagnostic_questions ADD COLUMN set_id uuid REFERENCES public.learning_path_diagnostic_sets(id) ON DELETE CASCADE;
ALTER TABLE public.learning_path_diagnostic_voice_questions ADD COLUMN set_id uuid REFERENCES public.learning_path_diagnostic_sets(id) ON DELETE CASCADE;
ALTER TABLE public.learning_path_diagnostic_attempts ADD COLUMN set_id uuid REFERENCES public.learning_path_diagnostic_sets(id) ON DELETE SET NULL;
CREATE INDEX lpd_questions_set_idx ON public.learning_path_diagnostic_questions (diagnostic_id, set_id);
CREATE INDEX lpd_voice_questions_set_idx ON public.learning_path_diagnostic_voice_questions (diagnostic_id, set_id);
CREATE INDEX lpd_attempts_set_idx ON public.learning_path_diagnostic_attempts (set_id);

-- Backfill: existing content becomes Set 1
INSERT INTO public.learning_path_diagnostic_sets (diagnostic_id, learning_path_id, set_number, label)
SELECT id, learning_path_id, 1, 'Set 1' FROM public.learning_path_diagnostics;
UPDATE public.learning_path_diagnostic_questions q SET set_id = s.id FROM public.learning_path_diagnostic_sets s WHERE s.diagnostic_id = q.diagnostic_id AND s.set_number = 1 AND q.set_id IS NULL;
UPDATE public.learning_path_diagnostic_voice_questions q SET set_id = s.id FROM public.learning_path_diagnostic_sets s WHERE s.diagnostic_id = q.diagnostic_id AND s.set_number = 1 AND q.set_id IS NULL;
UPDATE public.learning_path_diagnostic_attempts a SET set_id = s.id FROM public.learning_path_diagnostic_sets s WHERE s.diagnostic_id = a.diagnostic_id AND s.set_number = 1 AND a.set_id IS NULL;

-- Validation triggers
CREATE OR REPLACE FUNCTION public.lpd_set_count_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.set_count < 1 OR NEW.set_count > 20 THEN RAISE EXCEPTION 'Number of sets must be between 1 and 20'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lpd_set_count_guard BEFORE INSERT OR UPDATE OF set_count ON public.learning_path_diagnostics FOR EACH ROW EXECUTE FUNCTION public.lpd_set_count_guard();

CREATE OR REPLACE FUNCTION public.lpd_set_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s learning_path_diagnostic_sets;
BEGIN
  IF TG_TABLE_NAME = 'learning_path_diagnostic_sets' THEN
    IF NOT public.is_employment_learning_path(NEW.learning_path_id) THEN RAISE EXCEPTION 'Question sets are only available for Employment pathways'; END IF;
    IF NOT EXISTS (SELECT 1 FROM learning_path_diagnostics d WHERE d.id = NEW.diagnostic_id AND d.learning_path_id = NEW.learning_path_id) THEN
      RAISE EXCEPTION 'Set must belong to a diagnostic in the same pathway'; END IF;
    IF NEW.set_number < 1 OR NEW.set_number > 20 THEN RAISE EXCEPTION 'Set number must be between 1 and 20'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.set_id IS NULL THEN RETURN NEW; END IF;
  SELECT * INTO s FROM learning_path_diagnostic_sets WHERE id = NEW.set_id;
  IF s.id IS NULL OR s.diagnostic_id <> NEW.diagnostic_id THEN RAISE EXCEPTION 'Set does not belong to this diagnostic'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lpd_set_guard BEFORE INSERT OR UPDATE ON public.learning_path_diagnostic_sets FOR EACH ROW EXECUTE FUNCTION public.lpd_set_guard();
CREATE TRIGGER lpd_set_guard BEFORE INSERT OR UPDATE OF set_id, diagnostic_id ON public.learning_path_diagnostic_questions FOR EACH ROW EXECUTE FUNCTION public.lpd_set_guard();
CREATE TRIGGER lpd_set_guard BEFORE INSERT OR UPDATE OF set_id, diagnostic_id ON public.learning_path_diagnostic_voice_questions FOR EACH ROW EXECUTE FUNCTION public.lpd_set_guard();
CREATE TRIGGER lpd_set_guard BEFORE INSERT OR UPDATE OF set_id, diagnostic_id ON public.learning_path_diagnostic_attempts FOR EACH ROW EXECUTE FUNCTION public.lpd_set_guard();
REVOKE EXECUTE ON FUNCTION public.lpd_set_guard() FROM public, anon, authenticated;

-- Set-aware question fetch
CREATE OR REPLACE FUNCTION public.lpd_question_json(_d uuid, _tier text, _set uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'format', q.format, 'difficulty', q.difficulty, 'prompt', q.prompt, 'options', q.options) ORDER BY q.sort_order), '[]'::jsonb)
  FROM learning_path_diagnostic_questions q WHERE q.diagnostic_id = _d AND q.difficulty = _tier AND (_set IS NULL OR q.set_id = _set);
$function$;
REVOKE EXECUTE ON FUNCTION public.lpd_question_json(uuid, text, uuid) FROM public, anon;

CREATE OR REPLACE FUNCTION public.start_path_diagnostic(_diagnostic_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE uid uuid := auth.uid(); d learning_path_diagnostics; a learning_path_diagnostic_attempts; sid uuid;
BEGIN
  SELECT * INTO d FROM learning_path_diagnostics WHERE id = _diagnostic_id;
  IF d.id IS NULL OR uid IS NULL OR NOT public.is_path_roster_student(d.learning_path_id) THEN RAISE EXCEPTION 'You are not on this pathway''s roster'; END IF;
  IF NOT public.can_student_start_round(d.learning_path_id, d.id, uid) THEN RAISE EXCEPTION 'This round is not open for you yet'; END IF;
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE diagnostic_id = d.id AND student_id = uid;
  IF a.id IS NULL THEN
    -- Random set among those that have the questions this round needs; fall back to any set
    SELECT s.id INTO sid FROM learning_path_diagnostic_sets s
      WHERE s.diagnostic_id = d.id
        AND (d.kind = 'behavioral' OR EXISTS (SELECT 1 FROM learning_path_diagnostic_questions q WHERE q.set_id = s.id))
        AND (d.kind = 'technical' OR EXISTS (SELECT 1 FROM learning_path_diagnostic_voice_questions v WHERE v.set_id = s.id))
      ORDER BY random() LIMIT 1;
    IF sid IS NULL THEN SELECT s.id INTO sid FROM learning_path_diagnostic_sets s WHERE s.diagnostic_id = d.id ORDER BY s.set_number LIMIT 1; END IF;
    INSERT INTO learning_path_diagnostic_attempts (learning_path_id, diagnostic_id, student_id, student_email, round_order, set_id)
    VALUES (d.learning_path_id, d.id, uid, lower(coalesce(auth.jwt()->>'email','')), d.round_order, sid) RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('attemptId', a.id, 'startedAt', a.started_at, 'tier', a.tier, 'order', d.round_order,
    'title', d.title, 'kind', d.kind, 'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'agentPrompt', d.agent_prompt,
    'standard', CASE WHEN d.kind = 'behavioral' THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, 'standard', a.set_id) END,
    'adaptive', CASE WHEN a.tier IS NULL THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, a.tier, a.set_id) END,
    'voiceQuestions', CASE WHEN d.kind = 'technical' THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'prompt', v.prompt, 'competency', v.competency, 'timeLimitSeconds', v.time_limit_seconds) ORDER BY v.sort_order) FROM learning_path_diagnostic_voice_questions v WHERE v.diagnostic_id = d.id AND (a.set_id IS NULL OR v.set_id = a.set_id)), '[]'::jsonb) END);
END $function$;

CREATE OR REPLACE FUNCTION public.route_path_diagnostic(_attempt_id uuid, _responses jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE a learning_path_diagnostic_attempts; g int; c int; pct numeric; t text;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  IF a.tier IS NULL THEN
    PERFORM public.lpd_save_responses(a.id, a.learning_path_id, a.diagnostic_id, COALESCE(_responses,'{}'::jsonb));
    SELECT count(*) FILTER (WHERE q.format IN ('mcq','true_false') AND btrim(q.answer) <> ''),
           count(*) FILTER (WHERE r.is_correct)
      INTO g, c
      FROM learning_path_diagnostic_questions q
      LEFT JOIN learning_path_diagnostic_responses r ON r.question_id = q.id AND r.attempt_id = a.id
      WHERE q.diagnostic_id = a.diagnostic_id AND q.difficulty = 'standard' AND (a.set_id IS NULL OR q.set_id = a.set_id);
    pct := CASE WHEN g > 0 THEN round(100.0 * c / g, 1) END;
    t := CASE WHEN pct IS NULL THEN 'medium' WHEN pct < 50 THEN 'easy' WHEN pct < 80 THEN 'medium' ELSE 'hard' END;
    UPDATE learning_path_diagnostic_attempts SET tier = t, standard_score = pct WHERE id = a.id;
    a.tier := t;
  END IF;
  RETURN jsonb_build_object('tier', a.tier, 'adaptive', public.lpd_question_json(a.diagnostic_id, a.tier, a.set_id));
END $function$;

CREATE OR REPLACE FUNCTION public.save_employment_diagnostics(_path_id uuid, _rounds jsonb)
 RETURNS void LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE r jsonb; st jsonb; q jsonb; i int := 0; j int; k int; did uuid; sid uuid; sets jsonb; n int;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.can_edit_learning_path_step(_path_id, 'diagnostic')) THEN
    RAISE EXCEPTION 'Not allowed to edit diagnostics for this pathway';
  END IF;
  IF jsonb_typeof(_rounds) <> 'array' THEN RAISE EXCEPTION 'Rounds must be a list'; END IF;
  DELETE FROM learning_path_diagnostics WHERE learning_path_id = _path_id;
  FOR r IN SELECT * FROM jsonb_array_elements(_rounds) LOOP
    i := i + 1;
    -- Rounds without "sets" keep working: their questions become Set 1
    sets := CASE WHEN jsonb_typeof(r->'sets') = 'array' AND jsonb_array_length(r->'sets') > 0 THEN r->'sets'
      ELSE jsonb_build_array(jsonb_build_object('questions', COALESCE(r->'questions','[]'::jsonb), 'voiceQuestions', COALESCE(r->'voiceQuestions','[]'::jsonb))) END;
    n := GREATEST(jsonb_array_length(sets), COALESCE(NULLIF(r->>'setCount','')::int, 1));
    INSERT INTO learning_path_diagnostics (id, learning_path_id, round_order, title, kind, time_limit_minutes, question_count, format_mix, voice_minutes, agent_prompt, set_count)
    VALUES (COALESCE(NULLIF(r->>'id','')::uuid, gen_random_uuid()), _path_id, i, r->>'title', r->>'kind',
      (r->>'timeLimitMinutes')::int, (r->>'questionCount')::int, COALESCE(r->'formatMix', '{}'::jsonb), (r->>'voiceMinutes')::int, COALESCE(r->>'agentPrompt',''), n)
    RETURNING id INTO did;
    FOR k IN 1..n LOOP
      st := COALESCE(sets->(k-1), '{}'::jsonb);
      INSERT INTO learning_path_diagnostic_sets (id, diagnostic_id, learning_path_id, set_number, label)
      VALUES (COALESCE(NULLIF(st->>'id','')::uuid, gen_random_uuid()), did, _path_id, k, COALESCE(NULLIF(st->>'label',''), 'Set ' || k))
      RETURNING id INTO sid;
      j := 0;
      FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(st->'questions','[]'::jsonb)) LOOP
        j := j + 1;
        INSERT INTO learning_path_diagnostic_questions (
          id, diagnostic_id, learning_path_id, set_id, format, difficulty, prompt, options, answer, concept, module_id, sort_order,
          bloom_level, difficulty_estimate, expected_time_seconds
        ) VALUES (
          COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, sid, q->>'format', q->>'difficulty', q->>'prompt',
          COALESCE(q->'options','[]'::jsonb), COALESCE(q->>'answer',''), COALESCE(q->>'concept',''), NULLIF(q->>'moduleId','')::uuid, j,
          COALESCE(NULLIF(q->>'bloomLevel','')::int, 2),
          COALESCE(NULLIF(q->>'difficultyEstimate','')::numeric, 0.50),
          COALESCE(NULLIF(q->>'expectedTimeSeconds','')::int, 60)
        );
      END LOOP;
      j := 0;
      FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(st->'voiceQuestions','[]'::jsonb)) LOOP
        j := j + 1;
        INSERT INTO learning_path_diagnostic_voice_questions (id, diagnostic_id, learning_path_id, set_id, prompt, competency, criteria, sort_order, time_limit_seconds)
        VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, sid, q->>'prompt', COALESCE(q->>'competency',''), COALESCE(q->>'criteria',''), j,
          COALESCE(NULLIF(q->>'timeLimitSeconds','')::int, 120));
      END LOOP;
    END LOOP;
  END LOOP;
END $function$;