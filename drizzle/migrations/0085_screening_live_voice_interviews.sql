CREATE OR REPLACE FUNCTION public.screening_single_voice_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 -- Voice sections hold one or more interview questions per set; equal counts across sets are enforced by publish_screening_test.
 IF TG_TABLE_NAME='screening_tests' THEN
  IF NEW.status='published' AND OLD.status='draft' AND EXISTS(
   SELECT 1 FROM screening_sections s CROSS JOIN jsonb_array_elements(NEW.sets) x
   LEFT JOIN screening_questions q ON q.section_id=s.id AND q.set_id=x.value->>'id'
   WHERE s.test_id=NEW.id AND s.kind='voice'
   GROUP BY s.id,x.value HAVING count(q.id)<1
  ) THEN RAISE EXCEPTION 'Each voice section needs at least one interview question in every set'; END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE TABLE public.screening_voice_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 attempt_id uuid NOT NULL REFERENCES public.screening_attempts(id) ON DELETE CASCADE,
 section_id uuid NOT NULL REFERENCES public.screening_sections(id) ON DELETE CASCADE,
 call_number smallint NOT NULL CHECK (call_number BETWEEN 1 AND 20),
 bolna_agent_id text NOT NULL,
 call_id text,
 started_at timestamptz NOT NULL DEFAULT now(),
 connected_at timestamptz,
 ended_at timestamptz,
 bolna_status text,
 transcript text,
 duration_seconds integer,
 recording_path text,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT screening_voice_calls_attempt_section_number_uq UNIQUE (attempt_id, section_id, call_number)
);
CREATE INDEX screening_voice_calls_section_idx ON public.screening_voice_calls (section_id);

GRANT SELECT ON public.screening_voice_calls TO authenticated;
GRANT ALL ON public.screening_voice_calls TO service_role;
ALTER TABLE public.screening_voice_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read screening voice calls" ON public.screening_voice_calls FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));