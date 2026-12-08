-- Executed by the enrollment-code migration. All fixtures roll back.
DO $$
DECLARE
  owner_id uuid;
  course_id uuid := gen_random_uuid();
  path_id uuid := gen_random_uuid();
  code_a text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  code_b text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  violated text;
BEGIN
  SELECT teacher_id INTO owner_id FROM public.courses LIMIT 1;
  IF owner_id IS NULL THEN RAISE EXCEPTION 'Enrollment regression requires a course owner'; END IF;
  BEGIN
    INSERT INTO public.courses(id, teacher_id, name, term, enrollment_code)
    VALUES(course_id, owner_id, 'Enrollment uniqueness rollback fixture', 'First Semester', lower(code_a));
    -- Rule 1: no two academic courses may share a code, including case variants.
    BEGIN
      INSERT INTO public.courses(teacher_id, name, term, enrollment_code)
      VALUES(owner_id, 'Duplicate course rollback fixture', 'First Semester', code_a);
      RAISE EXCEPTION 'Duplicate academic code accepted';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
      IF violated <> 'enrollment_code_registry_pkey' THEN RAISE; END IF;
    END;
    -- Rule 2: a pathway cannot reuse an academic code, even with whitespace.
    BEGIN
      INSERT INTO public.learning_paths(name, created_by, enrollment_code)
      VALUES('Cross-catalog rollback fixture', owner_id, ' ' || code_a || ' ');
      RAISE EXCEPTION 'Cross-catalog duplicate accepted';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
      IF violated <> 'enrollment_code_registry_pkey' THEN RAISE; END IF;
    END;
    INSERT INTO public.learning_paths(id, name, created_by, enrollment_code)
    VALUES(path_id, 'Path enrollment rollback fixture', owner_id, code_b);
    -- Rule 3: pathways cannot duplicate other pathways either.
    BEGIN
      INSERT INTO public.learning_paths(name, created_by, enrollment_code)
      VALUES('Duplicate pathway rollback fixture', owner_id, lower(code_b));
      RAISE EXCEPTION 'Duplicate pathway code accepted';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
      IF violated <> 'enrollment_code_registry_pkey' THEN RAISE; END IF;
    END;
    -- Rule 4: changing a course code cannot shadow an existing pathway.
    BEGIN
      UPDATE public.courses SET enrollment_code = lower(code_b) WHERE id = course_id;
      RAISE EXCEPTION 'Duplicate course-code update accepted';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
      IF violated <> 'enrollment_code_registry_pkey' THEN RAISE; END IF;
    END;
    -- Rule 5: changing a pathway code cannot shadow an existing course.
    BEGIN
      UPDATE public.learning_paths SET enrollment_code = code_a WHERE id = path_id;
      RAISE EXCEPTION 'Duplicate pathway-code update accepted';
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
      IF violated <> 'enrollment_code_registry_pkey' THEN RAISE; END IF;
    END;
    -- Rule 6: existing code spelling remains unchanged.
    IF (SELECT enrollment_code FROM public.courses WHERE id = course_id) <> lower(code_a)
       OR (SELECT enrollment_code FROM public.learning_paths WHERE id = path_id) <> code_b THEN
      RAISE EXCEPTION 'Existing code spelling changed';
    END IF;
    -- Rule 7: nullable pathway codes remain supported and release their reservation.
    UPDATE public.learning_paths SET enrollment_code = NULL WHERE id = path_id;
    IF EXISTS(SELECT 1 FROM public.enrollment_code_registry WHERE entity_id = path_id) THEN
      RAISE EXCEPTION 'Null code retained reservation';
    END IF;
    UPDATE public.courses SET enrollment_code = code_b WHERE id = course_id;
    IF EXISTS(SELECT 1 FROM public.enrollment_code_registry WHERE code = lower(code_a)) THEN
      RAISE EXCEPTION 'Old code reservation was not released';
    END IF;
    RAISE EXCEPTION 'enrollment_fixture_rollback' USING ERRCODE = 'P0002';
  EXCEPTION WHEN SQLSTATE 'P0002' THEN
    IF SQLERRM <> 'enrollment_fixture_rollback' THEN RAISE; END IF;
  END;
  IF EXISTS(SELECT 1 FROM public.courses WHERE id = course_id)
     OR EXISTS(SELECT 1 FROM public.learning_paths WHERE id = path_id)
     OR EXISTS(SELECT 1 FROM public.enrollment_code_registry WHERE entity_id IN (course_id, path_id)) THEN
    RAISE EXCEPTION 'Enrollment fixtures were retained';
  END IF;
  RAISE NOTICE 'Seven enrollment-code regression checks passed; all fixtures rolled back';
END;
$$;