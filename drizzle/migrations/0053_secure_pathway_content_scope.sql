CREATE OR REPLACE FUNCTION public.lp_student_section(_path_id uuid, _section text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT public.is_employment_learning_path(_path_id) AND public.is_path_roster_student(_path_id)
 AND EXISTS (SELECT 1 FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL)
 AND EXISTS (SELECT 1 FROM learning_paths WHERE id=_path_id AND status='published')
 AND NOT EXISTS (SELECT 1 FROM learning_path_student_navigation_rules WHERE learning_path_id=_path_id AND section=_section AND NOT is_enabled)
 AND NOT EXISTS (SELECT 1 FROM learning_path_navigation_rules WHERE learning_path_id=_path_id AND NOT ('step:' || CASE _section WHEN 'learning-path' THEN 'lesson_plan' WHEN 'job-listings' THEN 'job_listings' WHEN 'capstone' THEN 'capstone_project' WHEN 'pathway-diagnostics' THEN 'diagnostic' ELSE 'communication' END = ANY(enabled_sections)))
 AND (_section='pathway-diagnostics' OR NOT EXISTS (SELECT 1 FROM learning_path_diagnostics WHERE learning_path_id=_path_id));
$$;
REVOKE EXECUTE ON FUNCTION public.lp_student_section(uuid,text) FROM public,anon;
GRANT EXECUTE ON FUNCTION public.lp_student_section(uuid,text) TO authenticated,service_role;

ALTER TABLE public.learning_path_job_listings ADD COLUMN source_key text, ADD COLUMN module_id uuid REFERENCES public.learning_path_modules(id), ADD COLUMN values_json jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.learning_path_capstone_projects ADD COLUMN source_key text, ADD COLUMN module_id uuid REFERENCES public.learning_path_modules(id), ADD COLUMN values_json jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.learning_path_story_questions ADD COLUMN guidance text NOT NULL DEFAULT '', ADD COLUMN time_limit_seconds integer NOT NULL DEFAULT 120 CHECK(time_limit_seconds BETWEEN 15 AND 900);
ALTER TABLE public.learning_path_mock_questions ADD COLUMN guidance text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX lp_job_source_idx ON public.learning_path_job_listings(learning_path_id,source_key);
CREATE UNIQUE INDEX lp_capstone_source_idx ON public.learning_path_capstone_projects(learning_path_id,source_key);
CREATE INDEX lp_job_module_idx ON public.learning_path_job_listings(module_id);
CREATE INDEX lp_capstone_module_idx ON public.learning_path_capstone_projects(module_id);
ALTER TABLE public.learning_path_student_progress ADD CONSTRAINT lp_progress_unit_fk FOREIGN KEY(unit_id) REFERENCES public.lesson_plan_weeks(id) ON DELETE CASCADE;
ALTER TABLE public.learning_path_student_navigation_rules ADD CONSTRAINT lp_nav_sections CHECK(section IN ('learning-path','pathway-diagnostics','job-listings','capstone','communication'));

CREATE OR REPLACE FUNCTION public.lp_validate_scope() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.learning_path_id<>OLD.learning_path_id OR NEW.id<>OLD.id) THEN RAISE EXCEPTION 'Pathway scope is immutable'; END IF;
 IF TG_TABLE_NAME IN ('learning_path_job_listings','learning_path_capstone_projects') THEN
   IF NEW.module_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM learning_path_modules WHERE id=NEW.module_id AND learning_path_id=NEW.learning_path_id) THEN RAISE EXCEPTION 'Module belongs to another pathway'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_story_responses' THEN
   IF NOT EXISTS(SELECT 1 FROM learning_path_story_questions WHERE id=NEW.question_id AND learning_path_id=NEW.learning_path_id) THEN RAISE EXCEPTION 'Question belongs to another pathway'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_mock_attempts' THEN
   IF NOT EXISTS(SELECT 1 FROM learning_path_mock_questions WHERE id=NEW.question_id AND learning_path_id=NEW.learning_path_id) THEN RAISE EXCEPTION 'Question belongs to another pathway'; END IF;
   IF NEW.recording_path IS NULL OR NEW.recording_path NOT LIKE 'pathway-content/'||NEW.learning_path_id||'/mock-recordings/'||NEW.user_id||'/%' THEN RAISE EXCEPTION 'Recording required in own pathway folder'; END IF;
   IF TG_OP='UPDATE' AND (NEW.user_id<>OLD.user_id OR NEW.question_id<>OLD.question_id OR NEW.recording_path IS DISTINCT FROM OLD.recording_path) THEN RAISE EXCEPTION 'Submitted recording is immutable'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_student_progress' THEN
   IF NOT EXISTS(SELECT 1 FROM lesson_plan_weeks w JOIN learning_path_modules m ON m.id=w.module_id WHERE w.id=NEW.unit_id AND w.learning_path_id=NEW.learning_path_id AND w.course_id IS NULL AND NOT w.locked AND m.status='published') THEN RAISE EXCEPTION 'Unit unavailable or belongs to another catalog'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_concept_mastery' THEN
   IF NOT EXISTS(SELECT 1 FROM concepts WHERE id=NEW.concept_id AND learning_path_id=NEW.learning_path_id AND course_id IS NULL) THEN RAISE EXCEPTION 'Concept belongs to another catalog'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_chat_messages' THEN
   IF NOT EXISTS(SELECT 1 FROM learning_path_chat_sessions WHERE id=NEW.session_id AND learning_path_id=NEW.learning_path_id AND user_id=NEW.user_id) THEN RAISE EXCEPTION 'Chat session belongs to another student or pathway'; END IF;
 ELSIF TG_TABLE_NAME='learning_path_communication_documents' THEN
   IF NEW.storage_path NOT LIKE 'pathway-content/'||NEW.learning_path_id||'/communication/documents/%' THEN RAISE EXCEPTION 'Document belongs to another pathway'; END IF;
 END IF;
 IF TG_TABLE_NAME IN ('learning_path_story_responses','learning_path_mock_attempts','learning_path_student_progress','learning_path_concept_mastery','learning_path_chat_sessions','learning_path_chat_messages') AND TG_OP='UPDATE' AND NEW.user_id<>OLD.user_id THEN RAISE EXCEPTION 'Student ownership is immutable'; END IF;
 RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.lp_validate_scope() FROM public,anon,authenticated;
DO $$ DECLARE t text; p record; section_key text; step_key text; pub text; BEGIN
 FOREACH t IN ARRAY ARRAY['learning_path_target_roles','learning_path_job_listings','learning_path_capstone_projects','learning_path_communication_settings','learning_path_communication_documents','learning_path_story_questions','learning_path_mock_questions','learning_path_student_navigation_rules','learning_path_story_responses','learning_path_mock_attempts','learning_path_student_progress','learning_path_concept_mastery','learning_path_chat_sessions','learning_path_chat_messages'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.lp_validate_scope()',t||'_scope',t);
  FOR p IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t LOOP EXECUTE format('DROP POLICY %I ON public.%I',p.policyname,t); END LOOP;
  section_key:=CASE WHEN t IN ('learning_path_target_roles','learning_path_job_listings') THEN 'job-listings' WHEN t='learning_path_capstone_projects' THEN 'capstone' WHEN t IN ('learning_path_student_progress','learning_path_concept_mastery','learning_path_chat_sessions','learning_path_chat_messages') THEN 'learning-path' ELSE 'communication' END;
  step_key:=CASE section_key WHEN 'job-listings' THEN 'job_listings' WHEN 'capstone' THEN 'capstone_project' WHEN 'learning-path' THEN 'lesson_plan' ELSE 'communication' END;
  IF t IN ('learning_path_story_responses','learning_path_mock_attempts','learning_path_student_progress','learning_path_concept_mastery','learning_path_chat_sessions','learning_path_chat_messages') THEN
   EXECUTE format('CREATE POLICY "Student own or permitted staff read" ON public.%I FOR SELECT TO authenticated USING ((user_id=(select auth.uid()) AND public.lp_student_section(learning_path_id,%L)) %s)',t,section_key,CASE WHEN t LIKE 'learning_path_chat_%' THEN '' ELSE format('OR public.lp_can_edit(learning_path_id,%L)',step_key) END);
   IF t NOT IN ('learning_path_concept_mastery','learning_path_mock_attempts') THEN
    EXECUTE format('CREATE POLICY "Students insert own" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id=(select auth.uid()) AND public.lp_student_section(learning_path_id,%L))',t,section_key);
    EXECUTE format('CREATE POLICY "Students update own" ON public.%I FOR UPDATE TO authenticated USING (user_id=(select auth.uid()) AND public.lp_student_section(learning_path_id,%L)) WITH CHECK (user_id=(select auth.uid()) AND public.lp_student_section(learning_path_id,%L))',t,section_key,section_key);
   END IF;
   IF t LIKE 'learning_path_chat_%' THEN EXECUTE format('CREATE POLICY "Students delete own chats" ON public.%I FOR DELETE TO authenticated USING (user_id=(select auth.uid()) AND public.lp_student_section(learning_path_id,''learning-path''))',t); END IF;
  ELSIF t='learning_path_student_navigation_rules' THEN
   EXECUTE format('CREATE POLICY "Read navigation" ON public.%I FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_path_roster_student(learning_path_id))',t);
  ELSE
   pub:=CASE WHEN t='learning_path_communication_documents' THEN 'EXISTS(SELECT 1 FROM learning_path_communication_settings s WHERE s.learning_path_id=learning_path_communication_documents.learning_path_id AND s.is_published)' ELSE 'is_published' END;
   EXECUTE format('CREATE POLICY "Permitted content read" ON public.%I FOR SELECT TO authenticated USING (public.lp_can_edit(learning_path_id,%L) OR (%s AND public.lp_student_section(learning_path_id,%L)))',t,step_key,pub,section_key);
  END IF;
  IF t NOT IN ('learning_path_student_progress','learning_path_story_responses','learning_path_chat_sessions','learning_path_chat_messages') THEN EXECUTE format('REVOKE INSERT,UPDATE,DELETE ON public.%I FROM authenticated',t); END IF;
 END LOOP;
END $$;
COMMENT ON TABLE public.learning_path_concept_mastery IS 'Authoritative pathway assessment scores only; students cannot self-award mastery. No academic scoring inputs.';
COMMENT ON FUNCTION public.lp_student_section(uuid,text) IS 'Preserves diagnostic review hold: round unlocks are not curriculum approval. Paths with diagnostics remain held pending a dedicated approval workflow.';