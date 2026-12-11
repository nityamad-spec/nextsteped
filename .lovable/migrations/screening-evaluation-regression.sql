-- Rollback-only fixtures: all created records disappear inside the exception subtransaction.
DO $$
DECLARE admin uuid; t uuid; s uuid; q uuid; c uuid; a uuid; e uuid; ids uuid[]:=ARRAY[]::uuid[]; i integer; v numeric; n integer;
BEGIN
 SELECT id INTO admin FROM public.profiles WHERE role='admin' LIMIT 1;
 IF admin IS NULL THEN RAISE EXCEPTION 'An admin is required for screening regression verification'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  INSERT INTO public.screening_tests(title,ranking_criteria) VALUES('__screening_regression',jsonb_build_object('type','top_n','count',1)) RETURNING id INTO t;
  INSERT INTO public.screening_sections(test_id,title,kind,position,duration_minutes,weight_percent,minimum_score) VALUES(t,'Core','aptitude',1,5,100,40) RETURNING id INTO s;
  INSERT INTO public.screening_questions(section_id,position,prompt,format,options,correct_option_id) VALUES(s,1,'Choose four','mcq','["three","four"]','opt_2') RETURNING id INTO q;
  FOR i IN 1..4 LOOP
   INSERT INTO public.screening_candidates(test_id,email,full_name) VALUES(t,'regression-'||gen_random_uuid()||'@example.com','Regression '||i) RETURNING id INTO c;
   INSERT INTO public.screening_attempts(test_id,candidate_id,status) VALUES(t,c,CASE WHEN i=4 THEN 'voided' ELSE 'submitted' END) RETURNING id INTO a;
   v:=CASE WHEN i<=2 THEN 80 ELSE 20 END;
   INSERT INTO public.screening_evaluations(attempt_id,question_id,status,score) VALUES(a,q,'completed',v) RETURNING id INTO e;
   IF i<=3 THEN ids:=array_append(ids,e); END IF;
  END LOOP;
  SELECT count(*) INTO n FROM public.screening_results(t);
  IF n<>3 THEN RAISE EXCEPTION 'Voided attempts must not enter rankings'; END IF;
  SELECT count(*) INTO n FROM public.screening_results(t) WHERE rank=1 AND percentile=100 AND qualified AND composite_score=80;
  IF n<>2 THEN RAISE EXCEPTION 'Equal top scores must share rank one and qualification'; END IF;
  SELECT count(*) INTO n FROM public.screening_results(t) WHERE rank=3 AND percentile=0 AND NOT qualified AND NOT sectional_pass;
  IF n<>1 THEN RAISE EXCEPTION 'Low score must fail the section minimum'; END IF;
  PERFORM public.override_screening_score(ids[1],50,'Regression override');
  SELECT score INTO v FROM public.screening_evaluations WHERE id=ids[1];
  IF v<>80 THEN RAISE EXCEPTION 'Override must not change original score'; END IF;
  SELECT count(*) INTO n FROM public.screening_results(t) WHERE composite_score=50 AND rank=2;
  IF n<>1 THEN RAISE EXCEPTION 'Override must recalculate rank'; END IF;
  UPDATE public.screening_evaluations SET status='failed',score=NULL WHERE id=ids[3];
  SELECT count(*) INTO n FROM public.screening_results(t) WHERE evaluation_status='failed' AND rank IS NULL AND percentile IS NULL AND NOT qualified;
  IF n<>1 THEN RAISE EXCEPTION 'Failed grading must be unranked'; END IF;
  UPDATE public.screening_tests SET ranking_criteria='{"type":"percentile","top_percent":25}' WHERE id=t;
  SELECT count(*) INTO n FROM public.screening_results(t) WHERE qualified;
  IF n<>1 THEN RAISE EXCEPTION 'Top 25 percent cutoff must select only the leading completed score'; END IF;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
  BEGIN PERFORM public.screening_results(t); RAISE EXCEPTION 'Non-admin ranking was accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only admins can read screening results' THEN RAISE; END IF; END;
  BEGIN PERFORM public.override_screening_score(ids[1],60,'Forbidden'); RAISE EXCEPTION 'Non-admin override was accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only admins can override scores' THEN RAISE; END IF; END;
  RAISE EXCEPTION '__rollback_screening_regression';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM<>'__rollback_screening_regression' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Screening ranking, cutoffs, exclusions, overrides and permissions passed; fixtures rolled back';
END $$;
