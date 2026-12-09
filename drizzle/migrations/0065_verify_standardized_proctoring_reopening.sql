-- All curriculum, enrollments, results and audit fixtures live inside a rollback-only subtransaction.
DO $tests$
DECLARE teacher uuid; student uuid; outsider uuid; c uuid; other_course uuid; exam text; n int; response jsonb; denied boolean;
BEGIN
 SELECT id INTO teacher FROM public.profiles WHERE role='teacher' ORDER BY id LIMIT 1;
 SELECT id INTO student FROM public.profiles WHERE role='student' ORDER BY id LIMIT 1;
 SELECT id INTO outsider FROM public.profiles WHERE role='teacher' AND id<>teacher ORDER BY id LIMIT 1;
 IF teacher IS NULL OR student IS NULL OR outsider IS NULL THEN RAISE EXCEPTION 'Required test identities unavailable'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub','',true);
  PERFORM set_config('request.jwt.claims','{}',true);
  INSERT INTO public.courses(teacher_id,name,term) VALUES(teacher,'__proctoring_verification','First Semester') RETURNING id INTO c;
  INSERT INTO public.courses(teacher_id,name,term) VALUES(teacher,'__proctoring_other','First Semester') RETURNING id INTO other_course;
  INSERT INTO public.enrollments(student_id,course_id) VALUES(student,c);
  exam:=gen_random_uuid()::text;
  INSERT INTO public.course_exams(id,course_id,label) VALUES(exam,c,'Verification exam');
  PERFORM set_config('request.jwt.claim.sub',student::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',student,'role','authenticated')::text,true);
  response:=public.record_academic_assessment_void(c,'diagnostic',NULL,'focus_lost');
  IF response->>'voidCount'<>'1' OR (response->>'locked')::boolean THEN RAISE EXCEPTION 'First void must allow retry'; END IF;
  BEGIN
  INSERT INTO public.diagnostic_results(student_id,course_id,score,total_questions,learner_level) VALUES(student,c,1,1,'beginner');
   RAISE EXCEPTION 'ROLLBACK_FIRST_SUBMISSION';
  EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'ROLLBACK_FIRST_SUBMISSION' THEN RAISE; END IF; END;
  response:=public.record_academic_assessment_void(c,'diagnostic',NULL,'fullscreen_exit');
  IF response->>'voidCount'<>'2' OR NOT (response->>'locked')::boolean THEN RAISE EXCEPTION 'Second void must lock'; END IF;
  denied:=false;
  BEGIN INSERT INTO public.diagnostic_results(student_id,course_id,score,total_questions,learner_level) VALUES(student,c,1,1,'beginner'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Locked diagnostic accepted submission'; END IF;
  PERFORM public.record_academic_assessment_void(c,'weekly_quiz','2','blur');
  PERFORM public.record_academic_assessment_void(c,'weekly_quiz','2','blur');
  denied:=false;
  BEGIN INSERT INTO public.assessment_results(student_id,course_id,mode,quiz_day,score,total_questions,correct_answers) VALUES(student,c,'daily_quiz',2,1,1,1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Locked quiz accepted submission'; END IF;
  INSERT INTO public.assessment_results(student_id,course_id,mode,quiz_day,score,total_questions,correct_answers) VALUES(student,c,'daily_quiz',3,1,1,1);
  INSERT INTO public.assessment_results(student_id,course_id,mode,score,total_questions,correct_answers) VALUES(student,c,'practice',1,1,1);
  PERFORM public.record_academic_assessment_void(c,'exam',exam,'blur');
  PERFORM public.record_academic_assessment_void(c,'exam',exam,'blur');
  denied:=false;
  BEGIN INSERT INTO public.assessment_results(student_id,course_id,mode,exam_id,score,total_questions,correct_answers) VALUES(student,c,'exam',exam,1,1,1); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Locked exam accepted submission'; END IF;
  denied:=false;
  BEGIN PERFORM public.record_academic_assessment_void(other_course,'diagnostic',NULL,'blur'); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unenrolled student recorded violation'; END IF;
  denied:=false;
  BEGIN PERFORM public.clear_academic_assessment_voids(c,ARRAY[student]); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Student reopened own test'; END IF;
  PERFORM set_config('request.jwt.claim.sub',outsider::text,true);
  denied:=false;
  BEGIN PERFORM public.clear_academic_assessment_voids(c,ARRAY[student]); EXCEPTION WHEN insufficient_privilege THEN denied:=true; END;
  IF NOT denied THEN RAISE EXCEPTION 'Unassigned teacher reopened test'; END IF;
  PERFORM set_config('request.jwt.claim.sub',teacher::text,true);
  n:=public.clear_academic_assessment_voids(c,ARRAY[student]);
  IF n<>6 THEN RAISE EXCEPTION 'Expected six cleared audit records, got %',n; END IF;
  IF EXISTS(SELECT 1 FROM public.assessment_attempt_voids WHERE course_id=c AND (cleared_at IS NULL OR cleared_by IS DISTINCT FROM teacher)) THEN RAISE EXCEPTION 'Reopen audit not stamped by server'; END IF;
  IF public.clear_academic_assessment_voids(c,ARRAY[student])<>0 THEN RAISE EXCEPTION 'Repeated reopen not idempotent'; END IF;
  PERFORM set_config('request.jwt.claim.sub',student::text,true);
  INSERT INTO public.diagnostic_results(student_id,course_id,score,total_questions,learner_level) VALUES(student,c,1,1,'beginner');
  INSERT INTO public.assessment_results(student_id,course_id,mode,quiz_day,score,total_questions,correct_answers) VALUES(student,c,'daily_quiz',2,1,1,1);
  IF has_table_privilege('authenticated','public.assessment_attempt_voids','UPDATE') OR has_table_privilege('authenticated','public.assessment_attempt_voids','DELETE') THEN RAISE EXCEPTION 'Direct audit mutation still allowed'; END IF;
  IF has_function_privilege('anon','public.clear_academic_assessment_voids(uuid,uuid[],uuid[])','EXECUTE') OR has_function_privilege('anon','public.clear_path_diagnostic_voids_bulk(uuid,uuid[])','EXECUTE') THEN RAISE EXCEPTION 'Anonymous reopening allowed'; END IF;
  RAISE EXCEPTION 'PROCTORING_CHECKS_PASSED';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM='PROCTORING_CHECKS_PASSED' THEN RAISE NOTICE 'Standardized reopening checks passed; all fixtures rolled back'; ELSE RAISE; END IF;
 END;
END $tests$;
