ALTER TABLE public.learning_path_diagnostic_attempts
  ADD COLUMN round_order integer,
  ADD COLUMN behavioral_score numeric,
  ADD COLUMN overall_readiness text CHECK (overall_readiness IN ('beginner','developing','proficient','expert'));
UPDATE public.learning_path_diagnostic_attempts a SET round_order = d.round_order FROM public.learning_path_diagnostics d WHERE d.id = a.diagnostic_id;

ALTER TABLE public.learning_path_diagnostic_responses
  ADD COLUMN points numeric NOT NULL DEFAULT 0,
  ADD COLUMN time_spent_seconds integer,
  ADD COLUMN test_results jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.learning_path_diagnostic_access
  ADD COLUMN status text NOT NULL DEFAULT 'unlocked' CHECK (status IN ('locked','eligible','unlocked','revoked')),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
GRANT UPDATE ON public.learning_path_diagnostic_access TO authenticated;
CREATE POLICY lpdac_update ON public.learning_path_diagnostic_access FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid())))) WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))));

CREATE OR REPLACE FUNCTION public.can_student_start_round(_path_id uuid, _diagnostic_id uuid, _student_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1 FROM learning_path_diagnostics d
    WHERE d.id = _diagnostic_id AND d.learning_path_id = _path_id
      AND (_student_id = auth.uid() OR public.is_admin(auth.uid()) OR public.is_learning_path_owner(_path_id))
      AND NOT EXISTS (SELECT 1 FROM learning_path_diagnostic_attempts a WHERE a.diagnostic_id = d.id AND a.student_id = _student_id AND a.status = 'completed')
      AND (
        (d.round_order = 1 AND NOT EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = _student_id AND g.status = 'revoked'))
        OR EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = _student_id AND g.status = 'unlocked')
      ));
$$;

CREATE OR REPLACE FUNCTION public.set_learning_path_diagnostic_access(_path_id uuid, _diagnostic_id uuid, _student_ids uuid[], _status text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.is_learning_path_owner(_path_id)) THEN RAISE EXCEPTION 'Only admins or the pathway owner can change round access'; END IF;
  IF _status NOT IN ('locked','eligible','unlocked','revoked') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  IF NOT EXISTS (SELECT 1 FROM learning_path_diagnostics WHERE id = _diagnostic_id AND learning_path_id = _path_id) THEN RAISE EXCEPTION 'Round not in this pathway'; END IF;
  INSERT INTO learning_path_diagnostic_access (learning_path_id, diagnostic_id, student_id, granted_by, status)
  SELECT _path_id, _diagnostic_id, s, auth.uid(), _status FROM unnest(_student_ids) s
  ON CONFLICT (diagnostic_id, student_id) DO UPDATE SET status = EXCLUDED.status, granted_by = EXCLUDED.granted_by, updated_at = now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.unlock_learning_path_diagnostic_rounds(_path_id uuid, _diagnostic_id uuid, _student_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.set_learning_path_diagnostic_access(_path_id, _diagnostic_id, _student_ids, 'unlocked');
$$;
CREATE OR REPLACE FUNCTION public.suspend_learning_path_diagnostic_rounds(_path_id uuid, _diagnostic_id uuid, _student_ids uuid[])
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  SELECT public.set_learning_path_diagnostic_access(_path_id, _diagnostic_id, _student_ids, 'revoked');
$$;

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
        'access', COALESCE(g.status, CASE WHEN d.round_order = 1 THEN 'unlocked' ELSE 'locked' END),
        'unlocked', public.can_student_start_round(p.id, d.id, uid) OR a.status = 'completed'
      ) ORDER BY d.round_order), '[]'::jsonb)
      FROM learning_path_diagnostics d
      LEFT JOIN learning_path_diagnostic_attempts a ON a.diagnostic_id = d.id AND a.student_id = uid
      LEFT JOIN learning_path_diagnostic_access g ON g.diagnostic_id = d.id AND g.student_id = uid
      WHERE d.learning_path_id = p.id)) ORDER BY p.title)
    FROM learning_paths p
    WHERE public.is_employment_learning_path(p.id)
      AND EXISTS (SELECT 1 FROM learning_path_roster r WHERE r.learning_path_id = p.id AND r.email = em)
      AND EXISTS (SELECT 1 FROM learning_path_diagnostics d WHERE d.learning_path_id = p.id)
  ), '[]'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.start_path_diagnostic(_diagnostic_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); d learning_path_diagnostics; a learning_path_diagnostic_attempts;
BEGIN
  SELECT * INTO d FROM learning_path_diagnostics WHERE id = _diagnostic_id;
  IF d.id IS NULL OR uid IS NULL OR NOT public.is_path_roster_student(d.learning_path_id) THEN RAISE EXCEPTION 'You are not on this pathway''s roster'; END IF;
  IF NOT public.can_student_start_round(d.learning_path_id, d.id, uid) THEN RAISE EXCEPTION 'This round is not open for you yet'; END IF;
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE diagnostic_id = d.id AND student_id = uid;
  IF a.id IS NULL THEN
    INSERT INTO learning_path_diagnostic_attempts (learning_path_id, diagnostic_id, student_id, student_email, round_order)
    VALUES (d.learning_path_id, d.id, uid, lower(coalesce(auth.jwt()->>'email','')), d.round_order) RETURNING * INTO a;
  END IF;
  RETURN jsonb_build_object('attemptId', a.id, 'startedAt', a.started_at, 'tier', a.tier, 'order', d.round_order,
    'title', d.title, 'kind', d.kind, 'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'agentPrompt', d.agent_prompt,
    'standard', CASE WHEN d.kind = 'behavioral' THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, 'standard') END,
    'adaptive', CASE WHEN a.tier IS NULL THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, a.tier) END,
    'voiceQuestions', CASE WHEN d.kind = 'technical' THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'prompt', v.prompt, 'competency', v.competency) ORDER BY v.sort_order) FROM learning_path_diagnostic_voice_questions v WHERE v.diagnostic_id = d.id), '[]'::jsonb) END);
END $$;

CREATE OR REPLACE FUNCTION public.lpd_save_responses(_attempt uuid, _path uuid, _d uuid, _responses jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE q learning_path_diagnostic_questions; v jsonb; resp text; ok boolean; secs int;
BEGIN
  FOR q IN SELECT * FROM learning_path_diagnostic_questions WHERE diagnostic_id = _d AND _responses ? id::text LOOP
    v := _responses->q.id::text;
    IF jsonb_typeof(v) = 'object' THEN resp := v->>'answer'; secs := LEAST(GREATEST((v->>'seconds')::int, 0), 86400);
    ELSE resp := v #>> '{}'; secs := NULL; END IF;
    resp := left(coalesce(resp, ''), 20000);
    ok := public.lpd_is_correct(q, resp);
    INSERT INTO learning_path_diagnostic_responses (attempt_id, learning_path_id, question_id, difficulty, format, response, is_correct, points, time_spent_seconds)
    VALUES (_attempt, _path, q.id, q.difficulty, q.format, resp, ok, CASE WHEN ok THEN 1 ELSE 0 END, secs)
    ON CONFLICT (attempt_id, question_id) DO UPDATE SET response = EXCLUDED.response, is_correct = EXCLUDED.is_correct, points = EXCLUDED.points,
      time_spent_seconds = COALESCE(EXCLUDED.time_spent_seconds, learning_path_diagnostic_responses.time_spent_seconds);
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.lpd_save_responses(uuid, uuid, uuid, jsonb) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.submit_path_diagnostic(_attempt_id uuid, _responses jsonb, _voice jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a learning_path_diagnostic_attempts; g int; c int; pct numeric; nxt uuid;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  PERFORM public.lpd_save_responses(a.id, a.learning_path_id, a.diagnostic_id, COALESCE(_responses,'{}'::jsonb));
  SELECT count(*) FILTER (WHERE r.is_correct IS NOT NULL), count(*) FILTER (WHERE r.is_correct)
    INTO g, c FROM learning_path_diagnostic_responses r WHERE r.attempt_id = a.id;
  pct := CASE WHEN g > 0 THEN round(100.0 * c / g, 1) END;
  UPDATE learning_path_diagnostic_attempts SET status = 'completed', completed_at = now(), gradable_count = g, correct_count = c, technical_score = pct,
    overall_readiness = CASE WHEN pct IS NULL THEN NULL WHEN pct < 40 THEN 'beginner' WHEN pct < 60 THEN 'developing' WHEN pct < 80 THEN 'proficient' ELSE 'expert' END,
    voice_transcript = CASE WHEN jsonb_typeof(_voice) = 'array' THEN _voice ELSE '[]'::jsonb END
  WHERE id = a.id;
  -- Hold the student: next round becomes locked (pending review) until an admin/owner unlocks it.
  SELECT d2.id INTO nxt FROM learning_path_diagnostics d1 JOIN learning_path_diagnostics d2 ON d2.learning_path_id = d1.learning_path_id AND d2.round_order = d1.round_order + 1 WHERE d1.id = a.diagnostic_id;
  IF nxt IS NOT NULL THEN
    INSERT INTO learning_path_diagnostic_access (learning_path_id, diagnostic_id, student_id, status) VALUES (a.learning_path_id, nxt, a.student_id, 'locked')
    ON CONFLICT (diagnostic_id, student_id) DO NOTHING;
  END IF;
  RETURN jsonb_build_object('score', pct, 'gradable', g, 'correct', c);
END $$;

REVOKE EXECUTE ON FUNCTION public.can_student_start_round(uuid, uuid, uuid), public.set_learning_path_diagnostic_access(uuid, uuid, uuid[], text), public.unlock_learning_path_diagnostic_rounds(uuid, uuid, uuid[]), public.suspend_learning_path_diagnostic_rounds(uuid, uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_student_start_round(uuid, uuid, uuid), public.set_learning_path_diagnostic_access(uuid, uuid, uuid[], text), public.unlock_learning_path_diagnostic_rounds(uuid, uuid, uuid[]), public.suspend_learning_path_diagnostic_rounds(uuid, uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.student_path_diagnostics(), public.start_path_diagnostic(uuid), public.submit_path_diagnostic(uuid, jsonb, jsonb) TO authenticated;