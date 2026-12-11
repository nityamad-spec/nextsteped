CREATE OR REPLACE FUNCTION public.screening_tests_publish_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'draft';
    RETURN NEW;
  END IF;
  IF NEW.status = 'published' AND OLD.status IS DISTINCT FROM 'published'
     AND current_setting('app.screening_publish', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Use validated publishing for screening tests';
  END IF;
  IF OLD.status IS DISTINCT FROM 'draft' AND NEW.status = 'draft' THEN
    RAISE EXCEPTION 'Published or closed screening tests cannot return to draft';
  END IF;
  IF OLD.status = 'closed' AND NEW.status IS DISTINCT FROM 'closed' THEN
    RAISE EXCEPTION 'A closed screening test cannot be reopened';
  END IF;
  IF OLD.status IS DISTINCT FROM 'draft' AND ROW(
    NEW.title, NEW.description, NEW.instructions, NEW.duration_minutes,
    NEW.ranking_criteria, NEW.window_start, NEW.window_end
  ) IS DISTINCT FROM ROW(
    OLD.title, OLD.description, OLD.instructions, OLD.duration_minutes,
    OLD.ranking_criteria, OLD.window_start, OLD.window_end
  ) THEN
    RAISE EXCEPTION 'Only draft screening test settings can be edited';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS screening_tests_publish_guard ON public.screening_tests;
CREATE TRIGGER screening_tests_publish_guard BEFORE INSERT OR UPDATE ON public.screening_tests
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
  IF TG_OP = 'UPDATE' AND NEW.kind IS DISTINCT FROM OLD.kind
     AND EXISTS (SELECT 1 FROM public.screening_questions q WHERE q.section_id = OLD.id) THEN
    RAISE EXCEPTION 'A section containing questions cannot change type';
  END IF;
  IF TG_OP IN ('INSERT','UPDATE') THEN NEW.updated_at := now(); END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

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
    IF NEW.correct_option_id IS NULL OR NEW.correct_option_id !~ '^opt_[1-8]$'
       OR substring(NEW.correct_option_id from 5)::integer > jsonb_array_length(NEW.options) THEN
      RAISE EXCEPTION 'Choose a valid correct option';
    END IF;
  ELSIF NEW.format = 'true_false' THEN
    IF NEW.options <> '["True","False"]'::jsonb OR NEW.correct_option_id IS NULL OR NEW.correct_option_id NOT IN ('opt_1','opt_2') THEN
      RAISE EXCEPTION 'True/False questions must use canonical True and False options';
    END IF;
  ELSIF NEW.format = 'short_answer' THEN
    IF NULLIF(btrim(NEW.correct_answer), '') IS NULL THEN RAISE EXCEPTION 'Short answer questions need a reference answer'; END IF;
  ELSIF NEW.format = 'coding' THEN
    IF NEW.language IS DISTINCT FROM 'python' THEN RAISE EXCEPTION 'Screening coding questions currently support Python only'; END IF;
  ELSIF NEW.format = 'voice' THEN
    IF NEW.time_limit_seconds IS NULL OR NEW.time_limit_seconds NOT BETWEEN 15 AND 300 THEN RAISE EXCEPTION 'Voice responses need a 15 to 300 second limit'; END IF;
    IF NULLIF(btrim(NEW.rubric_criteria), '') IS NULL THEN RAISE EXCEPTION 'Voice questions need rubric guidance'; END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;