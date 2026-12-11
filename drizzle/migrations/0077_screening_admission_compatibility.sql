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
  IF NOT EXISTS(SELECT 1 FROM learning_paths WHERE id=_target_id AND status='published' AND type_id IS NOT NULL) THEN RAISE EXCEPTION 'Select a published, configured pathway'; END IF;
 ELSE RAISE EXCEPTION 'Invalid target type'; END IF;
 IF EXISTS(SELECT 1 FROM screening_results(_test_id) WHERE evaluation_status<>'completed') THEN RAISE EXCEPTION 'Finish evaluating all submitted attempts before admission'; END IF;
 IF EXISTS(SELECT 1 FROM unnest(_candidate_ids) x WHERE NOT EXISTS(SELECT 1 FROM screening_results(_test_id) z WHERE z.candidate_id=x AND z.evaluation_status='completed')) THEN RAISE EXCEPTION 'Only evaluated submitted candidates may be admitted'; END IF;
 FOR r IN SELECT * FROM screening_results(_test_id) WHERE screening_results.candidate_id=ANY(_candidate_ids) LOOP
  IF NOT r.qualified AND length(btrim(coalesce(_override_reason,''))) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'A reason is required to admit outside the cutoff'; END IF;
  IF EXISTS(SELECT 1 FROM screening_admissions x WHERE x.candidate_id=r.candidate_id AND x.target_type=_target_type AND x.target_id=_target_id) THEN candidate_id:=r.candidate_id;outcome:='already_admitted';RETURN NEXT;CONTINUE; END IF;
  student:=NULL;
  SELECT p.id INTO student FROM profiles p WHERE lower(p.email)=lower(r.email) AND p.role='student' AND p.suspended_at IS NULL ORDER BY p.created_at LIMIT 1;
  SELECT EXISTS(SELECT 1 FROM profiles p WHERE lower(p.email)=lower(r.email) AND (p.role<>'student' OR p.suspended_at IS NOT NULL)) INTO has_role_conflict;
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