CREATE OR REPLACE FUNCTION public.screening_sets_valid(value jsonb)
RETURNS boolean LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE v_item jsonb; ids integer;
BEGIN
 IF jsonb_typeof(value) IS DISTINCT FROM 'array' OR jsonb_array_length(value) NOT BETWEEN 1 AND 8 THEN RETURN false; END IF;
 FOR v_item IN SELECT * FROM jsonb_array_elements(value) LOOP
  IF jsonb_typeof(v_item) IS DISTINCT FROM 'object'
     OR jsonb_typeof(v_item->'id') IS DISTINCT FROM 'string'
     OR v_item->>'id' !~ '^set_[A-Za-z0-9_-]{1,40}$'
     OR jsonb_typeof(v_item->'label') IS DISTINCT FROM 'string'
     OR length(btrim(v_item->>'label')) NOT BETWEEN 1 AND 60 THEN RETURN false; END IF;
 END LOOP;
 SELECT count(DISTINCT x.value->>'id') INTO ids FROM jsonb_array_elements(value) x;
 RETURN ids=jsonb_array_length(value);
END $$;

ALTER TABLE public.screening_tests ADD COLUMN sets jsonb NOT NULL DEFAULT '[{"id":"set_1","label":"Set 1"}]'::jsonb;
ALTER TABLE public.screening_tests ADD CONSTRAINT screening_tests_sets_valid CHECK (public.screening_sets_valid(sets));
ALTER TABLE public.screening_questions ADD COLUMN set_id text NOT NULL DEFAULT 'set_1';
ALTER TABLE public.screening_attempts ADD COLUMN set_id text NOT NULL DEFAULT 'set_1';
ALTER TABLE public.screening_questions DROP CONSTRAINT screening_questions_section_id_position_key;
ALTER TABLE public.screening_questions ADD CONSTRAINT screening_questions_section_set_position_uq UNIQUE (section_id,set_id,position);
CREATE INDEX screening_questions_section_set_position_idx ON public.screening_questions (section_id,set_id,position);

CREATE OR REPLACE FUNCTION public.screening_tests_publish_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
 NEW.updated_at := now();
 IF TG_OP = 'INSERT' THEN NEW.status := 'draft'; RETURN NEW; END IF;
 IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
    AND current_setting('app.screening_publish', true) IS DISTINCT FROM 'on' THEN
  RAISE EXCEPTION 'Use validated publishing for screening tests';
 END IF;
 IF OLD.status IS DISTINCT FROM 'draft' AND NEW.status = 'draft' THEN
  RAISE EXCEPTION 'Published or closed screening tests cannot return to draft';
 END IF;
 IF OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed' THEN
  RAISE EXCEPTION 'A closed screening test cannot be reopened';
 END IF;
 IF OLD.status IS DISTINCT FROM 'draft' AND ROW(
    NEW.title,NEW.description,NEW.instructions,NEW.duration_minutes,
    NEW.ranking_criteria,NEW.window_start,NEW.window_end,NEW.sets
  ) IS DISTINCT FROM ROW(
    OLD.title,OLD.description,OLD.instructions,OLD.duration_minutes,
    OLD.ranking_criteria,OLD.window_start,OLD.window_end,OLD.sets
  ) THEN RAISE EXCEPTION 'Only draft screening test settings can be edited'; END IF;
 IF NEW.sets IS DISTINCT FROM OLD.sets AND EXISTS(
  SELECT 1 FROM public.screening_questions q JOIN public.screening_sections s ON s.id=q.section_id
  WHERE s.test_id=OLD.id AND NOT EXISTS(
   SELECT 1 FROM jsonb_array_elements(NEW.sets) x WHERE x.value->>'id'=q.set_id
  )
 ) THEN RAISE EXCEPTION 'Delete a set before removing it from the test'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.screening_questions_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_section_id uuid; v_kind text; v_status text; v_count integer; v_sets jsonb;
BEGIN
 v_section_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.section_id ELSE NEW.section_id END;
 SELECT s.kind,t.status,t.sets INTO v_kind,v_status,v_sets
 FROM public.screening_sections s JOIN public.screening_tests t ON t.id=s.test_id WHERE s.id=v_section_id;
 IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
 IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
 IF TG_OP = 'UPDATE' AND NEW.section_id IS DISTINCT FROM OLD.section_id THEN RAISE EXCEPTION 'A screening question cannot be moved to another section'; END IF;
 IF TG_OP = 'UPDATE' AND NEW.set_id IS DISTINCT FROM OLD.set_id THEN RAISE EXCEPTION 'A screening question cannot be moved to another set'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=NEW.set_id) THEN RAISE EXCEPTION 'Question set does not belong to this test'; END IF;
 IF (v_kind='aptitude' AND NEW.format NOT IN ('mcq','true_false','short_answer'))
    OR (v_kind='coding' AND NEW.format<>'coding') OR (v_kind='voice' AND NEW.format<>'voice') THEN
  RAISE EXCEPTION 'Question format does not match its section';
 END IF;
 IF NEW.format='mcq' THEN
  IF jsonb_typeof(NEW.options)<>'array' OR jsonb_array_length(NEW.options) NOT BETWEEN 2 AND 8 THEN RAISE EXCEPTION 'Multiple choice questions need 2 to 8 options'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(NEW.options) o WHERE jsonb_typeof(o.value)<>'string' OR btrim(o.value #>> '{}')='') THEN RAISE EXCEPTION 'Multiple choice options must be nonblank text'; END IF;
  SELECT count(*) INTO v_count FROM (SELECT lower(btrim(value)) AS option_text FROM jsonb_array_elements_text(NEW.options)) o GROUP BY option_text HAVING count(*)>1;
  IF v_count IS NOT NULL THEN RAISE EXCEPTION 'Multiple choice options must be unique'; END IF;
  IF NEW.correct_option_id IS NULL OR NEW.correct_option_id !~ '^opt_[1-8]$' OR substring(NEW.correct_option_id from 5)::integer>jsonb_array_length(NEW.options) THEN RAISE EXCEPTION 'Choose a valid correct option'; END IF;
 ELSIF NEW.format='true_false' THEN
  IF NEW.options<>'["True","False"]'::jsonb OR NEW.correct_option_id IS NULL OR NEW.correct_option_id NOT IN ('opt_1','opt_2') THEN RAISE EXCEPTION 'True/False questions must use canonical True and False options'; END IF;
 ELSIF NEW.format='short_answer' THEN
  IF NULLIF(btrim(NEW.correct_answer),'') IS NULL THEN RAISE EXCEPTION 'Short answer questions need a reference answer'; END IF;
 ELSIF NEW.format='coding' THEN
  IF NEW.language IS DISTINCT FROM 'python' THEN RAISE EXCEPTION 'Screening coding questions currently support Python only'; END IF;
 ELSIF NEW.format='voice' THEN
  IF NEW.time_limit_seconds IS NULL OR NEW.time_limit_seconds NOT BETWEEN 15 AND 300 THEN RAISE EXCEPTION 'Voice responses need a 15 to 300 second limit'; END IF;
  IF NULLIF(btrim(NEW.rubric_criteria),'') IS NULL THEN RAISE EXCEPTION 'Voice questions need rubric guidance'; END IF;
 END IF;
 NEW.updated_at:=now(); RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.screening_single_voice_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE sid uuid; tid uuid; k text;
BEGIN
 IF TG_TABLE_NAME='screening_tests' THEN
  IF NEW.status='published' AND OLD.status='draft' AND EXISTS(
   SELECT 1 FROM screening_sections s CROSS JOIN jsonb_array_elements(NEW.sets) x
   LEFT JOIN screening_questions q ON q.section_id=s.id AND q.set_id=x.value->>'id'
   WHERE s.test_id=NEW.id AND s.kind='voice'
   GROUP BY s.id,x.value HAVING count(q.id)<>1
  ) THEN RAISE EXCEPTION 'Each voice section must have exactly one recording in every set'; END IF;
  RETURN NEW;
 END IF;
 sid:=NEW.section_id;
 SELECT test_id,kind INTO tid,k FROM screening_sections WHERE id=sid FOR UPDATE;
 IF k='voice' AND EXISTS(SELECT 1 FROM screening_questions WHERE section_id=sid AND set_id=NEW.set_id AND id<>NEW.id) THEN RAISE EXCEPTION 'Each voice section supports one recording per set'; END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.screening_attempt_set_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE v_sets jsonb;
BEGIN
 SELECT sets INTO v_sets FROM screening_tests WHERE id=NEW.test_id;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(v_sets,'[]'::jsonb)) x WHERE x.value->>'id'=NEW.set_id) THEN RAISE EXCEPTION 'Attempt set does not belong to this test'; END IF;
 IF TG_OP='UPDATE' AND (NEW.test_id IS DISTINCT FROM OLD.test_id OR NEW.set_id IS DISTINCT FROM OLD.set_id) THEN RAISE EXCEPTION 'An attempt cannot change test or question set'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER screening_attempt_set_guard BEFORE INSERT OR UPDATE ON public.screening_attempts
FOR EACH ROW EXECUTE FUNCTION public.screening_attempt_set_guard();

CREATE OR REPLACE FUNCTION public.publish_screening_test(_test_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_status text; v_total_time integer; v_weight numeric; v_bad_sections integer; v_bad_coding integer; v_bad_sets integer; v_sets jsonb;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can publish screening tests'; END IF;
 SELECT status,sets INTO v_status,v_sets FROM public.screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS NULL THEN RAISE EXCEPTION 'Screening test not found'; END IF;
 IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only a draft screening test can be published'; END IF;
 SELECT count(*),coalesce(sum(duration_minutes),0),coalesce(sum(weight_percent),0) INTO v_bad_sections,v_total_time,v_weight FROM public.screening_sections WHERE test_id=_test_id;
 IF v_bad_sections=0 THEN RAISE EXCEPTION 'Add at least one section before publishing'; END IF;
 IF v_total_time NOT BETWEEN 5 AND 600 THEN RAISE EXCEPTION 'Combined section time must be between 5 and 600 minutes'; END IF;
 IF v_weight<>100 THEN RAISE EXCEPTION 'Section weights must total exactly 100 percent'; END IF;
 WITH per_set AS (
  SELECT s.id section_id,x.value->>'id' set_id,count(q.id) question_count
  FROM public.screening_sections s CROSS JOIN jsonb_array_elements(v_sets) x
  LEFT JOIN public.screening_questions q ON q.section_id=s.id AND q.set_id=x.value->>'id'
  WHERE s.test_id=_test_id GROUP BY s.id,x.value
 ), bad AS (
  SELECT section_id FROM per_set GROUP BY section_id HAVING min(question_count)=0 OR max(question_count)<>min(question_count)
 )
 SELECT count(*) INTO v_bad_sets FROM bad;
 IF v_bad_sets>0 THEN RAISE EXCEPTION 'Every set must have the same nonzero question count in each section'; END IF;
 SELECT count(*) INTO v_bad_coding FROM public.screening_questions q JOIN public.screening_sections s ON s.id=q.section_id
 WHERE s.test_id=_test_id AND q.format='coding' AND (
  NOT EXISTS(SELECT 1 FROM public.screening_coding_tests c WHERE c.question_id=q.id)
  OR NOT EXISTS(SELECT 1 FROM public.screening_coding_tests c WHERE c.question_id=q.id AND NOT c.is_sample)
 );
 IF v_bad_coding>0 THEN RAISE EXCEPTION 'Every coding question needs at least one test case and one private test case'; END IF;
 PERFORM set_config('app.screening_publish','on',true);
 UPDATE public.screening_tests SET status='published',duration_minutes=v_total_time,updated_at=now() WHERE id=_test_id;
 PERFORM set_config('app.screening_publish','off',true);
END $$;
REVOKE EXECUTE ON FUNCTION public.publish_screening_test(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.publish_screening_test(uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.add_screening_set(_test_id uuid,_label text,_source_set_id text DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_sets jsonb; v_status text; v_id text; n integer:=1; r record; new_question uuid;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can manage screening sets'; END IF;
 IF length(btrim(coalesce(_label,''))) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Set label must be from 1 to 60 characters'; END IF;
 SELECT status,sets INTO v_status,v_sets FROM screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
 IF jsonb_array_length(v_sets)>=8 THEN RAISE EXCEPTION 'A screening test supports at most 8 sets'; END IF;
 IF _source_set_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=_source_set_id) THEN RAISE EXCEPTION 'Source set not found'; END IF;
 WHILE v_id IS NULL LOOP
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'='set_'||n) THEN v_id:='set_'||n; END IF;
  n:=n+1;
 END LOOP;
 UPDATE screening_tests SET sets=v_sets||jsonb_build_array(jsonb_build_object('id',v_id,'label',btrim(_label))) WHERE id=_test_id;
 IF _source_set_id IS NOT NULL THEN
  FOR r IN SELECT q.* FROM screening_questions q JOIN screening_sections s ON s.id=q.section_id WHERE s.test_id=_test_id AND q.set_id=_source_set_id ORDER BY s.position,q.position LOOP
   INSERT INTO screening_questions(section_id,set_id,position,prompt,format,options,correct_option_id,correct_answer,language,starter_code,time_limit_seconds,rubric_criteria)
   VALUES(r.section_id,v_id,r.position,r.prompt,r.format,r.options,r.correct_option_id,r.correct_answer,r.language,r.starter_code,r.time_limit_seconds,r.rubric_criteria) RETURNING id INTO new_question;
   INSERT INTO screening_coding_tests(question_id,position,label,input,expected_output,is_sample,points)
   SELECT new_question,position,label,input,expected_output,is_sample,points FROM screening_coding_tests WHERE question_id=r.id ORDER BY position;
  END LOOP;
 END IF;
 RETURN v_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.add_screening_set(uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.add_screening_set(uuid,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.rename_screening_set(_test_id uuid,_set_id text,_label text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_sets jsonb; v_status text; v_next jsonb;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can manage screening sets'; END IF;
 IF length(btrim(coalesce(_label,''))) NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Set label must be from 1 to 60 characters'; END IF;
 SELECT status,sets INTO v_status,v_sets FROM screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=_set_id) THEN RAISE EXCEPTION 'Set not found'; END IF;
 SELECT jsonb_agg(CASE WHEN x.value->>'id'=_set_id THEN jsonb_set(x.value,'{label}',to_jsonb(btrim(_label))) ELSE x.value END ORDER BY x.ord)
 INTO v_next FROM jsonb_array_elements(v_sets) WITH ORDINALITY x(value,ord);
 UPDATE screening_tests SET sets=v_next WHERE id=_test_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.rename_screening_set(uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.rename_screening_set(uuid,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.delete_screening_set(_test_id uuid,_set_id text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v_sets jsonb; v_status text; v_next jsonb;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can manage screening sets'; END IF;
 SELECT status,sets INTO v_status,v_sets FROM screening_tests WHERE id=_test_id FOR UPDATE;
 IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
 IF jsonb_array_length(v_sets)<=1 THEN RAISE EXCEPTION 'A screening test needs at least one set'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=_set_id) THEN RAISE EXCEPTION 'Set not found'; END IF;
 DELETE FROM screening_questions q USING screening_sections s WHERE q.section_id=s.id AND s.test_id=_test_id AND q.set_id=_set_id;
 SELECT jsonb_agg(x.value ORDER BY x.ord) INTO v_next FROM jsonb_array_elements(v_sets) WITH ORDINALITY x(value,ord) WHERE x.value->>'id'<>_set_id;
 UPDATE screening_tests SET sets=v_next WHERE id=_test_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_screening_set(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.delete_screening_set(uuid,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.claim_screening_evaluation(_attempt_id uuid,_question_id uuid,_retry boolean DEFAULT false)
RETURNS SETOF public.screening_evaluations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e screening_evaluations%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Grading service required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_attempt_id::text||_question_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM screening_attempts a JOIN screening_sections s ON s.test_id=a.test_id JOIN screening_questions q ON q.section_id=s.id AND q.set_id=a.set_id WHERE a.id=_attempt_id AND a.status='submitted' AND q.id=_question_id) THEN RAISE EXCEPTION 'Submitted attempt and matching question required'; END IF;
 INSERT INTO screening_evaluations(attempt_id,question_id) VALUES(_attempt_id,_question_id) ON CONFLICT DO NOTHING;
 SELECT * INTO e FROM screening_evaluations WHERE attempt_id=_attempt_id AND question_id=_question_id FOR UPDATE;
 IF e.status='completed' THEN RETURN; END IF;
 IF e.status='running' AND (NOT _retry OR e.claimed_at>now()-interval '10 minutes') THEN RETURN; END IF;
 IF e.status='failed' AND NOT _retry THEN RETURN; END IF;
 UPDATE screening_evaluations SET status='running',claim_id=gen_random_uuid(),claimed_at=now(),error_message=NULL,updated_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN NEXT e;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_screening_evaluation(uuid,uuid,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_screening_evaluation(uuid,uuid,boolean) TO service_role;

DROP FUNCTION public.screening_results(uuid);
CREATE FUNCTION public.screening_results(_test_id uuid)
RETURNS TABLE(candidate_id uuid,attempt_id uuid,full_name text,email text,candidate_ref text,attempt_number integer,set_id text,set_label text,evaluation_status text,section_scores jsonb,composite_score numeric,sectional_pass boolean,rank bigint,percentile numeric,qualified boolean,warning_count integer,submitted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can read screening results'; END IF;
 RETURN QUERY
 WITH per_section AS (
  SELECT a.id aid,s.id sid,s.title,s.position,s.weight_percent,s.minimum_score,count(q.id) total,
   count(e.id) FILTER(WHERE e.status='completed') done,bool_or(e.status='failed') failed,bool_or(e.status='running') running,
   avg(coalesce(o.score,e.score)) FILTER(WHERE e.status='completed') score
  FROM screening_attempts a JOIN screening_candidates c ON c.id=a.candidate_id JOIN screening_sections s ON s.test_id=a.test_id
  JOIN screening_questions q ON q.section_id=s.id AND q.set_id=a.set_id
  LEFT JOIN screening_evaluations e ON e.attempt_id=a.id AND e.question_id=q.id
  LEFT JOIN LATERAL(SELECT x.score FROM screening_score_overrides x WHERE x.evaluation_id=e.id ORDER BY x.created_at DESC,x.id DESC LIMIT 1) o ON true
  WHERE a.test_id=_test_id AND a.status='submitted' AND c.status<>'withdrawn' GROUP BY a.id,s.id
 ), totals AS (
  SELECT aid,bool_and(done=total) ready,bool_or(failed) failed,bool_or(running) running,
   jsonb_agg(jsonb_build_object('id',sid,'title',title,'score',CASE WHEN done=total THEN round(score,4) ELSE NULL END,'weight',weight_percent,'minimum',minimum_score,'done',done,'total',total) ORDER BY position) secs,
   sum(score*weight_percent/100) composite,bool_and(minimum_score IS NULL OR score>=minimum_score) passes
  FROM per_section GROUP BY aid
 ), ranked AS (
  SELECT aid,rank() OVER(ORDER BY composite DESC) rnk,((1-percent_rank() OVER(ORDER BY composite DESC))*100)::numeric pct FROM totals WHERE ready
 )
 SELECT c.id,a.id,c.full_name,c.email,c.candidate_ref,a.attempt_number,a.set_id,
  coalesce((SELECT x.value->>'label' FROM jsonb_array_elements(st.sets) x WHERE x.value->>'id'=a.set_id LIMIT 1),a.set_id),
  CASE WHEN t.ready THEN 'completed' WHEN t.failed THEN 'failed' WHEN t.running THEN 'running' ELSE 'pending' END,
  t.secs,CASE WHEN t.ready THEN round(t.composite,4) ELSE NULL END,t.ready AND t.passes,r.rnk,round(r.pct,4),
  coalesce(t.ready AND t.passes AND CASE WHEN st.ranking_criteria->>'type'='top_n' THEN r.rnk<=coalesce((st.ranking_criteria->>'count')::integer,1) ELSE r.pct>=100-coalesce((st.ranking_criteria->>'top_percent')::numeric,25) END,false),
  a.warning_count,a.submitted_at
 FROM screening_attempts a JOIN screening_candidates c ON c.id=a.candidate_id JOIN screening_tests st ON st.id=a.test_id JOIN totals t ON t.aid=a.id LEFT JOIN ranked r ON r.aid=a.id
 ORDER BY r.rnk NULLS LAST,c.full_name,c.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.screening_results(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.screening_results(uuid) TO authenticated;

DO $$
DECLARE admin uuid; t uuid; s uuid; c uuid; a uuid; q1 uuid; q2 uuid; new_set text; n integer; v numeric; label text;
BEGIN
 SELECT id INTO admin FROM public.profiles WHERE role='admin' LIMIT 1;
 IF admin IS NULL THEN RAISE EXCEPTION 'An admin is required for screening set regression verification'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  INSERT INTO public.screening_tests(title,ranking_criteria) VALUES('__screening_set_regression',jsonb_build_object('type','top_n','count',1)) RETURNING id INTO t;
  INSERT INTO public.screening_sections(test_id,title,kind,position,duration_minutes,weight_percent) VALUES(t,'Core','aptitude',1,5,100) RETURNING id INTO s;
  INSERT INTO public.screening_questions(section_id,position,prompt,format,options,correct_option_id) VALUES(s,1,'Form A','mcq','["three","four"]','opt_2') RETURNING id INTO q1;
  SELECT public.add_screening_set(t,'Form B',NULL) INTO new_set;
  BEGIN PERFORM public.publish_screening_test(t); RAISE EXCEPTION 'Mismatched set counts were published'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Every set must have the same nonzero question count in each section' THEN RAISE; END IF; END;
  PERFORM public.delete_screening_set(t,new_set);
  SELECT public.add_screening_set(t,'Form B','set_1') INTO new_set;
  SELECT count(*) INTO n FROM public.screening_questions WHERE section_id=s AND set_id=new_set;
  IF n<>1 THEN RAISE EXCEPTION 'Set cloning did not copy questions'; END IF;
  PERFORM public.publish_screening_test(t);
  SELECT id INTO q2 FROM public.screening_questions WHERE section_id=s AND set_id=new_set;
  INSERT INTO public.screening_candidates(test_id,email,full_name) VALUES(t,'set-regression-'||gen_random_uuid()||'@example.com','Set Regression') RETURNING id INTO c;
  INSERT INTO public.screening_attempts(test_id,candidate_id,status,set_id) VALUES(t,c,'submitted',new_set) RETURNING id INTO a;
  INSERT INTO public.screening_evaluations(attempt_id,question_id,status,score) VALUES(a,q1,'completed',10),(a,q2,'completed',90);
  SELECT composite_score,set_label INTO v,label FROM public.screening_results(t) WHERE attempt_id=a;
  IF v<>90 OR label<>'Form B' THEN RAISE EXCEPTION 'Results did not isolate and label the assigned set'; END IF;
  RAISE EXCEPTION '__rollback_screening_set_regression';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'__rollback_screening_set_regression' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Screening set cloning, parity, publishing and set-isolated results passed; fixtures rolled back';
END $$;
