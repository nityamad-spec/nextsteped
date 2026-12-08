-- Rollback-only checks for Employment diagnostic question sets. Ends with a forced rollback.
DO $$
DECLARE
  path_id uuid;
  d1 uuid := gen_random_uuid(); d2 uuid := gen_random_uuid();
  s1 uuid; s2 uuid; other_set uuid; picks int;
BEGIN
  SELECT p.id INTO path_id FROM public.learning_paths p WHERE public.is_employment_learning_path(p.id) LIMIT 1;
  IF path_id IS NULL THEN RAISE EXCEPTION 'Needs an Employment pathway'; END IF;
  INSERT INTO public.learning_path_diagnostics(id, learning_path_id, round_order, title, kind, time_limit_minutes, question_count, voice_minutes, set_count)
  VALUES (d1, path_id, 901, 'Sets fixture A', 'technical', 30, 2, 10, 2),
         (d2, path_id, 902, 'Sets fixture B', 'technical', 30, 2, 10, 1);
  INSERT INTO public.learning_path_diagnostic_sets(diagnostic_id, learning_path_id, set_number) VALUES (d1, path_id, 1) RETURNING id INTO s1;
  INSERT INTO public.learning_path_diagnostic_sets(diagnostic_id, learning_path_id, set_number) VALUES (d1, path_id, 2) RETURNING id INTO s2;
  INSERT INTO public.learning_path_diagnostic_sets(diagnostic_id, learning_path_id, set_number) VALUES (d2, path_id, 1) RETURNING id INTO other_set;
  -- Rule: a question cannot point at another diagnostic's set
  BEGIN
    INSERT INTO public.learning_path_diagnostic_questions(diagnostic_id, learning_path_id, set_id, format, difficulty, prompt, sort_order)
    VALUES (d1, path_id, other_set, 'mcq', 'standard', 'x', 1);
    RAISE EXCEPTION 'Cross-diagnostic set accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Set does not belong to this diagnostic' THEN RAISE; END IF;
  END;
  -- Rule: set count limited to 1..20
  BEGIN
    UPDATE public.learning_path_diagnostics SET set_count = 21 WHERE id = d1;
    RAISE EXCEPTION 'Set count 21 accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Number of sets must be between 1 and 20' THEN RAISE; END IF;
  END;
  -- Rule: set-aware fetch returns only that set's questions
  INSERT INTO public.learning_path_diagnostic_questions(diagnostic_id, learning_path_id, set_id, format, difficulty, prompt, sort_order)
  VALUES (d1, path_id, s1, 'mcq', 'standard', 'set one', 1), (d1, path_id, s2, 'mcq', 'standard', 'set two', 1);
  INSERT INTO public.learning_path_diagnostic_voice_questions(diagnostic_id, learning_path_id, set_id, prompt, sort_order)
  VALUES (d1, path_id, s2, 'voice two', 1);
  IF public.lpd_question_json(d1, 'standard', s1)->0->>'prompt' <> 'set one'
     OR jsonb_array_length(public.lpd_question_json(d1, 'standard', s2)) <> 1 THEN
    RAISE EXCEPTION 'Set filter leaked questions';
  END IF;
  RAISE EXCEPTION 'ALL_CHECKS_PASSED';
END $$;
