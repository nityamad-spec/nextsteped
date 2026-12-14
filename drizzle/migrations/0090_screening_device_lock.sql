ALTER TABLE public.screening_attempts
  ADD COLUMN device_hash text,
  ADD COLUMN page_id text,
  ADD COLUMN left_at timestamptz,
  ADD COLUMN closed_reason text CHECK (closed_reason IN ('left_window', 'other_device'));
COMMENT ON COLUMN public.screening_attempts.device_hash IS 'SHA-256 of the browser key the attempt is tied to from sign-in; another browser or device closes the attempt.';
COMMENT ON COLUMN public.screening_attempts.page_id IS 'The page load currently showing the test; a leave report from an older page is ignored.';
COMMENT ON COLUMN public.screening_attempts.left_at IS 'When the current page was closed or reloaded; cleared when it reopens within the allowance.';
COMMENT ON COLUMN public.screening_attempts.closed_reason IS 'Why the attempt was submitted early by the one-device rule; null for ordinary submissions.';

-- Admin: set a locked or submitted attempt aside so the candidate restarts from Section 1.
CREATE OR REPLACE FUNCTION public.allow_screening_retake(_candidate_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can allow retakes'; END IF;
  UPDATE screening_voice_calls SET ended_at = now(), updated_at = now()
   WHERE ended_at IS NULL AND attempt_id IN (SELECT id FROM screening_attempts WHERE candidate_id = ANY(_candidate_ids) AND status IN ('voided', 'submitted'));
  UPDATE screening_attempts SET status = 'archived', archived_at = now(), archived_by = auth.uid(), session_token_hash = NULL
   WHERE candidate_id = ANY(_candidate_ids) AND status IN ('voided', 'submitted');
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE screening_candidates SET status = 'verified' WHERE id = ANY(_candidate_ids) AND status IN ('voided', 'submitted');
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.allow_screening_retake(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.allow_screening_retake(uuid[]) TO authenticated;

-- Mirrors screening-timing.ts (300 s break + 15 s) and screening-device.ts (30 s reopen allowance + 15 s).
CREATE OR REPLACE FUNCTION public.screening_expired_candidates(_test_id uuid)
RETURNS SETOF uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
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
        OR (o.deadline IS NULL AND t.window_end IS NOT NULL AND t.window_end < now())
        OR (a.left_at + interval '45 seconds' < now()
            AND EXISTS (SELECT 1 FROM screening_section_attempts sa WHERE sa.attempt_id = a.id)));
END $$;
REVOKE EXECUTE ON FUNCTION public.screening_expired_candidates(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.screening_expired_candidates(uuid) TO authenticated;