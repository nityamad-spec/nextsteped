CREATE OR REPLACE FUNCTION public.screening_coding_tests_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_question_id uuid; v_kind text; v_status text;
BEGIN
  v_question_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.question_id ELSE NEW.question_id END;
  SELECT s.kind, t.status INTO v_kind, v_status
  FROM public.screening_questions q JOIN public.screening_sections s ON s.id = q.section_id
  JOIN public.screening_tests t ON t.id = s.test_id WHERE q.id = v_question_id;
  -- A nested FK cascade runs after the parent question's draft guard has passed.
  IF TG_OP = 'DELETE' AND NOT FOUND AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  IF v_kind IS DISTINCT FROM 'coding' THEN RAISE EXCEPTION 'Coding test cases belong only to coding questions'; END IF;
  IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
  IF TG_OP = 'UPDATE' AND NEW.question_id IS DISTINCT FROM OLD.question_id THEN
    RAISE EXCEPTION 'A coding test case cannot be moved to another question';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

-- Preserve all current authoring validation; only permit nested cleanup after
-- an already-authorized draft section deletion has removed the parent section.
DO $$
DECLARE definition text; anchor text := 'IF v_status IS DISTINCT FROM ''draft'' THEN';
BEGIN
  SELECT pg_get_functiondef('public.screening_questions_guard()'::regprocedure) INTO definition;
  IF strpos(definition,anchor)=0 THEN RAISE EXCEPTION 'Question guard update anchor not found'; END IF;
  definition := replace(definition,anchor,
    'IF TG_OP = ''DELETE'' AND NOT FOUND AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF; ' || anchor);
  EXECUTE definition;
END $$;

CREATE OR REPLACE FUNCTION public.delete_screening_set(_test_id uuid, _set_id text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sets jsonb; v_status text; v_next jsonb;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can manage screening sets'; END IF;
  SELECT status,sets INTO v_status,v_sets FROM public.screening_tests WHERE id=_test_id FOR UPDATE;
  IF v_status IS DISTINCT FROM 'draft' THEN RAISE EXCEPTION 'Only draft screening tests can be edited'; END IF;
  IF jsonb_array_length(v_sets)<=1 THEN RAISE EXCEPTION 'A screening test needs at least one set'; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(v_sets) x WHERE x.value->>'id'=_set_id) THEN RAISE EXCEPTION 'Set not found'; END IF;
  DELETE FROM public.screening_coding_tests ct USING public.screening_questions q, public.screening_sections s
    WHERE ct.question_id=q.id AND q.section_id=s.id AND s.test_id=_test_id AND q.set_id=_set_id;
  DELETE FROM public.screening_questions q USING public.screening_sections s
    WHERE q.section_id=s.id AND s.test_id=_test_id AND q.set_id=_set_id;
  SELECT jsonb_agg(x.value ORDER BY x.ord) INTO v_next
    FROM jsonb_array_elements(v_sets) WITH ORDINALITY x(value,ord) WHERE x.value->>'id'<>_set_id;
  UPDATE public.screening_tests SET sets=v_next WHERE id=_test_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.delete_screening_set(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.delete_screening_set(uuid,text) TO authenticated,service_role;

-- Persistent regression coverage; fixtures never survive this subtransaction.
DO $$
DECLARE admin uuid; t uuid; s uuid; q1 uuid; q2 uuid; q3 uuid; n integer;
BEGIN
 SELECT id INTO admin FROM public.profiles WHERE role='admin' LIMIT 1;
 IF admin IS NULL THEN RAISE EXCEPTION 'An admin is required for deletion regression verification'; END IF;
 BEGIN
  PERFORM set_config('request.jwt.claim.sub',admin::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',admin,'role','authenticated')::text,true);
  INSERT INTO public.screening_tests(title,sets) VALUES('__screening_deletion_regression','[{"id":"set_1","label":"Set 1"},{"id":"set_2","label":"Set 2"}]') RETURNING id INTO t;
  INSERT INTO public.screening_sections(test_id,title,kind,position,duration_minutes,weight_percent) VALUES(t,'Coding','coding',1,5,100) RETURNING id INTO s;
  INSERT INTO public.screening_questions(section_id,position,prompt,format,language,set_id) VALUES(s,1,'Keep this question','coding','python','set_1') RETURNING id INTO q1;
  INSERT INTO public.screening_questions(section_id,position,prompt,format,language,set_id) VALUES(s,1,'Delete this question','coding','python','set_2') RETURNING id INTO q2;
  INSERT INTO public.screening_coding_tests(question_id,position,label,expected_output) VALUES(q1,1,'Keep case','1'),(q2,1,'Delete case','2');
  BEGIN PERFORM public.delete_screening_set(t,'missing'); RAISE EXCEPTION 'Missing set accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Set not found' THEN RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  BEGIN PERFORM public.delete_screening_set(t,'set_2'); RAISE EXCEPTION 'Non-admin deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only admins can manage screening sets' THEN RAISE; END IF; END;
  PERFORM set_config('request.jwt.claim.sub',admin::text,true);
  PERFORM public.publish_screening_test(t);
  BEGIN PERFORM public.delete_screening_set(t,'set_2'); RAISE EXCEPTION 'Published set deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only draft screening tests can be edited' THEN RAISE; END IF; END;
  BEGIN DELETE FROM public.screening_questions WHERE id=q2; RAISE EXCEPTION 'Published question deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only draft screening tests can be edited' THEN RAISE; END IF; END;
  BEGIN DELETE FROM public.screening_coding_tests WHERE question_id=q2; RAISE EXCEPTION 'Published case deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only draft screening tests can be edited' THEN RAISE; END IF; END;
  BEGIN DELETE FROM public.screening_sections WHERE id=s; RAISE EXCEPTION 'Published section deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Only draft screening tests can be edited' THEN RAISE; END IF; END;
  PERFORM public.revert_screening_test_to_draft(t);
  PERFORM public.delete_screening_set(t,'set_2');
  IF EXISTS(SELECT 1 FROM public.screening_questions WHERE id=q2) OR EXISTS(SELECT 1 FROM public.screening_coding_tests WHERE question_id=q2) THEN RAISE EXCEPTION 'Set cleanup incomplete'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.screening_questions WHERE id=q1) OR NOT EXISTS(SELECT 1 FROM public.screening_coding_tests WHERE question_id=q1) THEN RAISE EXCEPTION 'Other set content changed'; END IF;
  SELECT jsonb_array_length(sets) INTO n FROM public.screening_tests WHERE id=t;
  IF n<>1 THEN RAISE EXCEPTION 'Set metadata not removed'; END IF;
  BEGIN PERFORM public.delete_screening_set(t,'set_1'); RAISE EXCEPTION 'Final set deletion accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'A screening test needs at least one set' THEN RAISE; END IF; END;
  INSERT INTO public.screening_questions(section_id,position,prompt,format,language) VALUES(s,2,'Individual deletion','coding','python') RETURNING id INTO q3;
  INSERT INTO public.screening_coding_tests(question_id,position,label,expected_output) VALUES(q3,1,'Individual case','3');
  DELETE FROM public.screening_questions WHERE id=q3;
  IF EXISTS(SELECT 1 FROM public.screening_coding_tests WHERE question_id=q3) THEN RAISE EXCEPTION 'Individual question cleanup incomplete'; END IF;
  DELETE FROM public.screening_sections WHERE id=s;
  IF EXISTS(SELECT 1 FROM public.screening_questions WHERE section_id=s) OR EXISTS(SELECT 1 FROM public.screening_coding_tests WHERE question_id=q1) THEN RAISE EXCEPTION 'Section cleanup incomplete'; END IF;
  RAISE EXCEPTION '__rollback_screening_deletion_regression';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'__rollback_screening_deletion_regression' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'Screening set/question/section deletion and access/lock regressions passed; fixtures rolled back';
END $$;