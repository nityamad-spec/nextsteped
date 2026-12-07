CREATE TABLE public.learning_path_diagnostic_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  diagnostic_id uuid NOT NULL REFERENCES public.learning_path_diagnostics(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  student_email text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','completed')),
  tier text CHECK (tier IN ('easy','medium','hard')),
  standard_score numeric,
  technical_score numeric,
  gradable_count integer NOT NULL DEFAULT 0,
  correct_count integer NOT NULL DEFAULT 0,
  voice_transcript jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (diagnostic_id, student_id)
);
CREATE TABLE public.learning_path_diagnostic_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.learning_path_diagnostic_attempts(id) ON DELETE CASCADE,
  learning_path_id uuid NOT NULL,
  question_id uuid REFERENCES public.learning_path_diagnostic_questions(id) ON DELETE SET NULL,
  difficulty text NOT NULL,
  format text NOT NULL,
  response text NOT NULL DEFAULT '',
  is_correct boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);
CREATE TABLE public.learning_path_diagnostic_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  diagnostic_id uuid NOT NULL REFERENCES public.learning_path_diagnostics(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  granted_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (diagnostic_id, student_id)
);
CREATE INDEX lpda_path_idx ON public.learning_path_diagnostic_attempts (learning_path_id);
CREATE INDEX lpdr_attempt_idx ON public.learning_path_diagnostic_responses (attempt_id);
CREATE INDEX lpdr_question_idx ON public.learning_path_diagnostic_responses (question_id);
CREATE INDEX lpdac_path_idx ON public.learning_path_diagnostic_access (learning_path_id);

GRANT SELECT ON public.learning_path_diagnostic_attempts, public.learning_path_diagnostic_responses TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.learning_path_diagnostic_access TO authenticated;
GRANT ALL ON public.learning_path_diagnostic_attempts, public.learning_path_diagnostic_responses, public.learning_path_diagnostic_access TO service_role;

ALTER TABLE public.learning_path_diagnostic_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_path_diagnostic_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_path_diagnostic_access ENABLE ROW LEVEL SECURITY;

CREATE POLICY lpda_select ON public.learning_path_diagnostic_attempts FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()) OR (SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_owner(learning_path_id) OR public.is_learning_path_teacher(learning_path_id, (SELECT auth.uid())));
CREATE POLICY lpdr_select ON public.learning_path_diagnostic_responses FOR SELECT TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_owner(learning_path_id) OR public.is_learning_path_teacher(learning_path_id, (SELECT auth.uid())));
CREATE POLICY lpdac_select ON public.learning_path_diagnostic_access FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()) OR (SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_owner(learning_path_id) OR public.is_learning_path_teacher(learning_path_id, (SELECT auth.uid())));
CREATE POLICY lpdac_insert ON public.learning_path_diagnostic_access FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))) AND EXISTS (SELECT 1 FROM public.learning_path_diagnostics d WHERE d.id = diagnostic_id AND d.learning_path_id = learning_path_diagnostic_access.learning_path_id));
CREATE POLICY lpdac_delete ON public.learning_path_diagnostic_access FOR DELETE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.is_path_roster_student(_path_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM learning_path_roster r WHERE r.learning_path_id = _path_id AND r.email = lower(coalesce(auth.jwt()->>'email','')));
$$;

-- Students' view of their pathway rounds and whether each is open.
CREATE OR REPLACE FUNCTION public.student_path_diagnostics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); em text := lower(coalesce(auth.jwt()->>'email',''));
BEGIN
  IF uid IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('pathId', p.id, 'pathTitle', p.title, 'rounds', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', d.id, 'order', d.round_order, 'title', d.title, 'kind', d.kind,
        'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'questionCount', d.question_count,
        'status', COALESCE(a.status, 'not_started'), 'score', a.technical_score,
        'unlocked', (d.round_order = 1 OR EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = uid))
      ) ORDER BY d.round_order), '[]'::jsonb)
      FROM learning_path_diagnostics d
      LEFT JOIN learning_path_diagnostic_attempts a ON a.diagnostic_id = d.id AND a.student_id = uid
      WHERE d.learning_path_id = p.id)) ORDER BY p.title)
    FROM learning_paths p
    WHERE public.is_employment_learning_path(p.id)
      AND EXISTS (SELECT 1 FROM learning_path_roster r WHERE r.learning_path_id = p.id AND r.email = em)
      AND EXISTS (SELECT 1 FROM learning_path_diagnostics d WHERE d.learning_path_id = p.id)
  ), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.lpd_question_json(_d uuid, _tier text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', q.id, 'format', q.format, 'difficulty', q.difficulty, 'prompt', q.prompt, 'options', q.options) ORDER BY q.sort_order), '[]'::jsonb)
  FROM learning_path_diagnostic_questions q WHERE q.diagnostic_id = _d AND q.difficulty = _tier;
$$;
REVOKE EXECUTE ON FUNCTION public.lpd_question_json(uuid, text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.lpd_is_correct(_q public.learning_path_diagnostic_questions, _resp text)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE ans text := lower(btrim(_q.answer)); r text := lower(btrim(coalesce(_resp,'')));
BEGIN
  IF _q.format NOT IN ('mcq','true_false') OR ans = '' THEN RETURN NULL; END IF;
  IF r = ans THEN RETURN true; END IF;
  IF _q.format = 'mcq' AND ans ~ '^[a-h]$' THEN
    RETURN r = lower(btrim(coalesce(_q.options->>(ascii(ans) - 97), '')));
  END IF;
  IF _q.format = 'true_false' THEN
    RETURN (ans IN ('t','true') AND r = 'true') OR (ans IN ('f','false') AND r = 'false');
  END IF;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION public.lpd_save_responses(_attempt uuid, _path uuid, _d uuid, _responses jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q learning_path_diagnostic_questions; resp text;
BEGIN
  FOR q IN SELECT * FROM learning_path_diagnostic_questions WHERE diagnostic_id = _d AND _responses ? id::text LOOP
    resp := left(coalesce(_responses->>q.id::text, ''), 20000);
    INSERT INTO learning_path_diagnostic_responses (attempt_id, learning_path_id, question_id, difficulty, format, response, is_correct)
    VALUES (_attempt, _path, q.id, q.difficulty, q.format, resp, public.lpd_is_correct(q, resp))
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET response = EXCLUDED.response, is_correct = EXCLUDED.is_correct;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.lpd_save_responses(uuid, uuid, uuid, jsonb) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.start_path_diagnostic(_diagnostic_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); d learning_path_diagnostics; a learning_path_diagnostic_attempts;
BEGIN
  SELECT * INTO d FROM learning_path_diagnostics WHERE id = _diagnostic_id;
  IF d.id IS NULL OR uid IS NULL OR NOT public.is_path_roster_student(d.learning_path_id) THEN RAISE EXCEPTION 'You are not on this pathway''s roster'; END IF;
  IF d.round_order > 1 AND NOT EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = uid) THEN
    RAISE EXCEPTION 'This round is not open for you yet';
  END IF;
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE diagnostic_id = d.id AND student_id = uid;
  IF a.status = 'completed' THEN RAISE EXCEPTION 'You have already completed this round'; END IF;
  IF a.id IS NULL THEN
    INSERT INTO learning_path_diagnostic_attempts (learning_path_id, diagnostic_id, student_id, student_email)
    VALUES (d.learning_path_id, d.id, uid, lower(coalesce(auth.jwt()->>'email',''))) RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('attemptId', a.id, 'startedAt', a.started_at, 'tier', a.tier,
    'title', d.title, 'kind', d.kind, 'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'agentPrompt', d.agent_prompt,
    'standard', CASE WHEN d.kind = 'behavioral' THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, 'standard') END,
    'adaptive', CASE WHEN a.tier IS NULL THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, a.tier) END,
    'voiceQuestions', CASE WHEN d.kind = 'technical' THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'prompt', v.prompt, 'competency', v.competency) ORDER BY v.sort_order) FROM learning_path_diagnostic_voice_questions v WHERE v.diagnostic_id = d.id), '[]'::jsonb) END);
END $$;

-- Grades the shared Standard block and routes to an Easy/Medium/Hard tier.
CREATE OR REPLACE FUNCTION public.route_path_diagnostic(_attempt_id uuid, _responses jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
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
      WHERE q.diagnostic_id = a.diagnostic_id AND q.difficulty = 'standard';
    pct := CASE WHEN g > 0 THEN round(100.0 * c / g, 1) END;
    t := CASE WHEN pct IS NULL THEN 'medium' WHEN pct < 50 THEN 'easy' WHEN pct < 80 THEN 'medium' ELSE 'hard' END;
    UPDATE learning_path_diagnostic_attempts SET tier = t, standard_score = pct WHERE id = a.id;
    a.tier := t;
  END IF;
  RETURN jsonb_build_object('tier', a.tier, 'adaptive', public.lpd_question_json(a.diagnostic_id, a.tier));
END $$;

CREATE OR REPLACE FUNCTION public.submit_path_diagnostic(_attempt_id uuid, _responses jsonb, _voice jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a learning_path_diagnostic_attempts; g int; c int; pct numeric;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  PERFORM public.lpd_save_responses(a.id, a.learning_path_id, a.diagnostic_id, COALESCE(_responses,'{}'::jsonb));
  SELECT count(*) FILTER (WHERE r.is_correct IS NOT NULL), count(*) FILTER (WHERE r.is_correct)
    INTO g, c FROM learning_path_diagnostic_responses r WHERE r.attempt_id = a.id;
  pct := CASE WHEN g > 0 THEN round(100.0 * c / g, 1) END;
  UPDATE learning_path_diagnostic_attempts SET status = 'completed', completed_at = now(), gradable_count = g, correct_count = c, technical_score = pct,
    voice_transcript = CASE WHEN jsonb_typeof(_voice) = 'array' THEN _voice ELSE '[]'::jsonb END
  WHERE id = a.id;
  RETURN jsonb_build_object('score', pct, 'gradable', g, 'correct', c);
END $$;

REVOKE EXECUTE ON FUNCTION public.student_path_diagnostics() FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.start_path_diagnostic(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.route_path_diagnostic(uuid, jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.submit_path_diagnostic(uuid, jsonb, jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.is_path_roster_student(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_path_diagnostics(), public.start_path_diagnostic(uuid), public.route_path_diagnostic(uuid, jsonb), public.submit_path_diagnostic(uuid, jsonb, jsonb), public.is_path_roster_student(uuid) TO authenticated;