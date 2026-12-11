CREATE TABLE public.screening_evaluations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
 question_id uuid NOT NULL REFERENCES public.screening_questions(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','running','completed','failed')),
 score numeric(8,4) CHECK (score BETWEEN 0 AND 100),
 evidence jsonb NOT NULL DEFAULT '{}'::jsonb,
 transcript text,
 feedback text,
 error_message text,
 version text NOT NULL DEFAULT 'screening-v1',
 claimed_at timestamptz,
 claim_id uuid,
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(attempt_id,question_id),
 CHECK(status <> 'completed' OR score IS NOT NULL)
);
GRANT SELECT ON public.screening_evaluations TO authenticated;
GRANT ALL ON public.screening_evaluations TO service_role;
ALTER TABLE public.screening_evaluations ENABLE ROW LEVEL SECURITY;
CREATE POLICY screening_evaluations_admin_read ON public.screening_evaluations FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_evaluations_question_idx ON public.screening_evaluations(question_id);

CREATE TABLE public.screening_score_overrides (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 evaluation_id uuid NOT NULL REFERENCES public.screening_evaluations(id) ON DELETE CASCADE,
 previous_score numeric NOT NULL,
 score numeric NOT NULL CHECK(score BETWEEN 0 AND 100),
 rubric jsonb,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 2000),
 admin_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.screening_score_overrides TO authenticated;
GRANT ALL ON public.screening_score_overrides TO service_role;
ALTER TABLE public.screening_score_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY screening_score_overrides_admin_read ON public.screening_score_overrides FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_score_overrides_eval_idx ON public.screening_score_overrides(evaluation_id,created_at DESC);

CREATE TABLE public.screening_admissions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 candidate_id uuid NOT NULL REFERENCES public.screening_candidates(id) ON DELETE CASCADE,
 attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
 target_type text NOT NULL CHECK(target_type IN ('course','path')),
 target_id uuid NOT NULL,
 section text,
 outcome text NOT NULL CHECK(outcome IN ('enrolled','rostered')),
 score_snapshot jsonb NOT NULL,
 override_reason text,
 admin_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(candidate_id,target_type,target_id)
);
GRANT SELECT ON public.screening_admissions TO authenticated;
GRANT ALL ON public.screening_admissions TO service_role;
ALTER TABLE public.screening_admissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY screening_admissions_admin_read ON public.screening_admissions FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_admissions_attempt_idx ON public.screening_admissions(attempt_id);
CREATE INDEX screening_admissions_target_idx ON public.screening_admissions(target_type,target_id);

ALTER TABLE public.screening_sections ADD COLUMN bolna_config jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.screening_single_voice_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
DECLARE sid uuid; tid uuid; k text;
BEGIN
 IF TG_TABLE_NAME='screening_tests' THEN
  IF NEW.status='published' AND OLD.status='draft' AND EXISTS(SELECT 1 FROM screening_sections s WHERE s.test_id=NEW.id AND s.kind='voice' AND (SELECT count(*) FROM screening_questions q WHERE q.section_id=s.id)<>1) THEN RAISE EXCEPTION 'Each voice section must have exactly one recording'; END IF;
  RETURN NEW;
 END IF;
 sid:=NEW.section_id;
 SELECT test_id,kind INTO tid,k FROM screening_sections WHERE id=sid FOR UPDATE;
 IF k='voice' AND EXISTS(SELECT 1 FROM screening_questions WHERE section_id=sid AND id<>NEW.id) THEN RAISE EXCEPTION 'Each voice section supports one recording only'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER screening_single_voice_question BEFORE INSERT OR UPDATE ON public.screening_questions FOR EACH ROW EXECUTE FUNCTION public.screening_single_voice_guard();
CREATE TRIGGER screening_single_voice_publish BEFORE UPDATE ON public.screening_tests FOR EACH ROW EXECUTE FUNCTION public.screening_single_voice_guard();

CREATE OR REPLACE FUNCTION public.claim_screening_evaluation(_attempt_id uuid,_question_id uuid,_retry boolean DEFAULT false)
RETURNS SETOF public.screening_evaluations LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e screening_evaluations%ROWTYPE;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Grading service required'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_attempt_id::text||_question_id::text,0));
 IF NOT EXISTS(SELECT 1 FROM screening_attempts a JOIN screening_sections s ON s.test_id=a.test_id JOIN screening_questions q ON q.section_id=s.id WHERE a.id=_attempt_id AND a.status='submitted' AND q.id=_question_id) THEN RAISE EXCEPTION 'Submitted attempt and matching question required'; END IF;
 INSERT INTO screening_evaluations(attempt_id,question_id) VALUES(_attempt_id,_question_id) ON CONFLICT DO NOTHING;
 SELECT * INTO e FROM screening_evaluations WHERE attempt_id=_attempt_id AND question_id=_question_id FOR UPDATE;
 IF e.status='completed' THEN RETURN; END IF;
 IF e.status='running' AND (NOT _retry OR e.claimed_at > now()-interval '10 minutes') THEN RETURN; END IF;
 IF e.status='failed' AND NOT _retry THEN RETURN; END IF;
 UPDATE screening_evaluations SET status='running',claim_id=gen_random_uuid(),claimed_at=now(),error_message=NULL,updated_at=now() WHERE id=e.id RETURNING * INTO e;
 RETURN NEXT e;
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_screening_evaluation(uuid,uuid,boolean) FROM public,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_screening_evaluation(uuid,uuid,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.screening_results(_test_id uuid)
RETURNS TABLE(candidate_id uuid,attempt_id uuid,full_name text,email text,candidate_ref text,attempt_number integer,evaluation_status text,section_scores jsonb,composite_score numeric,sectional_pass boolean,rank bigint,percentile numeric,qualified boolean,warning_count integer,submitted_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can read screening results'; END IF;
 RETURN QUERY
 WITH per_section AS (
  SELECT a.id AS aid,s.id AS sid,s.title,s.position,s.weight_percent,s.minimum_score,count(q.id) AS total,
    count(e.id) FILTER(WHERE e.status='completed') AS done,
    bool_or(e.status='failed') AS failed,
    bool_or(e.status='running') AS running,
    avg(coalesce(o.score,e.score)) FILTER(WHERE e.status='completed') AS score
  FROM screening_attempts a JOIN screening_candidates c ON c.id=a.candidate_id JOIN screening_sections s ON s.test_id=a.test_id
  JOIN screening_questions q ON q.section_id=s.id
  LEFT JOIN screening_evaluations e ON e.attempt_id=a.id AND e.question_id=q.id
  LEFT JOIN LATERAL(SELECT x.score FROM screening_score_overrides x WHERE x.evaluation_id=e.id ORDER BY x.created_at DESC,x.id DESC LIMIT 1) o ON true
  WHERE a.test_id=_test_id AND a.status='submitted' AND c.status<>'withdrawn'
  GROUP BY a.id,s.id
 ), totals AS (
  SELECT aid,bool_and(done=total) AS ready,bool_or(failed) AS failed,bool_or(running) AS running,
   jsonb_agg(jsonb_build_object('id',sid,'title',title,'score',CASE WHEN done=total THEN round(score,4) ELSE NULL END,'weight',weight_percent,'minimum',minimum_score,'done',done,'total',total) ORDER BY position) AS secs,
   sum(score*weight_percent/100) AS composite,
   bool_and(minimum_score IS NULL OR score>=minimum_score) AS passes
  FROM per_section GROUP BY aid
 ), ranked AS (
  SELECT aid,rank() OVER(ORDER BY composite DESC) AS rnk,((1-percent_rank() OVER(ORDER BY composite DESC))*100)::numeric AS pct FROM totals WHERE ready
 )
 SELECT c.id,a.id,c.full_name,c.email,c.candidate_ref,a.attempt_number,
  CASE WHEN t.ready THEN 'completed' WHEN t.failed THEN 'failed' WHEN t.running THEN 'running' ELSE 'pending' END,
  t.secs,CASE WHEN t.ready THEN round(t.composite,4) ELSE NULL END,t.ready AND t.passes,r.rnk,round(r.pct,4),
  coalesce(t.ready AND t.passes AND CASE WHEN st.ranking_criteria->>'type'='top_n' THEN r.rnk<=coalesce((st.ranking_criteria->>'count')::integer,1) ELSE r.pct>=100-coalesce((st.ranking_criteria->>'top_percent')::numeric,25) END,false),
  a.warning_count,a.submitted_at
 FROM screening_attempts a JOIN screening_candidates c ON c.id=a.candidate_id JOIN screening_tests st ON st.id=a.test_id JOIN totals t ON t.aid=a.id LEFT JOIN ranked r ON r.aid=a.id
 ORDER BY r.rnk NULLS LAST,c.full_name,c.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.screening_results(uuid) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.screening_results(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.override_screening_score(_evaluation_id uuid,_score numeric,_reason text,_rubric jsonb DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE e screening_evaluations%ROWTYPE; f text; k text; v numeric; calc numeric:=0;
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can override scores'; END IF;
 IF _score IS NULL OR _score<0 OR _score>100 OR length(btrim(coalesce(_reason,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Valid score and reason required'; END IF;
 SELECT * INTO e FROM screening_evaluations WHERE id=_evaluation_id FOR UPDATE;
 IF e.id IS NULL OR e.status<>'completed' OR NOT EXISTS(SELECT 1 FROM screening_attempts WHERE id=e.attempt_id AND status='submitted') THEN RAISE EXCEPTION 'Completed submitted evaluation required'; END IF;
 SELECT format INTO f FROM screening_questions WHERE id=e.question_id;
 IF f='voice' THEN
  IF _rubric IS NULL OR jsonb_typeof(_rubric)<>'object' THEN RAISE EXCEPTION 'Voice category levels required'; END IF;
  FOREACH k IN ARRAY ARRAY['delivery','language','structure','substance'] LOOP
   IF NOT (_rubric ? k) OR jsonb_typeof(_rubric->k)<>'number' THEN RAISE EXCEPTION 'Voice categories must be integers from 1 to 4'; END IF;
   v:=(_rubric->>k)::numeric;
   IF v<1 OR v>4 OR trunc(v)<>v THEN RAISE EXCEPTION 'Voice categories must be integers from 1 to 4'; END IF;
   calc:=calc+v*(CASE k WHEN 'delivery' THEN 0.20 WHEN 'language' THEN 0.20 WHEN 'structure' THEN 0.25 ELSE 0.35 END);
  END LOOP;
  IF abs(_score-calc/4*100)>0.0001 THEN RAISE EXCEPTION 'Score must match voice category weights'; END IF;
 ELSE
  IF _rubric IS NOT NULL THEN RAISE EXCEPTION 'Rubric only applies to voice'; END IF;
 END IF;
 INSERT INTO screening_score_overrides(evaluation_id,previous_score,score,rubric,reason,admin_id)
 VALUES(e.id,coalesce((SELECT score FROM screening_score_overrides WHERE evaluation_id=e.id ORDER BY created_at DESC,id DESC LIMIT 1),e.score),_score,_rubric,btrim(_reason),auth.uid());
END $$;
REVOKE EXECUTE ON FUNCTION public.override_screening_score(uuid,numeric,text,jsonb) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.override_screening_score(uuid,numeric,text,jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.admit_screening_candidates(_test_id uuid,_candidate_ids uuid[],_target_type text,_target_id uuid,_section text DEFAULT NULL,_override_reason text DEFAULT NULL)
RETURNS TABLE(candidate_id uuid,outcome text) LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; student uuid; has_role_conflict boolean; section_list text[];
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can admit candidates'; END IF;
 IF coalesce(array_length(_candidate_ids,1),0) NOT BETWEEN 1 AND 1000 THEN RAISE EXCEPTION 'Select 1 to 1000 candidates'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_test_id::text||_target_id::text,0));
 IF _target_type='course' THEN
  SELECT sections INTO section_list FROM courses WHERE id=_target_id AND published AND approval_status='approved' AND enrollment_open;
  IF NOT FOUND THEN RAISE EXCEPTION 'Select an approved, published course with enrollment open'; END IF;
  IF _section IS NOT NULL AND NOT (_section=ANY(coalesce(section_list,ARRAY[]::text[]))) THEN RAISE EXCEPTION 'Invalid course section'; END IF;
 ELSIF _target_type='path' THEN
  IF NOT EXISTS(SELECT 1 FROM learning_paths WHERE id=_target_id AND published AND type_id IS NOT NULL) THEN RAISE EXCEPTION 'Select a published, configured pathway'; END IF;
 ELSE RAISE EXCEPTION 'Invalid target type'; END IF;
 IF EXISTS(SELECT 1 FROM screening_results(_test_id) WHERE evaluation_status<>'completed') THEN RAISE EXCEPTION 'Finish evaluating all submitted attempts before admission'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(_candidate_ids) x WHERE NOT EXISTS(SELECT 1 FROM screening_results(_test_id) z WHERE z.candidate_id=x AND z.evaluation_status='completed')) THEN RAISE EXCEPTION 'Only evaluated submitted candidates may be admitted'; END IF;
 FOR r IN SELECT * FROM screening_results(_test_id) WHERE screening_results.candidate_id=ANY(_candidate_ids) LOOP
  IF NOT r.qualified AND length(btrim(coalesce(_override_reason,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'A reason is required to admit outside the cutoff'; END IF;
  IF EXISTS(SELECT 1 FROM screening_admissions x WHERE x.candidate_id=r.candidate_id AND x.target_type=_target_type AND x.target_id=_target_id) THEN candidate_id:=r.candidate_id;outcome:='already_admitted';RETURN NEXT;CONTINUE; END IF;
  student:=NULL;
  SELECT p.id INTO student FROM profiles p JOIN user_roles ur ON ur.user_id=p.id AND ur.role='student' WHERE lower(p.email)=lower(r.email) AND NOT EXISTS(SELECT 1 FROM user_roles other WHERE other.user_id=p.id AND other.role<>'student') ORDER BY p.created_at LIMIT 1;
  SELECT EXISTS(SELECT 1 FROM profiles p JOIN user_roles ur ON ur.user_id=p.id WHERE lower(p.email)=lower(r.email) AND ur.role<>'student') INTO has_role_conflict;
  IF has_role_conflict THEN RAISE EXCEPTION 'A selected candidate has a non-student account'; END IF;
  IF _target_type='course' THEN
   INSERT INTO course_roster_allowlist(course_id,email,full_name,added_by,source) VALUES(_target_id,lower(r.email),r.full_name,auth.uid(),'manual') ON CONFLICT DO NOTHING;
   IF student IS NOT NULL THEN
    INSERT INTO enrollments(course_id,student_id,section) VALUES(_target_id,student,_section) ON CONFLICT DO NOTHING;
    outcome:='enrolled';
   ELSE outcome:='rostered'; END IF;
  ELSE
   INSERT INTO learning_path_roster(learning_path_id,email,full_name,added_by,source) VALUES(_target_id,lower(r.email),r.full_name,auth.uid(),'manual') ON CONFLICT DO NOTHING;
   outcome:='rostered';
  END IF;
  INSERT INTO screening_admissions(candidate_id,attempt_id,target_type,target_id,section,outcome,score_snapshot,override_reason,admin_id)
   VALUES(r.candidate_id,r.attempt_id,_target_type,_target_id,_section,outcome,jsonb_build_object('composite',r.composite_score,'rank',r.rank,'percentile',r.percentile,'qualified',r.qualified),CASE WHEN NOT r.qualified THEN btrim(_override_reason) ELSE NULL END,auth.uid());
  candidate_id:=r.candidate_id;RETURN NEXT;
 END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.admit_screening_candidates(uuid,uuid[],text,uuid,text,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.admit_screening_candidates(uuid,uuid[],text,uuid,text,text) TO authenticated;