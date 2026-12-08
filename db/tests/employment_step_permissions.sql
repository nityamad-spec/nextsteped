-- Rollback-only end-to-end checks: professors saving Employment Diagnostic and Academic Profile steps.
DO $tests$
DECLARE owner_id uuid; collab uuid; outsider uuid; admin_id uuid; emp uuid; acad uuid; p_emp uuid; p_acad uuid; n int; ok boolean;
  payload jsonb := '[{"title":"Round 1","kind":"technical","timeLimitMinutes":30,"questionCount":2,"voiceMinutes":5,"setCount":2,
    "sets":[{"questions":[{"format":"mcq","difficulty":"standard","prompt":"Set 1 Q","options":["a","b"],"answer":"a","bloomLevel":3,"difficultyEstimate":0.7,"expectedTimeSeconds":90}]},
            {"questions":[{"format":"mcq","difficulty":"standard","prompt":"Set 2 Q","options":["a","b"],"answer":"b"}]}]}]';
BEGIN
 SELECT id INTO owner_id FROM profiles WHERE role='teacher' ORDER BY id LIMIT 1;
 SELECT id INTO collab FROM profiles WHERE role='teacher' ORDER BY id OFFSET 1 LIMIT 1;
 SELECT id INTO outsider FROM profiles WHERE role='teacher' ORDER BY id OFFSET 2 LIMIT 1;
 SELECT id INTO admin_id FROM profiles WHERE role='admin' LIMIT 1;
 SELECT id INTO emp FROM learning_path_types WHERE code='employment';
 SELECT id INTO acad FROM learning_path_types WHERE code='academic_specialization';
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  INSERT INTO learning_paths(name,created_by,type_id,requested_type_id) VALUES('__e2e_emp',owner_id,emp,emp) RETURNING id INTO p_emp;
  INSERT INTO learning_paths(name,created_by,type_id,requested_type_id) VALUES('__e2e_acad',owner_id,acad,acad) RETURNING id INTO p_acad;
  INSERT INTO learning_path_collaborators(learning_path_id,teacher_id) VALUES(p_emp,collab);
  EXECUTE 'SET LOCAL ROLE authenticated';
  -- 1. Owner saves diagnostics with two question sets
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  IF NOT can_edit_learning_path_step(p_emp,'diagnostic') OR NOT can_edit_learning_path_step(p_emp,'academic_profile') THEN RAISE EXCEPTION 'E2E-1 owner lacks step access'; END IF;
  PERFORM save_employment_diagnostics(p_emp,payload);
  SELECT count(*) INTO n FROM learning_path_diagnostic_sets WHERE learning_path_id=p_emp; IF n<>2 THEN RAISE EXCEPTION 'E2E-1 expected 2 sets, got %',n; END IF;
  SELECT count(*) INTO n FROM learning_path_diagnostic_questions WHERE learning_path_id=p_emp; IF n<>2 THEN RAISE EXCEPTION 'E2E-1 expected 2 questions, got %',n; END IF;
  SELECT count(*) INTO n FROM learning_path_diagnostic_questions WHERE learning_path_id=p_emp AND bloom_level=3 AND difficulty_estimate=0.70 AND expected_time_seconds=90; IF n<>1 THEN RAISE EXCEPTION 'E2E-1 scoring fields not saved'; END IF;
  -- 2. Owner saves Academic Profile settings
  INSERT INTO learning_path_academic_profile_settings(learning_path_id,instructions) VALUES(p_emp,'e2e');
  -- 3. Re-save replaces (no duplicates)
  PERFORM save_employment_diagnostics(p_emp,payload);
  SELECT count(*) INTO n FROM learning_path_diagnostics WHERE learning_path_id=p_emp; IF n<>1 THEN RAISE EXCEPTION 'E2E-3 resave duplicated rounds: %',n; END IF;
  -- 4. Collaborator can save
  PERFORM set_config('request.jwt.claim.sub',collab::text,true);
  PERFORM save_employment_diagnostics(p_emp,payload);
  -- 5. Unassigned professor is blocked
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  ok:=false; BEGIN PERFORM save_employment_diagnostics(p_emp,payload); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'E2E-5 outsider saved diagnostics'; END IF;
  -- 6. Admin turns Diagnostic off for collaborators: collaborator blocked, owner still allowed
  PERFORM set_config('request.jwt.claim.sub',admin_id::text,true);
  INSERT INTO learning_path_navigation_rules(learning_path_id,enabled_sections,owner_allowed_sections,collaborator_allowed_sections)
   VALUES(p_emp,ARRAY['setup','step:diagnostic','step:academic_profile'],ARRAY['setup','step:diagnostic','step:academic_profile'],ARRAY['setup']);
  PERFORM set_config('request.jwt.claim.sub',collab::text,true);
  ok:=false; BEGIN PERFORM save_employment_diagnostics(p_emp,payload); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'E2E-6 disabled collaborator saved'; END IF;
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  PERFORM save_employment_diagnostics(p_emp,payload);
  -- 7. Non-Employment pathway rejects Employment data
  ok:=false; BEGIN PERFORM save_employment_diagnostics(p_acad,payload); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'E2E-7 diagnostics saved on Academic Specialization'; END IF;
  ok:=false; BEGIN INSERT INTO learning_path_academic_profile_settings(learning_path_id) VALUES(p_acad); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'E2E-7 academic profile saved on Academic Specialization'; END IF;
  -- 8. Academic Specialization keeps its Diagnostic placeholder step
  IF NOT EXISTS(SELECT 1 FROM learning_path_type_steps WHERE type_id=acad AND step_key='diagnostic') THEN RAISE EXCEPTION 'E2E-8 placeholder missing'; END IF;
  EXECUTE 'RESET ROLE';
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
END $tests$;
