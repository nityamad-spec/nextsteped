-- Rollback-only checks: server-side proctoring voids and professor reopen for pathway diagnostics.
DO $tests$
DECLARE owner_id uuid; outsider uuid; stu uuid; em text; emp uuid; p uuid; d uuid; att jsonb; res jsonb; ok boolean; n int;
BEGIN
 SELECT id INTO owner_id FROM profiles WHERE role='teacher' ORDER BY id LIMIT 1;
 SELECT id INTO outsider FROM profiles WHERE role='teacher' ORDER BY id OFFSET 2 LIMIT 1;
 SELECT id, lower(email) INTO stu, em FROM profiles WHERE role='student' AND email IS NOT NULL ORDER BY id LIMIT 1;
 SELECT id INTO emp FROM learning_path_types WHERE code='employment';
 BEGIN
  INSERT INTO learning_paths(name,created_by,type_id,requested_type_id) VALUES('__e2e_voids',owner_id,emp,emp) RETURNING id INTO p;
  INSERT INTO learning_path_roster(learning_path_id,email) VALUES(p,em);
  INSERT INTO learning_path_diagnostics(learning_path_id,round_order,title,kind) VALUES(p,1,'R1','technical') RETURNING id INTO d;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',stu,'email',em,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',stu::text,true);
  -- 1. First void restarts the attempt
  att := start_path_diagnostic(d);
  res := void_path_diagnostic_attempt((att->>'attemptId')::uuid,'focus_lost');
  IF (res->>'voidCount')::int<>1 OR (res->>'locked')::boolean THEN RAISE EXCEPTION 'V1 first void wrong: %',res; END IF;
  att := start_path_diagnostic(d);  -- restart allowed
  -- 2. Second void locks
  res := void_path_diagnostic_attempt((att->>'attemptId')::uuid,'focus_lost');
  IF NOT (res->>'locked')::boolean THEN RAISE EXCEPTION 'V2 second void did not lock: %',res; END IF;
  ok:=false; BEGIN PERFORM start_path_diagnostic(d); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'V3 locked round could be started'; END IF;
  ok:=false; BEGIN PERFORM submit_path_diagnostic((att->>'attemptId')::uuid,'{}'::jsonb,'[]'::jsonb,'{}'::jsonb); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'V4 locked round could be submitted'; END IF;
  -- 3. Student cannot clear own lock; unassigned professor cannot either
  ok:=false; BEGIN PERFORM clear_path_diagnostic_voids(d,stu); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'V5 student cleared own lock'; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  ok:=false; BEGIN PERFORM clear_path_diagnostic_voids(d,stu); EXCEPTION WHEN OTHERS THEN ok:=true; END;
  IF NOT ok THEN RAISE EXCEPTION 'V6 outsider reopened round'; END IF;
  -- 4. Owner reopens; student can start again
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',owner_id::text,true);
  n := clear_path_diagnostic_voids(d,stu); IF n<>2 THEN RAISE EXCEPTION 'V7 expected 2 cleared, got %',n; END IF;
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',stu,'email',em,'role','authenticated')::text,true);
  PERFORM set_config('request.jwt.claim.sub',stu::text,true);
  PERFORM start_path_diagnostic(d);
  RAISE EXCEPTION 'ALL_PASSED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='ALL_PASSED' THEN RAISE NOTICE 'pathway proctoring voids: all checks passed'; ELSE RAISE; END IF;
 END;
END $tests$;
