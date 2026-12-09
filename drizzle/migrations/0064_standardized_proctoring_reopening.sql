CREATE OR REPLACE FUNCTION public.academic_void_mutex(_course uuid, _student uuid) RETURNS void LANGUAGE sql VOLATILE SET search_path = public AS $$ SELECT pg_advisory_xact_lock(hashtextextended('academic-proctoring:' || _course::text || ':' || _student::text,0)); $$;
REVOKE ALL ON FUNCTION public.academic_void_mutex(uuid,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.active_assessment_void_count(_course_id uuid, _student_id uuid, _assessment_type text, _ref_key text DEFAULT NULL) RETURNS integer LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT count(*)::int FROM public.assessment_attempt_voids WHERE course_id=_course_id AND student_id=_student_id AND assessment_type=_assessment_type AND ref_key IS NOT DISTINCT FROM _ref_key AND cleared_at IS NULL; $$;
REVOKE ALL ON FUNCTION public.active_assessment_void_count(uuid,uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.active_assessment_void_count(uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.guard_academic_void_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NOT NULL AND (NEW.student_id <> auth.uid() OR NOT public.is_active_student(NEW.course_id,auth.uid())) THEN RAISE EXCEPTION 'Only an enrolled student may record their own violation' USING ERRCODE='42501'; END IF;
 IF NEW.assessment_type NOT IN ('diagnostic','weekly_quiz','exam') OR (NEW.assessment_type='diagnostic' AND NEW.ref_key IS NOT NULL) OR (NEW.assessment_type='weekly_quiz' AND (NEW.ref_key IS NULL OR NEW.ref_key !~ '^[1-9][0-9]*$')) THEN RAISE EXCEPTION 'Invalid assessment target'; END IF;
 IF NEW.assessment_type='exam' AND NEW.ref_key IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.course_exams WHERE id::text=NEW.ref_key AND course_id=NEW.course_id) THEN RAISE EXCEPTION 'Exam belongs to another course'; END IF;
 PERFORM public.academic_void_mutex(NEW.course_id,NEW.student_id);
 IF auth.uid() IS NOT NULL THEN NEW.created_at:=now(); NEW.cleared_at:=NULL; NEW.cleared_by:=NULL; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER academic_void_insert_guard BEFORE INSERT ON public.assessment_attempt_voids FOR EACH ROW EXECUTE FUNCTION public.guard_academic_void_insert();

CREATE OR REPLACE FUNCTION public.record_academic_assessment_void(_course_id uuid,_assessment_type text,_ref_key text DEFAULT NULL,_reason text DEFAULT 'focus_lost') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_active_student(_course_id,auth.uid()) THEN RAISE EXCEPTION 'Not enrolled in this course' USING ERRCODE='42501'; END IF;
 PERFORM public.academic_void_mutex(_course_id,auth.uid());
 INSERT INTO public.assessment_attempt_voids(course_id,student_id,assessment_type,ref_key,reason) VALUES(_course_id,auth.uid(),_assessment_type,_ref_key,left(coalesce(nullif(btrim(_reason),''),'focus_lost'),80));
 n:=public.active_assessment_void_count(_course_id,auth.uid(),_assessment_type,_ref_key);
 RETURN jsonb_build_object('voidCount',n,'locked',n>=2);
END $$;
REVOKE ALL ON FUNCTION public.record_academic_assessment_void(uuid,text,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.record_academic_assessment_void(uuid,text,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.clear_academic_assessment_voids(_course_id uuid,_student_ids uuid[] DEFAULT NULL,_ids uuid[] DEFAULT NULL) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n int; sid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.is_course_member(_course_id,auth.uid())) THEN RAISE EXCEPTION 'You do not have permission to reopen these assessments' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(_student_ids),0)=0 AND coalesce(cardinality(_ids),0)=0 THEN RAISE EXCEPTION 'Select students or void records to reopen'; END IF;
 FOR sid IN SELECT DISTINCT student_id FROM public.assessment_attempt_voids WHERE course_id=_course_id AND cleared_at IS NULL AND (_student_ids IS NULL OR student_id=ANY(_student_ids)) AND (_ids IS NULL OR id=ANY(_ids)) ORDER BY student_id LOOP PERFORM public.academic_void_mutex(_course_id,sid); END LOOP;
 UPDATE public.assessment_attempt_voids SET cleared_at=now(),cleared_by=auth.uid() WHERE course_id=_course_id AND cleared_at IS NULL AND (_student_ids IS NULL OR student_id=ANY(_student_ids)) AND (_ids IS NULL OR id=ANY(_ids));
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.clear_academic_assessment_voids(uuid,uuid[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.clear_academic_assessment_voids(uuid,uuid[],uuid[]) TO authenticated,service_role;
REVOKE UPDATE,DELETE ON public.assessment_attempt_voids FROM authenticated,anon;

CREATE OR REPLACE FUNCTION public.guard_academic_locked_submission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE kind text; ref text;
BEGIN
 IF TG_TABLE_NAME='diagnostic_results' THEN kind:='diagnostic'; ref:=NULL;
 ELSE
  CASE NEW.mode WHEN 'daily_quiz' THEN kind:='weekly_quiz'; ref:=NEW.quiz_day::text;
   WHEN 'exam' THEN kind:='exam'; ref:=NEW.exam_id;
   ELSE RETURN NEW;
  END CASE;
 END IF;
 PERFORM public.academic_void_mutex(NEW.course_id,NEW.student_id);
 IF public.active_assessment_void_count(NEW.course_id,NEW.student_id,kind,ref)>=2 THEN RAISE EXCEPTION 'This assessment is locked due to proctoring violations. Ask your instructor to reopen it.' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER academic_assessment_submission_lock BEFORE INSERT ON public.assessment_results FOR EACH ROW EXECUTE FUNCTION public.guard_academic_locked_submission();
CREATE TRIGGER academic_diagnostic_submission_lock BEFORE INSERT ON public.diagnostic_results FOR EACH ROW EXECUTE FUNCTION public.guard_academic_locked_submission();
CREATE INDEX IF NOT EXISTS academic_active_void_target_idx ON public.assessment_attempt_voids(course_id,student_id,assessment_type,ref_key) WHERE cleared_at IS NULL;

CREATE OR REPLACE FUNCTION public.clear_path_diagnostic_voids_bulk(_diagnostic_id uuid,_student_ids uuid[]) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.learning_path_diagnostics; n int;
BEGIN
 SELECT * INTO d FROM public.learning_path_diagnostics WHERE id=_diagnostic_id;
 IF d.id IS NULL OR auth.uid() IS NULL OR NOT (public.is_admin(auth.uid()) OR public.is_learning_path_owner(d.learning_path_id) OR public.can_edit_learning_path_step(d.learning_path_id,'diagnostic')) THEN RAISE EXCEPTION 'You do not have permission to reopen this round' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(_student_ids),0)=0 THEN RAISE EXCEPTION 'Select students to reopen'; END IF;
 PERFORM id FROM public.learning_path_diagnostic_attempts WHERE diagnostic_id=_diagnostic_id AND student_id=ANY(_student_ids) ORDER BY id FOR UPDATE;
 UPDATE public.learning_path_diagnostic_attempt_voids SET cleared_at=now(),cleared_by=auth.uid() WHERE diagnostic_id=_diagnostic_id AND student_id=ANY(_student_ids) AND cleared_at IS NULL;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.clear_path_diagnostic_voids_bulk(uuid,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.clear_path_diagnostic_voids_bulk(uuid,uuid[]) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.clear_path_diagnostic_voids(_diagnostic_id uuid,_student_id uuid) RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT public.clear_path_diagnostic_voids_bulk(_diagnostic_id,ARRAY[_student_id]); $$;

CREATE OR REPLACE FUNCTION public.can_read_proctoring_topic(_topic text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE entity uuid;
BEGIN
 IF auth.uid() IS NULL OR _topic !~ '^proctoring:(course|pathway):[0-9a-f-]{36}$' THEN RETURN false; END IF;
 BEGIN entity:=split_part(_topic,':',3)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 IF split_part(_topic,':',2)='course' THEN RETURN public.is_admin(auth.uid()) OR public.is_course_member(entity,auth.uid()); END IF;
 RETURN public.is_admin(auth.uid()) OR public.is_learning_path_owner(entity) OR public.is_learning_path_teacher(entity,auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.can_read_proctoring_topic(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_proctoring_topic(text) TO authenticated,service_role;
CREATE POLICY "Staff receive private proctoring notifications" ON realtime.messages FOR SELECT TO authenticated USING (public.can_read_proctoring_topic((select realtime.topic())));
CREATE OR REPLACE FUNCTION public.notify_proctoring_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE entity text; scope text;
BEGIN
 scope:=CASE WHEN TG_TABLE_NAME='assessment_attempt_voids' THEN 'course' ELSE 'pathway' END;
 FOR entity IN EXECUTE CASE WHEN scope='course' THEN 'SELECT DISTINCT course_id::text FROM new_rows' ELSE 'SELECT DISTINCT learning_path_id::text FROM new_rows' END LOOP
  PERFORM realtime.send('{}'::jsonb,'changed','proctoring:'||scope||':'||entity,true);
 END LOOP;
 RETURN NULL;
END $$;
CREATE TRIGGER academic_void_insert_notify AFTER INSERT ON public.assessment_attempt_voids REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_proctoring_change();
CREATE TRIGGER academic_void_reopen_notify AFTER UPDATE ON public.assessment_attempt_voids REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_proctoring_change();
CREATE TRIGGER pathway_void_insert_notify AFTER INSERT ON public.learning_path_diagnostic_attempt_voids REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_proctoring_change();
CREATE TRIGGER pathway_void_reopen_notify AFTER UPDATE ON public.learning_path_diagnostic_attempt_voids REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_proctoring_change();