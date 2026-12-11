ALTER TABLE public.screening_candidates
  ADD COLUMN invited_at timestamptz,
  ADD COLUMN invite_count integer NOT NULL DEFAULT 0 CHECK (invite_count >= 0);

COMMENT ON COLUMN public.screening_candidates.invited_at IS 'When the most recent screening invitation email was successfully queued.';
COMMENT ON COLUMN public.screening_candidates.invite_count IS 'Number of screening invitation emails successfully queued for this candidate.';