CREATE OR REPLACE FUNCTION public.student_path_diagnostics()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE uid uuid := auth.uid(); em text := lower(coalesce(auth.jwt()->>'email',''));
BEGIN
  IF uid IS NULL THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object('pathId', p.id, 'pathTitle', p.name, 'rounds', (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'id', d.id, 'order', d.round_order, 'title', d.title, 'kind', d.kind,
        'timeLimitMinutes', d.time_limit_minutes, 'voiceMinutes', d.voice_minutes, 'questionCount', d.question_count,
        'status', COALESCE(a.status, 'not_started'), 'score', a.technical_score,
        'access', COALESCE(g.status, CASE WHEN d.round_order = 1 THEN 'unlocked' ELSE 'locked' END),
        'unlocked', public.can_student_start_round(p.id, d.id, uid) OR a.status = 'completed'
      ) ORDER BY d.round_order), '[]'::jsonb)
      FROM learning_path_diagnostics d
      LEFT JOIN learning_path_diagnostic_attempts a ON a.diagnostic_id = d.id AND a.student_id = uid
      LEFT JOIN learning_path_diagnostic_access g ON g.diagnostic_id = d.id AND g.student_id = uid
      WHERE d.learning_path_id = p.id)) ORDER BY p.name)
    FROM learning_paths p
    WHERE public.is_employment_learning_path(p.id)
      AND EXISTS (SELECT 1 FROM learning_path_roster r WHERE r.learning_path_id = p.id AND r.email = em)
      AND EXISTS (SELECT 1 FROM learning_path_diagnostics d WHERE d.learning_path_id = p.id)
  ), '[]'::jsonb);
END $function$;