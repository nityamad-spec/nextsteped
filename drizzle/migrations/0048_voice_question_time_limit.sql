ALTER TABLE public.learning_path_diagnostic_voice_questions ADD COLUMN time_limit_seconds integer NOT NULL DEFAULT 120 CHECK (time_limit_seconds BETWEEN 15 AND 900);

CREATE OR REPLACE FUNCTION public.save_employment_diagnostics(_path_id uuid, _rounds jsonb)
 RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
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
      INSERT INTO learning_path_diagnostic_questions (id, diagnostic_id, learning_path_id, format, difficulty, prompt, options, answer, concept, module_id, sort_order)
      VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'format', q->>'difficulty', q->>'prompt',
        COALESCE(q->'options','[]'::jsonb), COALESCE(q->>'answer',''), COALESCE(q->>'concept',''), NULLIF(q->>'moduleId','')::uuid, j);
    END LOOP;
    j := 0;
    FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(r->'voiceQuestions','[]'::jsonb)) LOOP
      j := j + 1;
      INSERT INTO learning_path_diagnostic_voice_questions (id, diagnostic_id, learning_path_id, prompt, competency, criteria, sort_order, time_limit_seconds)
      VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'prompt', COALESCE(q->>'competency',''), COALESCE(q->>'criteria',''), j,
        COALESCE(NULLIF(q->>'timeLimitSeconds','')::int, 120));
    END LOOP;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.start_path_diagnostic(_diagnostic_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
    'voiceQuestions', CASE WHEN d.kind = 'technical' THEN '[]'::jsonb ELSE COALESCE((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'prompt', v.prompt, 'competency', v.competency, 'timeLimitSeconds', v.time_limit_seconds) ORDER BY v.sort_order) FROM learning_path_diagnostic_voice_questions v WHERE v.diagnostic_id = d.id), '[]'::jsonb) END);
END $function$;