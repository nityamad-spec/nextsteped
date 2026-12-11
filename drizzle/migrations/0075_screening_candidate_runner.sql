CREATE TABLE public.screening_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  candidate_id uuid NOT NULL REFERENCES public.screening_candidates(id) ON DELETE CASCADE,
  test_id uuid NOT NULL REFERENCES public.screening_tests(id) ON DELETE CASCADE,
  attempt_number integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','submitted','voided','archived')),
  session_token_hash text,
  current_position integer NOT NULL DEFAULT 1,
  warning_count integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  voided_at timestamptz,
  archived_at timestamptz,
  archived_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (candidate_id, attempt_number)
);
CREATE UNIQUE INDEX screening_attempts_one_open_uq ON public.screening_attempts (candidate_id) WHERE status <> 'archived';
CREATE INDEX screening_attempts_test_idx ON public.screening_attempts (test_id, status);
CREATE INDEX screening_attempts_token_idx ON public.screening_attempts (session_token_hash);

CREATE TABLE public.screening_section_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
  section_id uuid NOT NULL REFERENCES public.screening_sections(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  deadline timestamptz NOT NULL,
  completed_at timestamptz,
  UNIQUE (attempt_id, section_id)
);
CREATE INDEX screening_section_attempts_section_idx ON public.screening_section_attempts (section_id);

CREATE TABLE public.screening_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.screening_questions(id) ON DELETE CASCADE,
  selected_option_id text,
  answer_text text CHECK (answer_text IS NULL OR length(answer_text) <= 20000),
  code text CHECK (code IS NULL OR length(code) <= 50000),
  language text CHECK (language IS NULL OR language IN ('python','cpp','java','javascript','go','rust')),
  audio_path text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (attempt_id, question_id)
);
CREATE INDEX screening_answers_question_idx ON public.screening_answers (question_id);

CREATE TABLE public.screening_violations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('tab_hidden','window_blur','fullscreen_exit','page_hide')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX screening_violations_attempt_idx ON public.screening_violations (attempt_id, created_at);

GRANT SELECT ON public.screening_attempts, public.screening_section_attempts, public.screening_answers, public.screening_violations TO authenticated;
GRANT ALL ON public.screening_attempts, public.screening_section_attempts, public.screening_answers, public.screening_violations TO service_role;
ALTER TABLE public.screening_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_section_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.screening_violations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read screening attempts" ON public.screening_attempts FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Admins read screening section attempts" ON public.screening_section_attempts FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Admins read screening answers" ON public.screening_answers FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));
CREATE POLICY "Admins read screening violations" ON public.screening_violations FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));

-- Admin: archive a locked attempt so the candidate restarts from Section 1.
CREATE OR REPLACE FUNCTION public.allow_screening_retake(_candidate_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n integer;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can allow retakes'; END IF;
  UPDATE screening_attempts SET status = 'archived', archived_at = now(), archived_by = auth.uid(), session_token_hash = NULL
   WHERE candidate_id = ANY(_candidate_ids) AND status = 'voided';
  GET DIAGNOSTICS n = ROW_COUNT;
  UPDATE screening_candidates SET status = 'verified' WHERE id = ANY(_candidate_ids) AND status = 'voided';
  RETURN n;
END $$;
REVOKE EXECUTE ON FUNCTION public.allow_screening_retake(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.allow_screening_retake(uuid[]) TO authenticated;

CREATE POLICY "Admins read screening audio" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'screening-audio' AND (select public.is_admin((select auth.uid()))));