CREATE TABLE public.learning_path_diagnostics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  round_order integer NOT NULL CHECK (round_order >= 1),
  title text NOT NULL CHECK (length(btrim(title)) > 0),
  kind text NOT NULL CHECK (kind IN ('technical','behavioral','combination')),
  time_limit_minutes integer NOT NULL DEFAULT 45 CHECK (time_limit_minutes BETWEEN 5 AND 180),
  question_count integer NOT NULL DEFAULT 20 CHECK (question_count BETWEEN 2 AND 100),
  format_mix jsonb NOT NULL DEFAULT '{"mcq":60,"true_false":20,"short_answer":0,"coding":20}'::jsonb,
  voice_minutes integer NOT NULL DEFAULT 20 CHECK (voice_minutes BETWEEN 5 AND 60),
  agent_prompt text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learning_path_id, round_order) DEFERRABLE INITIALLY DEFERRED,
  UNIQUE (id, learning_path_id)
);
CREATE TABLE public.learning_path_diagnostic_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diagnostic_id uuid NOT NULL,
  learning_path_id uuid NOT NULL,
  format text NOT NULL CHECK (format IN ('mcq','true_false','short_answer','coding')),
  difficulty text NOT NULL CHECK (difficulty IN ('standard','easy','medium','hard')),
  prompt text NOT NULL CHECK (length(btrim(prompt)) > 0),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  answer text NOT NULL DEFAULT '',
  concept text NOT NULL DEFAULT '',
  module_id uuid REFERENCES public.learning_path_modules(id) ON DELETE SET NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (diagnostic_id, learning_path_id) REFERENCES public.learning_path_diagnostics(id, learning_path_id) ON DELETE CASCADE
);
CREATE TABLE public.learning_path_diagnostic_voice_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  diagnostic_id uuid NOT NULL,
  learning_path_id uuid NOT NULL,
  prompt text NOT NULL CHECK (length(btrim(prompt)) > 0),
  competency text NOT NULL DEFAULT '',
  criteria text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (diagnostic_id, learning_path_id) REFERENCES public.learning_path_diagnostics(id, learning_path_id) ON DELETE CASCADE
);
CREATE INDEX lpd_path_idx ON public.learning_path_diagnostics (learning_path_id);
CREATE INDEX lpdq_diag_idx ON public.learning_path_diagnostic_questions (diagnostic_id, learning_path_id);
CREATE INDEX lpdq_path_idx ON public.learning_path_diagnostic_questions (learning_path_id);
CREATE INDEX lpdq_module_idx ON public.learning_path_diagnostic_questions (module_id);
CREATE INDEX lpdv_diag_idx ON public.learning_path_diagnostic_voice_questions (diagnostic_id, learning_path_id);
CREATE INDEX lpdv_path_idx ON public.learning_path_diagnostic_voice_questions (learning_path_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_diagnostics, public.learning_path_diagnostic_questions, public.learning_path_diagnostic_voice_questions TO authenticated;
GRANT ALL ON public.learning_path_diagnostics, public.learning_path_diagnostic_questions, public.learning_path_diagnostic_voice_questions TO service_role;

ALTER TABLE public.learning_path_diagnostics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_path_diagnostic_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learning_path_diagnostic_voice_questions ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_employment_learning_path(_path_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM learning_paths p JOIN learning_path_types t ON t.id = p.type_id WHERE p.id = _path_id AND t.code = 'employment');
$$;

CREATE OR REPLACE FUNCTION public.learning_path_diagnostic_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_employment_learning_path(NEW.learning_path_id) THEN
    RAISE EXCEPTION 'Diagnostics can only be added to Employment pathways';
  END IF;
  IF TG_TABLE_NAME = 'learning_path_diagnostic_questions' AND NEW.module_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM learning_path_modules m WHERE m.id = NEW.module_id AND m.learning_path_id = NEW.learning_path_id) THEN
    RAISE EXCEPTION 'Question module must belong to the same pathway';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.learning_path_id <> OLD.learning_path_id THEN
    RAISE EXCEPTION 'Diagnostic pathway cannot change';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER lpd_guard BEFORE INSERT OR UPDATE ON public.learning_path_diagnostics FOR EACH ROW EXECUTE FUNCTION public.learning_path_diagnostic_guard();
CREATE TRIGGER lpdq_guard BEFORE INSERT OR UPDATE ON public.learning_path_diagnostic_questions FOR EACH ROW EXECUTE FUNCTION public.learning_path_diagnostic_guard();
CREATE TRIGGER lpdv_guard BEFORE INSERT OR UPDATE ON public.learning_path_diagnostic_voice_questions FOR EACH ROW EXECUTE FUNCTION public.learning_path_diagnostic_guard();

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['learning_path_diagnostics','learning_path_diagnostic_questions','learning_path_diagnostic_voice_questions'] LOOP
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_owner(learning_path_id) OR public.is_learning_path_teacher(learning_path_id, (SELECT auth.uid())))', t || '_select', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, ''diagnostic''))', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, ''diagnostic'')) WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, ''diagnostic''))', t || '_update', t);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id, ''diagnostic''))', t || '_delete', t);
  END LOOP;
END $$;

-- Atomic save: replaces the pathway's whole diagnostic set. Runs as caller so RLS applies.
CREATE OR REPLACE FUNCTION public.save_employment_diagnostics(_path_id uuid, _rounds jsonb)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r jsonb; q jsonb; i int := 0; j int; did uuid;
BEGIN
  IF NOT (public.is_admin(auth.uid()) OR public.can_edit_learning_path_step(_path_id, 'diagnostic')) THEN
    RAISE EXCEPTION 'Not allowed to edit diagnostics for this pathway';
  END IF;
  IF jsonb_typeof(_rounds) <> 'array' THEN RAISE EXCEPTION 'Rounds must be a list'; END IF;
  DELETE FROM learning_path_diagnostics WHERE learning_path_id = _path_id;
  FOR r IN SELECT * FROM jsonb_array_elements(_rounds) LOOP
    i := i + 1;
    INSERT INTO learning_path_diagnostics (id, learning_path_id, round_order, title, kind, time_limit_minutes, question_count, format_mix, voice_minutes, agent_prompt)
    VALUES (COALESCE(NULLIF(r->>'id','')::uuid, gen_random_uuid()), _path_id, i, r->>'title', r->>'kind',
      (r->>'timeLimitMinutes')::int, (r->>'questionCount')::int, COALESCE(r->'formatMix', '{}'::jsonb), (r->>'voiceMinutes')::int, COALESCE(r->>'agentPrompt',''))
    RETURNING id INTO did;
    j := 0;
    FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(r->'questions','[]'::jsonb)) LOOP
      j := j + 1;
      INSERT INTO learning_path_diagnostic_questions (id, diagnostic_id, learning_path_id, format, difficulty, prompt, options, answer, concept, module_id, sort_order)
      VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'format', q->>'difficulty', q->>'prompt',
        COALESCE(q->'options','[]'::jsonb), COALESCE(q->>'answer',''), COALESCE(q->>'concept',''), NULLIF(q->>'moduleId','')::uuid, j);
    END LOOP;
    j := 0;
    FOR q IN SELECT * FROM jsonb_array_elements(COALESCE(r->'voiceQuestions','[]'::jsonb)) LOOP
      j := j + 1;
      INSERT INTO learning_path_diagnostic_voice_questions (id, diagnostic_id, learning_path_id, prompt, competency, criteria, sort_order)
      VALUES (COALESCE(NULLIF(q->>'id','')::uuid, gen_random_uuid()), did, _path_id, q->>'prompt', COALESCE(q->>'competency',''), COALESCE(q->>'criteria',''), j);
    END LOOP;
  END LOOP;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_employment_diagnostics(uuid, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_employment_diagnostics(uuid, jsonb) TO authenticated;