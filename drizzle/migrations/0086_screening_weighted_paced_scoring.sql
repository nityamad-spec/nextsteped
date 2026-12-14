ALTER TABLE public.screening_questions
 ADD COLUMN difficulty text NOT NULL DEFAULT 'medium' CHECK (difficulty IN ('easy','medium','hard')),
 ADD COLUMN difficulty_estimate numeric(4,2) NOT NULL DEFAULT 0.70 CHECK (difficulty_estimate BETWEEN 0.10 AND 1.00),
 ADD COLUMN bloom_level smallint NOT NULL DEFAULT 2 CHECK (bloom_level BETWEEN 1 AND 6),
 ADD COLUMN expected_time_seconds integer NOT NULL DEFAULT 60 CHECK (expected_time_seconds BETWEEN 5 AND 7200);

-- Published tests are locked against edits; this one-time backfill of calibration defaults is not an authoring change.
ALTER TABLE public.screening_questions DISABLE TRIGGER USER;
UPDATE public.screening_questions SET expected_time_seconds = CASE format WHEN 'true_false' THEN 30 WHEN 'mcq' THEN 45 WHEN 'short_answer' THEN 120 WHEN 'coding' THEN 300 ELSE 180 END
 WHERE format IN ('true_false','mcq','short_answer','coding','voice');
ALTER TABLE public.screening_questions ENABLE TRIGGER USER;

ALTER TABLE public.screening_answers
 ADD COLUMN time_spent_seconds integer CHECK (time_spent_seconds BETWEEN 0 AND 86400);

CREATE OR REPLACE FUNCTION public.screening_answer_time_guard() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
 -- Active time only accumulates; a late or replayed save can never shorten it.
 IF OLD.time_spent_seconds IS NOT NULL THEN NEW.time_spent_seconds := greatest(OLD.time_spent_seconds, coalesce(NEW.time_spent_seconds, 0)); END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER screening_answer_time_guard BEFORE UPDATE ON public.screening_answers FOR EACH ROW EXECUTE FUNCTION public.screening_answer_time_guard();

ALTER TABLE public.screening_evaluations
 ADD COLUMN accuracy_score numeric(8,4) CHECK (accuracy_score BETWEEN 0 AND 100),
 ADD COLUMN pace_adjustment numeric(6,4) CHECK (pace_adjustment BETWEEN -5 AND 5);

CREATE OR REPLACE FUNCTION public.add_screening_set(_test_id uuid, _label text, _source_set_id text DEFAULT NULL::text)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
   INSERT INTO screening_questions(section_id,set_id,position,prompt,format,options,correct_option_id,correct_answer,language,starter_code,time_limit_seconds,rubric_criteria,difficulty,difficulty_estimate,bloom_level,expected_time_seconds)
   VALUES(r.section_id,v_id,r.position,r.prompt,r.format,r.options,r.correct_option_id,r.correct_answer,r.language,r.starter_code,r.time_limit_seconds,r.rubric_criteria,r.difficulty,r.difficulty_estimate,r.bloom_level,r.expected_time_seconds) RETURNING id INTO new_question;
   INSERT INTO screening_coding_tests(question_id,position,label,input,expected_output,is_sample,points)
   SELECT new_question,position,label,input,expected_output,is_sample,points FROM screening_coding_tests WHERE question_id=r.id ORDER BY position;
  END LOOP;
 END IF;
 RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION public.screening_results(_test_id uuid)
 RETURNS TABLE(candidate_id uuid, attempt_id uuid, full_name text, email text, candidate_ref text, attempt_number integer, set_id text, set_label text, evaluation_status text, section_scores jsonb, composite_score numeric, sectional_pass boolean, rank bigint, percentile numeric, qualified boolean, warning_count integer, submitted_at timestamp with time zone)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can read screening results'; END IF;
 RETURN QUERY
 WITH scored AS (
  -- Question weight = difficulty estimate (0.1–1.0) × Bloom band (1–2: 1, 3–4: 1.5, 5–6: 2), as in the learning-path diagnostic.
  SELECT a.id aid,s.id sid,s.title,s.position,s.weight_percent,s.minimum_score,e.status,coalesce(o.score,e.score) final_score,
   least(greatest(q.difficulty_estimate,0.1),1)*CASE WHEN q.bloom_level>=5 THEN 2 WHEN q.bloom_level>=3 THEN 1.5 ELSE 1 END w
  FROM screening_attempts a JOIN screening_candidates c ON c.id=a.candidate_id JOIN screening_sections s ON s.test_id=a.test_id
  JOIN screening_questions q ON q.section_id=s.id AND q.set_id=a.set_id
  LEFT JOIN screening_evaluations e ON e.attempt_id=a.id AND e.question_id=q.id
  LEFT JOIN LATERAL(SELECT x.score FROM screening_score_overrides x WHERE x.evaluation_id=e.id ORDER BY x.created_at DESC,x.id DESC LIMIT 1) o ON true
  WHERE a.test_id=_test_id AND a.status='submitted' AND c.status<>'withdrawn'
 ), per_section AS (
  SELECT aid,sid,title,position,weight_percent,minimum_score,count(*) total,
   count(*) FILTER(WHERE status='completed') done,coalesce(bool_or(status='failed'),false) failed,coalesce(bool_or(status='running'),false) running,
   sum(final_score*w) FILTER(WHERE status='completed')/nullif(sum(w) FILTER(WHERE status='completed'),0) score
  FROM scored GROUP BY aid,sid,title,position,weight_percent,minimum_score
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
END $function$;