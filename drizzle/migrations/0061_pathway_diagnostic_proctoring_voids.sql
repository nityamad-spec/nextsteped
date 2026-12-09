CREATE TABLE public.learning_path_diagnostic_attempt_voids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  diagnostic_id uuid NOT NULL REFERENCES public.learning_path_diagnostics(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  attempt_id uuid REFERENCES public.learning_path_diagnostic_attempts(id) ON DELETE SET NULL,
  reason text NOT NULL DEFAULT 'focus_lost',
  created_at timestamptz NOT NULL DEFAULT now(),
  cleared_at timestamptz,
  cleared_by uuid
);
GRANT SELECT ON public.learning_path_diagnostic_attempt_voids TO authenticated;
GRANT ALL ON public.learning_path_diagnostic_attempt_voids TO service_role;
ALTER TABLE public.learning_path_diagnostic_attempt_voids ENABLE ROW LEVEL SECURITY;
CREATE INDEX lpdav_active_idx ON public.learning_path_diagnostic_attempt_voids (diagnostic_id, student_id) WHERE cleared_at IS NULL;
CREATE INDEX lpdav_path_idx ON public.learning_path_diagnostic_attempt_voids (learning_path_id);
CREATE INDEX lpdav_attempt_idx ON public.learning_path_diagnostic_attempt_voids (attempt_id);
CREATE INDEX lpdav_student_idx ON public.learning_path_diagnostic_attempt_voids (student_id);

CREATE POLICY "Students and pathway staff read proctoring voids" ON public.learning_path_diagnostic_attempt_voids
FOR SELECT TO authenticated USING (
  student_id = (select auth.uid())
  OR (select public.is_admin((select auth.uid())))
  OR public.is_learning_path_owner(learning_path_id)
  OR public.is_learning_path_teacher(learning_path_id, (select auth.uid()))
);

CREATE OR REPLACE FUNCTION public.lpd_active_void_count(_diagnostic_id uuid, _student_id uuid)
RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT count(*)::int FROM learning_path_diagnostic_attempt_voids
  WHERE diagnostic_id = _diagnostic_id AND student_id = _student_id AND cleared_at IS NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.lpd_active_void_count(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.lpd_active_void_count(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_student_start_round(_path_id uuid, _diagnostic_id uuid, _student_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM learning_path_diagnostics d
    WHERE d.id = _diagnostic_id AND d.learning_path_id = _path_id
      AND (_student_id = auth.uid() OR public.is_admin(auth.uid()) OR public.is_learning_path_owner(_path_id))
      AND NOT EXISTS (SELECT 1 FROM learning_path_diagnostic_attempts a WHERE a.diagnostic_id = d.id AND a.student_id = _student_id AND a.status = 'completed')
      AND public.lpd_active_void_count(d.id, _student_id) < 2
      AND (
        (d.round_order = 1 AND NOT EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = _student_id AND g.status = 'revoked'))
        OR EXISTS (SELECT 1 FROM learning_path_diagnostic_access g WHERE g.diagnostic_id = d.id AND g.student_id = _student_id AND g.status = 'unlocked')
      ));
$function$;

CREATE OR REPLACE FUNCTION public.start_path_diagnostic(_diagnostic_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); d learning_path_diagnostics; a learning_path_diagnostic_attempts; sid uuid;
BEGIN
  SELECT * INTO d FROM learning_path_diagnostics WHERE id = _diagnostic_id;
  IF d.id IS NULL OR uid IS NULL OR NOT public.is_path_roster_student(d.learning_path_id) THEN RAISE EXCEPTION 'You are not on this pathway''s roster'; END IF;
  IF public.lpd_active_void_count(d.id, uid) >= 2 THEN RAISE EXCEPTION 'This round is locked because of proctoring violations. Ask your instructor to reopen it.'; END IF;
  IF NOT public.can_student_start_round(d.learning_path_id, d.id, uid) THEN RAISE EXCEPTION 'This round is not open for you yet'; END IF;
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE diagnostic_id = d.id AND student_id = uid;
  IF a.id IS NULL THEN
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
    'voidCount', public.lpd_active_void_count(d.id, uid),
    'standard', CASE WHEN d.kind = 'behavioral' THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, 'standard', a.set_id) END,
    'adaptive', CASE WHEN a.tier IS NULL THEN '[]'::jsonb ELSE public.lpd_question_json(d.id, a.tier, a.set_id) END,
    'voiceQuestions', CASE WHEN d.kind = 'technical' THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'prompt', v.prompt, 'competency', v.competency, 'timeLimitSeconds', v.time_limit_seconds) ORDER BY v.sort_order) FROM learning_path_diagnostic_voice_questions v WHERE v.diagnostic_id = d.id AND (a.set_id IS NULL OR v.set_id = a.set_id)), '[]'::jsonb) END);
END $function$;

CREATE OR REPLACE FUNCTION public.route_path_diagnostic(_attempt_id uuid, _responses jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a learning_path_diagnostic_attempts; g int; c int; pct numeric; t text;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  IF public.lpd_active_void_count(a.diagnostic_id, a.student_id) >= 2 THEN RAISE EXCEPTION 'This round is locked because of proctoring violations. Ask your instructor to reopen it.'; END IF;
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

CREATE OR REPLACE FUNCTION public.submit_path_diagnostic(_attempt_id uuid, _responses jsonb, _voice jsonb, _integrity jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a learning_path_diagnostic_attempts; g int; c int; nxt uuid;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  IF public.lpd_active_void_count(a.diagnostic_id, a.student_id) >= 2 THEN RAISE EXCEPTION 'This round is locked because of proctoring violations. Ask your instructor to reopen it.'; END IF;
  PERFORM public.lpd_save_responses(a.id, a.learning_path_id, a.diagnostic_id, COALESCE(_responses,'{}'::jsonb));
  SELECT count(*) FILTER (WHERE r.is_correct IS NOT NULL), count(*) FILTER (WHERE r.is_correct)
    INTO g, c FROM learning_path_diagnostic_responses r WHERE r.attempt_id = a.id;
  UPDATE learning_path_diagnostic_attempts SET
    status = 'completed', completed_at = now(), gradable_count = g, correct_count = c,
    technical_score = NULL, behavioral_score = NULL, composite_score = NULL, overall_readiness = NULL,
    weighted_accuracy = NULL, pace_adjustment = NULL, advisory_flags = '[]'::jsonb,
    score_breakdown = '{}'::jsonb, scoring_version = NULL, scored_at = NULL,
    voice_transcript = CASE WHEN jsonb_typeof(_voice) = 'array' THEN _voice ELSE '[]'::jsonb END,
    integrity_events = jsonb_build_object(
      'tabBlurs', LEAST(GREATEST(COALESCE(NULLIF(_integrity->>'tabBlurs','')::int, 0), 0), 10000),
      'largePastes', LEAST(GREATEST(COALESCE(NULLIF(_integrity->>'largePastes','')::int, 0), 0), 10000),
      'voidedAttempts', public.lpd_active_void_count(a.diagnostic_id, a.student_id)
    )
  WHERE id = a.id;
  SELECT d2.id INTO nxt FROM learning_path_diagnostics d1
  JOIN learning_path_diagnostics d2 ON d2.learning_path_id = d1.learning_path_id AND d2.round_order = d1.round_order + 1
  WHERE d1.id = a.diagnostic_id;
  IF nxt IS NOT NULL THEN
    INSERT INTO learning_path_diagnostic_access (learning_path_id, diagnostic_id, student_id, status) VALUES (a.learning_path_id, nxt, a.student_id, 'locked')
    ON CONFLICT (diagnostic_id, student_id) DO NOTHING;
  END IF;
  RETURN jsonb_build_object('submitted', true, 'scoring', 'pending', 'gradable', g, 'correct', c);
END $function$;

-- Student voids their own in-progress attempt after the proctoring limit; the attempt restarts fresh.
CREATE OR REPLACE FUNCTION public.void_path_diagnostic_attempt(_attempt_id uuid, _reason text DEFAULT 'focus_lost')
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE a learning_path_diagnostic_attempts; n int;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
  INSERT INTO learning_path_diagnostic_attempt_voids (learning_path_id, diagnostic_id, student_id, attempt_id, reason)
  VALUES (a.learning_path_id, a.diagnostic_id, a.student_id, a.id, left(coalesce(nullif(btrim(_reason), ''), 'focus_lost'), 80));
  DELETE FROM learning_path_diagnostic_responses WHERE attempt_id = a.id;
  UPDATE learning_path_diagnostic_attempts SET started_at = now(), tier = NULL, standard_score = NULL WHERE id = a.id;
  n := public.lpd_active_void_count(a.diagnostic_id, a.student_id);
  RETURN jsonb_build_object('voidCount', n, 'locked', n >= 2);
END $function$;
REVOKE EXECUTE ON FUNCTION public.void_path_diagnostic_attempt(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.void_path_diagnostic_attempt(uuid, text) TO authenticated;

-- Admin, pathway owner, or a professor permitted on the Diagnostic step reopens a round.
CREATE OR REPLACE FUNCTION public.clear_path_diagnostic_voids(_diagnostic_id uuid, _student_id uuid)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE d learning_path_diagnostics; n int;
BEGIN
  SELECT * INTO d FROM learning_path_diagnostics WHERE id = _diagnostic_id;
  IF d.id IS NULL OR auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.is_learning_path_owner(d.learning_path_id) OR public.can_edit_learning_path_step(d.learning_path_id, 'diagnostic')) THEN
    RAISE EXCEPTION 'You do not have permission to reopen this round';
  END IF;
  UPDATE learning_path_diagnostic_attempt_voids SET cleared_at = now(), cleared_by = auth.uid()
  WHERE diagnostic_id = d.id AND student_id = _student_id AND cleared_at IS NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $function$;
REVOKE EXECUTE ON FUNCTION public.clear_path_diagnostic_voids(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.clear_path_diagnostic_voids(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.student_path_diagnostics()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); em text := lower(coalesce(auth.jwt()->>'email',''));
BEGIN
  IF uid IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('pathId', p.id, 'pathTitle', p.name, 'rounds', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', d.id, 'order', d.round_order, 'title', d.title, 'kind', d.kind,
        'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'questionCount', d.question_count,
        'status', COALESCE(a.status, 'not_started'), 'score', COALESCE(a.composite_score, a.technical_score),
        'technicalScore', a.technical_score, 'behavioralScore', a.behavioral_score, 'readiness', a.overall_readiness,
        'access', COALESCE(g.status, CASE WHEN d.round_order = 1 THEN 'unlocked' ELSE 'locked' END),
        'voidCount', public.lpd_active_void_count(d.id, uid),
        'proctoringLocked', public.lpd_active_void_count(d.id, uid) >= 2 AND COALESCE(a.status, '') <> 'completed',
        'unlocked', public.can_student_start_round(p.id, d.id, uid) OR a.status = 'completed'
      ) ORDER BY d.round_order), '[]'::jsonb)
      FROM learning_path_diagnostics d
      LEFT JOIN learning_path_diagnostic_attempts a ON a.diagnostic_id = d.id AND a.student_id = uid
      LEFT JOIN learning_path_diagnostic_access g ON g.diagnostic_id = d.id AND g.student_id = uid
      WHERE d.learning_path_id = p.id)) ORDER BY p.name)
    FROM learning_paths p
    WHERE public.is_employment_learning_path(p.id)
      AND EXISTS (SELECT 1 FROM learning_path_roster r WHERE r.learning_path_id = p.id AND r.email = em)
      AND EXISTS (SELECT 1 FROM learning_path_diagnostics d WHERE d.learning_path_id = p.id)
  ), '[]'::jsonb);
END $function$;