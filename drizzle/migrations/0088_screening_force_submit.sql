-- Mirrors supabase/functions/_shared/screening-timing.ts: 300 s break + 15 s grace.
CREATE OR REPLACE FUNCTION public.screening_expired_candidates(_test_id uuid)
 RETURNS SETOF uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can review screening attempts'; END IF;
 RETURN QUERY
 SELECT a.candidate_id
 FROM screening_attempts a
 JOIN screening_tests t ON t.id = a.test_id
 LEFT JOIN LATERAL (SELECT sa.deadline FROM screening_section_attempts sa WHERE sa.attempt_id = a.id AND sa.completed_at IS NULL ORDER BY sa.started_at DESC LIMIT 1) o ON true
 LEFT JOIN LATERAL (SELECT max(sa.completed_at) done FROM screening_section_attempts sa WHERE sa.attempt_id = a.id) d ON true
 WHERE a.test_id = _test_id AND a.status = 'active'
   AND (coalesce(o.deadline, d.done) + interval '315 seconds' < now()
        OR (o.deadline IS NULL AND t.window_end IS NOT NULL AND t.window_end < now()));
END $function$;

CREATE OR REPLACE FUNCTION public.force_submit_screening_attempts(_candidate_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_attempts uuid[]; v_candidates uuid[];
BEGIN
 IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can submit screening attempts'; END IF;
 SELECT array_agg(x.id), array_agg(x.candidate_id) INTO v_attempts, v_candidates
 FROM (SELECT id, candidate_id FROM screening_attempts WHERE candidate_id = ANY(_candidate_ids) AND status = 'active' FOR UPDATE) x;
 IF v_attempts IS NULL THEN RETURN 0; END IF;
 -- A section never completes later than its own deadline.
 UPDATE screening_section_attempts SET completed_at = least(now(), deadline) WHERE attempt_id = ANY(v_attempts) AND completed_at IS NULL;
 UPDATE screening_voice_calls SET ended_at = now(), updated_at = now() WHERE attempt_id = ANY(v_attempts) AND ended_at IS NULL;
 UPDATE screening_attempts a SET status = 'submitted',
   submitted_at = coalesce((SELECT max(sa.completed_at) FROM screening_section_attempts sa WHERE sa.attempt_id = a.id), now())
 WHERE a.id = ANY(v_attempts);
 UPDATE screening_candidates SET status = 'submitted' WHERE id = ANY(v_candidates);
 RETURN array_length(v_attempts, 1);
END $function$;

REVOKE EXECUTE ON FUNCTION public.screening_expired_candidates(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.force_submit_screening_attempts(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.screening_expired_candidates(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.force_submit_screening_attempts(uuid[]) TO authenticated, service_role;