ALTER TABLE public.learning_path_diagnostics ADD COLUMN IF NOT EXISTS all_questions_added boolean NOT NULL DEFAULT false;
UPDATE public.learning_path_diagnostics SET all_questions_added = true WHERE all_questions_added = false;

CREATE OR REPLACE FUNCTION public.save_employment_diagnostics(_path_id uuid, _rounds jsonb)
 RETURNS void LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE r jsonb; st jsonb; q jsonb; i int := 0; j int; k int; did uuid; sid uuid; sets jsonb; n int;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.can_edit_learning_path_step(_path_id, 'diagnostic')) THEN
    RAISE EXCEPTION 'Not allowed to edit diagnostics for this pathway';
  END IF;
  IF jsonb_typeof(_rounds) <> 'array' THEN RAISE EXCEPTION 'Rounds must be a list'; END IF;
  DELETE FROM learning_path_diagnostics WHERE learning_path_id = _path_id;
  FOR r IN SELECT * FROM jsonb_array_elements(_rounds) LOOP
    i := i + 1;
    sets := CASE WHEN jsonb_typeof(r->'sets') = 'array' AND jsonb_array_length(r->'sets') > 0 THEN r->'sets'
      ELSE jsonb_build_array(jsonb_build_object('questions', COALESCE(r->'questions','[]'::jsonb), 'voiceQuestions', COALESCE(r->'voiceQuestions','[]'::jsonb))) END;
    n := GREATEST(jsonb_array_length(sets), COALESCE(NULLIF(r->>'setCount','')::int, 1));
    INSERT INTO learning_path_diagnostics (id, learning_path_id, round_order, title, kind, time_limit_minutes, question_count, format_mix, voice_minutes, agent_prompt, set_count,
      bolna_agent_id, bolna_role_title, bolna_welcome_message, all_questions_added)
    VALUES (COALESCE(NULLIF(r->>'id','')::uuid, gen_random_uuid()), _path_id, i, r->>'title', r->>'kind',
      (r->>'timeLimitMinutes')::int, (r->>'questionCount')::int, COALESCE(r->'formatMix', '{}'::jsonb), (r->>'voiceMinutes')::int, COALESCE(r->>'agentPrompt',''), n,
      NULLIF(btrim(COALESCE(r->>'bolnaAgentId','')), ''), left(COALESCE(r->>'bolnaRoleTitle',''), 200), left(COALESCE(r->>'bolnaWelcomeMessage',''), 1000),
      COALESCE((r->>'allQuestionsAdded')::boolean, false))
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