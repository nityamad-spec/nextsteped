ALTER TABLE public.screening_section_attempts
  ADD COLUMN question_position integer NOT NULL DEFAULT 1 CHECK (question_position >= 1);
COMMENT ON COLUMN public.screening_section_attempts.question_position IS 'Forward-only pointer: 1-based place of the only question the candidate may currently see or answer in this section.';