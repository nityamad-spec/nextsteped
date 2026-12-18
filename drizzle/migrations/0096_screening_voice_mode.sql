ALTER TABLE public.screening_tests
  ADD COLUMN voice_mode text NOT NULL DEFAULT 'live'
  CONSTRAINT screening_tests_voice_mode_check CHECK (voice_mode IN ('live', 'recorded'));

COMMENT ON COLUMN public.screening_tests.voice_mode IS 'How spoken sections are answered: live (Bolna interviewer) or recorded (one browser recording per question). Editable after publishing; an attempt keeps the way it began.';