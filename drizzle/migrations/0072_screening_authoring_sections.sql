CREATE TABLE public.screening_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id uuid NOT NULL REFERENCES public.screening_tests(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  kind text NOT NULL CHECK (kind IN ('aptitude','coding','voice')),
  position integer NOT NULL CHECK (position >= 1),
  duration_minutes integer NOT NULL CHECK (duration_minutes BETWEEN 1 AND 600),
  weight_percent numeric(5,2) NOT NULL CHECK (weight_percent > 0 AND weight_percent <= 100),
  minimum_score numeric(5,2) CHECK (minimum_score IS NULL OR (minimum_score >= 0 AND minimum_score <= 100)),
  instructions text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (test_id, position)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.screening_sections TO authenticated;
GRANT ALL ON public.screening_sections TO service_role;
ALTER TABLE public.screening_sections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage screening sections" ON public.screening_sections FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_sections_test_position_idx ON public.screening_sections (test_id, position);

CREATE TABLE public.screening_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_id uuid NOT NULL REFERENCES public.screening_sections(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  prompt text NOT NULL CHECK (length(btrim(prompt)) BETWEEN 1 AND 20000),
  format text NOT NULL CHECK (format IN ('mcq','true_false','short_answer','coding','voice')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_option_id text,
  correct_answer text,
  language text CHECK (language IS NULL OR language = 'python'),
  starter_code text,
  time_limit_seconds integer CHECK (time_limit_seconds IS NULL OR time_limit_seconds BETWEEN 15 AND 300),
  rubric_criteria text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (section_id, position)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.screening_questions TO authenticated;
GRANT ALL ON public.screening_questions TO service_role;
ALTER TABLE public.screening_questions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage screening questions" ON public.screening_questions FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_questions_section_position_idx ON public.screening_questions (section_id, position);

CREATE TABLE public.screening_coding_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.screening_questions(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  label text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 160),
  input text NOT NULL DEFAULT '',
  expected_output text NOT NULL,
  is_sample boolean NOT NULL DEFAULT false,
  points numeric(7,2) NOT NULL DEFAULT 1 CHECK (points > 0 AND points <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, position)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.screening_coding_tests TO authenticated;
GRANT ALL ON public.screening_coding_tests TO service_role;
ALTER TABLE public.screening_coding_tests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage screening coding tests" ON public.screening_coding_tests FOR ALL TO authenticated
  USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE INDEX screening_coding_tests_question_position_idx ON public.screening_coding_tests (question_id, position);

CREATE OR REPLACE FUNCTION public.screening_touch_updated_at() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.screening_tests_publish_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
     AND current_setting('app.screening_publish', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Use validated publishing for screening tests';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER screening_tests_publish_guard BEFORE UPDATE ON public.screening_tests
FOR EACH ROW EXECUTE FUNCTION public.screening_tests_publish_guard();

CREATE OR REPLACE FUNCTION public.screening_sections_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_test_id uuid; v_status text;
BEGIN
  v_test_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.test_id ELSE NEW.test_id END;
  SELECT status INTO v_status FROM public.screening_tests WHERE id = v_test_id;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Only draft screening tests can be edited';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.test_id IS DISTINCT FROM OLD.test_id THEN
    RAISE EXCEPTION 'A screening section cannot be moved to another test';
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN NEW.updated_at := now(); END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER screening_sections_guard BEFORE INSERT OR UPDATE OR DELETE ON public.screening_sections
FOR EACH ROW EXECUTE FUNCTION public.screening_sections_guard();

CREATE OR REPLACE FUNCTION public.screening_sync_section_duration() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_test_id uuid; v_total integer;
BEGIN
  v_test_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.test_id ELSE NEW.test_id END;
  SELECT sum(duration_minutes) INTO v_total FROM public.screening_sections WHERE test_id = v_test_id;
  IF v_total BETWEEN 5 AND 600 THEN
    UPDATE public.screening_tests SET duration_minutes = v_total, updated_at = now() WHERE id = v_test_id AND status = 'draft';
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER screening_sync_section_duration AFTER INSERT OR UPDATE OR DELETE ON public.screening_sections
FOR EACH ROW EXECUTE FUNCTION public.screening_sync_section_duration();

CREATE OR REPLACE FUNCTION public.screening_questions_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_section_id uuid; v_kind text; v_status text; v_count integer;
BEGIN
  v_section_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.section_id ELSE NEW.section_id END;
  SELECT s.kind, t.status INTO v_kind, v_status
  FROM public.screening_sections s JOIN public.screening_tests t ON t.id = s.test_id
  WHERE s.id = v_section_id;
  IF v_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Only draft screening tests can be edited';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  IF TG_OP = 'UPDATE' AND NEW.section_id IS DISTINCT FROM OLD.section_id THEN
    RAISE EXCEPTION 'A screening question cannot be moved to another section';
  END IF;
  IF (v_kind = 'aptitude' AND NEW.format NOT IN ('mcq','true_false','short_answer'))
     OR (v_kind = 'coding' AND NEW.format <> 'coding')
     OR (v_kind = 'voice' AND NEW.format <> 'voice') THEN
    RAISE EXCEPTION 'Question format does not match its section';
  END IF;
  IF NEW.format = 'mcq' THEN
    IF jsonb_typeof(NEW.options) <> 'array' OR jsonb_array_length(NEW.options) NOT BETWEEN 2 AND 8 THEN
      RAISE EXCEPTION 'Multiple choice questions need 2 to 8 options';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements_text(NEW.options) o WHERE jsonb_typeof(o.value) <> 'string' OR btrim(o.value #>> '{}') = '') THEN
      RAISE EXCEPTION 'Multiple choice options must be nonblank text';
    END IF;
    SELECT count(*) INTO v_count FROM (SELECT lower(btrim(value)) AS option_text FROM jsonb_array_elements_text(NEW.options)) o GROUP BY option_text HAVING count(*) > 1;
    IF v_count IS NOT NULL THEN RAISE EXCEPTION 'Multiple choice options must be unique'; END IF;
    IF NEW.correct_option_id !~ '^opt_[1-8]$' OR substring(NEW.correct_option_id from 5)::integer > jsonb_array_length(NEW.options) THEN
      RAISE EXCEPTION 'Choose a valid correct option';
    END IF;
  ELSIF NEW.format = 'true_false' THEN
    IF NEW.options <> '["True","False"]'::jsonb OR NEW.correct_option_id NOT IN ('opt_1','opt_2') THEN
      RAISE EXCEPTION 'True/False questions must use canonical True and False options';
    END IF;
  ELSIF NEW.format = 'short_answer' THEN
    IF NULLIF(btrim(NEW.correct_answer), '') IS NULL THEN RAISE EXCEPTION 'Short answer questions need a reference answer'; END IF;
  ELSIF NEW.format = 'coding' THEN
    IF NEW.language IS DISTINCT FROM 'python' THEN RAISE EXCEPTION 'Screening coding questions currently support Python only'; END IF;
  ELSIF NEW.format = 'voice' THEN
    IF NEW.time_limit_seconds NOT BETWEEN 15 AND 300 THEN RAISE EXCEPTION 'Voice responses need a 15 to 300 second limit'; END IF;
    IF NULLIF(btrim(NEW.rubric_criteria), '') IS NULL THEN RAISE EXCEPTION 'Voice questions need rubric guidance'; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER screening_questions_guard BEFORE INSERT OR UPDATE OR DELETE ON public.screening_questions
FOR EACH ROW EXECUTE FUNCTION public.screening_questions_guard();

CREATE OR REPLACE FUNCTION public.screening_coding_tests_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_question_id uuid; v_kind text; v_status text;
BEGIN
  v_question_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.question_id ELSE NEW.question_id END;
  SELECT s.kind, t.status INTO v_kind, v_status
  FROM public.screening_questions q JOIN public.screening_sections s ON s.id = q.section_id
  JOIN public.screening_tests t ON t.id = s.test_id WHERE q.id = v_question_id;
  IF v_kind IS DISTINCT FROM 'coding' THEN RAISE EXCEPTION 'Coding test cases belong only to coding questions'; END IF;
  IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.question_id IS DISTINCT FROM OLD.question_id THEN
    RAISE EXCEPTION 'A coding test case cannot be moved to another question';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER screening_coding_tests_guard BEFORE INSERT OR UPDATE OR DELETE ON public.screening_coding_tests
FOR EACH ROW EXECUTE FUNCTION public.screening_coding_tests_guard();

CREATE OR REPLACE FUNCTION public.publish_screening_test(_test_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_status text; v_total_time integer; v_weight numeric; v_bad_sections integer; v_bad_coding integer;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can publish screening tests'; END IF;
  SELECT status INTO v_status FROM public.screening_tests WHERE id = _test_id FOR UPDATE;
  IF v_status IS NULL THEN RAISE EXCEPTION 'Screening test not found'; END IF;
  IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only a draft screening test can be published'; END IF;
  SELECT count(*), coalesce(sum(duration_minutes),0), coalesce(sum(weight_percent),0)
    INTO v_bad_sections, v_total_time, v_weight FROM public.screening_sections WHERE test_id = _test_id;
  IF v_bad_sections = 0 THEN RAISE EXCEPTION 'Add at least one section before publishing'; END IF;
  IF v_total_time NOT BETWEEN 5 AND 600 THEN RAISE EXCEPTION 'Combined section time must be between 5 and 600 minutes'; END IF;
  IF v_weight <> 100 THEN RAISE EXCEPTION 'Section weights must total exactly 100 percent'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.screening_sections s
    WHERE s.test_id = _test_id AND NOT EXISTS (SELECT 1 FROM public.screening_questions q WHERE q.section_id = s.id)
  ) THEN RAISE EXCEPTION 'Every section needs at least one question'; END IF;
  SELECT count(*) INTO v_bad_coding
  FROM public.screening_questions q JOIN public.screening_sections s ON s.id = q.section_id
  WHERE s.test_id = _test_id AND q.format = 'coding' AND (
    NOT EXISTS (SELECT 1 FROM public.screening_coding_tests c WHERE c.question_id = q.id)
    OR NOT EXISTS (SELECT 1 FROM public.screening_coding_tests c WHERE c.question_id = q.id AND NOT c.is_sample)
  );
  IF v_bad_coding > 0 THEN RAISE EXCEPTION 'Every coding question needs at least one test case and one private test case'; END IF;
  PERFORM set_config('app.screening_publish', 'on', true);
  UPDATE public.screening_tests SET status = 'published', duration_minutes = v_total_time, updated_at = now() WHERE id = _test_id;
  PERFORM set_config('app.screening_publish', 'off', true);
END $$;
REVOKE EXECUTE ON FUNCTION public.publish_screening_test(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.publish_screening_test(uuid) TO authenticated, service_role;