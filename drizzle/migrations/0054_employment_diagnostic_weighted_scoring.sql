ALTER TABLE public.learning_path_diagnostic_questions
  ADD COLUMN bloom_level integer NOT NULL DEFAULT 2 CHECK (bloom_level BETWEEN 1 AND 6),
  ADD COLUMN difficulty_estimate numeric(4,2) NOT NULL DEFAULT 0.50 CHECK (difficulty_estimate BETWEEN 0.10 AND 1.00),
  ADD COLUMN expected_time_seconds integer NOT NULL DEFAULT 60 CHECK (expected_time_seconds BETWEEN 5 AND 7200);

UPDATE public.learning_path_diagnostic_questions
SET difficulty_estimate = CASE difficulty WHEN 'easy' THEN 0.40 WHEN 'medium' THEN 0.70 WHEN 'hard' THEN 1.00 ELSE 0.50 END,
    bloom_level = CASE difficulty WHEN 'hard' THEN 4 WHEN 'medium' THEN 3 ELSE 2 END,
    expected_time_seconds = CASE format WHEN 'true_false' THEN 30 WHEN 'mcq' THEN 45 WHEN 'short_answer' THEN 120 WHEN 'coding' THEN 300 ELSE 60 END;

ALTER TABLE public.learning_path_diagnostic_attempts
  ADD COLUMN weighted_accuracy numeric CHECK (weighted_accuracy BETWEEN 0 AND 100),
  ADD COLUMN pace_adjustment numeric CHECK (pace_adjustment BETWEEN -5 AND 5),
  ADD COLUMN composite_score numeric CHECK (composite_score BETWEEN 0 AND 100),
  ADD COLUMN advisory_flags jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(advisory_flags) = 'array'),
  ADD COLUMN integrity_events jsonb NOT NULL DEFAULT '{"tabBlurs":0,"largePastes":0}'::jsonb CHECK (jsonb_typeof(integrity_events) = 'object'),
  ADD COLUMN score_breakdown jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(score_breakdown) = 'object'),
  ADD COLUMN scoring_version text,
  ADD COLUMN scored_at timestamptz;

ALTER TABLE public.learning_path_diagnostic_responses
  ADD COLUMN evaluation jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(evaluation) = 'object');

COMMENT ON COLUMN public.learning_path_diagnostic_attempts.advisory_flags IS 'Employment diagnostic review signals only; never an automatic rejection or access decision.';
COMMENT ON COLUMN public.learning_path_diagnostic_attempts.score_breakdown IS 'Within-format weighted accuracy, pace adjustments, voice rubric and composite calculation.';
COMMENT ON COLUMN public.learning_path_diagnostic_responses.evaluation IS 'AI rubric detail for short-answer, coding and voice evaluation; objective formats remain deterministic.';

CREATE OR REPLACE FUNCTION public.save_employment_diagnostics(_path_id uuid, _rounds jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb; q jsonb; i int := 0; j int; did uuid;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.can_edit_learning_path_step(_path_id, 'diagnostic')) THEN
    RAISE EXCEPTION 'Not allowed to edit diagnostics for this pathway';
  END IF;
  IF jsonb_typeof(_rounds) <> 'array' THEN RAISE EXCEPTION 'Rounds must be a list'; END IF;
  DELETE FROM learning_path_diagnostics WHERE learning_path_id = _path_id;
  FOR r IN SELECT * FROM jsonb_array_elements(_rounds) LOOP
    i := i + 1;
    INSERT INTO learning_path_diagnostics (id, learning_path_id, round_order, title, kind, time_limit_minutes, question_count, format_mix, voice_minutes, agent_prompt)
    VALUES (COALESCE(NULLIF(r->>'id','')::uuid, gen_random_uuid()), _path_id, i, r->>'title', r->>'kind',
      (r->>'timeLimitMinutes')::int, (r->>'questionCount')::int, COALESCE(r->'formatMix', '{}'::jsonb), (r->>'voiceMinutes')::int, COALESCE(r->>'agentPrompt',''))
    RETURNING id INTO did;
    j := 0;
    FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(r->'questions','[]'::jsonb)) LOOP
      j := j + 1;
      INSERT INTO learning_path_diagnostic_questions (
        id, diagnostic_id, learning_path_id, format, difficulty, prompt, options, answer, concept, module_id, sort_order,
        bloom_level, difficulty_estimate, expected_time_seconds
      ) VALUES (
        COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'format', q->>'difficulty', q->>'prompt',
        COALESCE(q->'options','[]'::jsonb), COALESCE(q->>'answer',''), COALESCE(q->>'concept',''), NULLIF(q->>'moduleId','')::uuid, j,
        COALESCE(NULLIF(q->>'bloomLevel','')::int, 2),
        COALESCE(NULLIF(q->>'difficultyEstimate','')::numeric, 0.50),
        COALESCE(NULLIF(q->>'expectedTimeSeconds','')::int, 60)
      );
    END LOOP;
    j := 0;
    FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(r->'voiceQuestions','[]'::jsonb)) LOOP
      j := j + 1;
      INSERT INTO learning_path_diagnostic_voice_questions (id, diagnostic_id, learning_path_id, prompt, competency, criteria, sort_order, time_limit_seconds)
      VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'prompt', COALESCE(q->>'competency',''), COALESCE(q->>'criteria',''), j,
        COALESCE(NULLIF(q->>'timeLimitSeconds','')::int, 120));
    END LOOP;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_employment_diagnostics(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_employment_diagnostics(uuid, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.student_path_diagnostics()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
END $$;
REVOKE EXECUTE ON FUNCTION public.student_path_diagnostics() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.student_path_diagnostics() TO authenticated;

-- Compatibility wrapper for clients still using the original three arguments.
CREATE OR REPLACE FUNCTION public.submit_path_diagnostic(_attempt_id uuid, _responses jsonb, _voice jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN public.submit_path_diagnostic(_attempt_id, _responses, _voice, '{}'::jsonb);
END $$;

CREATE OR REPLACE FUNCTION public.submit_path_diagnostic(_attempt_id uuid, _responses jsonb, _voice jsonb, _integrity jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a learning_path_diagnostic_attempts; g int; c int; nxt uuid;
BEGIN
  SELECT * INTO a FROM learning_path_diagnostic_attempts WHERE id = _attempt_id AND student_id = auth.uid() FOR UPDATE;
  IF a.id IS NULL OR a.status <> 'in_progress' THEN RAISE EXCEPTION 'Attempt not available'; END IF;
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
      'largePastes', LEAST(GREATEST(COALESCE(NULLIF(_integrity->>'largePastes','')::int, 0), 0), 10000)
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
END $$;

REVOKE EXECUTE ON FUNCTION public.submit_path_diagnostic(uuid, jsonb, jsonb), public.submit_path_diagnostic(uuid, jsonb, jsonb, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_path_diagnostic(uuid, jsonb, jsonb), public.submit_path_diagnostic(uuid, jsonb, jsonb, jsonb) TO authenticated;
