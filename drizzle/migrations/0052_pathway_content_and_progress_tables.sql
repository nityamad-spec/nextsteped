CREATE OR REPLACE FUNCTION public.lp_require_employment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_employment_learning_path(NEW.learning_path_id) THEN
    RAISE EXCEPTION 'This data is only available for Employment pathways';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.lp_require_employment() FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.lp_can_edit(_path_id uuid, _step text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin(auth.uid()) OR public.can_edit_learning_path_step(_path_id, _step)
$$;
CREATE OR REPLACE FUNCTION public.lp_can_view_staff(_path_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_admin(auth.uid()) OR public.is_learning_path_owner(_path_id) OR public.is_learning_path_teacher(_path_id, auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.lp_can_edit(uuid, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.lp_can_view_staff(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.lp_can_edit(uuid, text), public.lp_can_view_staff(uuid) TO authenticated, service_role;

-- Content tables
CREATE TABLE public.learning_path_target_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL UNIQUE REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '', is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_job_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  title text NOT NULL, company text NOT NULL DEFAULT '', location text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
  apply_url text, sort_order integer NOT NULL DEFAULT 0, is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_capstone_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  title text NOT NULL, brief text NOT NULL DEFAULT '', requirements jsonb NOT NULL DEFAULT '[]'::jsonb, due_info text,
  sort_order integer NOT NULL DEFAULT 0, is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_communication_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL UNIQUE REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  sections jsonb NOT NULL DEFAULT '{}'::jsonb, is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_communication_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('hiring_process','referrals')),
  file_name text NOT NULL, storage_path text NOT NULL, mime_type text, size_bytes integer,
  uploaded_by uuid, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_story_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  prompt text NOT NULL, sort_order integer NOT NULL DEFAULT 0, is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_mock_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('behavioral','technical')), prompt text NOT NULL,
  time_limit_seconds integer NOT NULL DEFAULT 120 CHECK (time_limit_seconds BETWEEN 15 AND 900),
  bolna_agent_id text, sort_order integer NOT NULL DEFAULT 0, is_published boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_student_navigation_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  section text NOT NULL, is_enabled boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (learning_path_id, section));

-- Student-owned tables
CREATE TABLE public.learning_path_story_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.learning_path_story_questions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, context text NOT NULL DEFAULT '', constraint_text text NOT NULL DEFAULT '', decision text NOT NULL DEFAULT '',
  outcome text NOT NULL DEFAULT '', would_change text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (question_id, user_id));
CREATE TABLE public.learning_path_mock_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.learning_path_mock_questions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, recording_path text, duration_seconds integer,
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','reviewed')), review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (question_id, user_id));
CREATE TABLE public.learning_path_student_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  unit_id uuid NOT NULL, user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'not_started' CHECK (status IN ('not_started','in_progress','completed')),
  started_at timestamptz, completed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (unit_id, user_id));
CREATE TABLE public.learning_path_concept_mastery (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  concept_id uuid NOT NULL REFERENCES public.concepts(id) ON DELETE CASCADE, user_id uuid NOT NULL,
  score numeric NOT NULL DEFAULT 0 CHECK (score BETWEEN 0 AND 100), tier text,
  last_assessed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (concept_id, user_id));
CREATE TABLE public.learning_path_chat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, title text NOT NULL DEFAULT 'New chat',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE public.learning_path_chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.learning_path_chat_sessions(id) ON DELETE CASCADE,
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, role text NOT NULL CHECK (role IN ('user','assistant')), content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());

-- Indexes
CREATE INDEX lp_job_listings_path_idx ON public.learning_path_job_listings (learning_path_id, sort_order);
CREATE INDEX lp_capstones_path_idx ON public.learning_path_capstone_projects (learning_path_id, sort_order);
CREATE INDEX lp_comm_docs_path_idx ON public.learning_path_communication_documents (learning_path_id);
CREATE INDEX lp_story_q_path_idx ON public.learning_path_story_questions (learning_path_id, sort_order);
CREATE INDEX lp_mock_q_path_idx ON public.learning_path_mock_questions (learning_path_id, sort_order);
CREATE INDEX lp_story_r_path_user_idx ON public.learning_path_story_responses (learning_path_id, user_id);
CREATE INDEX lp_story_r_user_idx ON public.learning_path_story_responses (user_id);
CREATE INDEX lp_mock_a_path_user_idx ON public.learning_path_mock_attempts (learning_path_id, user_id);
CREATE INDEX lp_mock_a_user_idx ON public.learning_path_mock_attempts (user_id);
CREATE INDEX lp_progress_path_user_idx ON public.learning_path_student_progress (learning_path_id, user_id);
CREATE INDEX lp_progress_user_idx ON public.learning_path_student_progress (user_id);
CREATE INDEX lp_mastery_path_user_idx ON public.learning_path_concept_mastery (learning_path_id, user_id);
CREATE INDEX lp_mastery_user_idx ON public.learning_path_concept_mastery (user_id);
CREATE INDEX lp_chat_s_user_idx ON public.learning_path_chat_sessions (user_id, updated_at DESC);
CREATE INDEX lp_chat_s_path_idx ON public.learning_path_chat_sessions (learning_path_id);
CREATE INDEX lp_chat_m_session_idx ON public.learning_path_chat_messages (session_id, created_at);
CREATE INDEX lp_chat_m_path_idx ON public.learning_path_chat_messages (learning_path_id);
CREATE INDEX lp_chat_m_user_idx ON public.learning_path_chat_messages (user_id);

-- Grants, RLS, Employment triggers
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['learning_path_target_roles','learning_path_job_listings','learning_path_capstone_projects','learning_path_communication_settings','learning_path_communication_documents','learning_path_story_questions','learning_path_mock_questions','learning_path_student_navigation_rules','learning_path_story_responses','learning_path_mock_attempts','learning_path_student_progress','learning_path_concept_mastery','learning_path_chat_sessions','learning_path_chat_messages'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OF learning_path_id ON public.%I FOR EACH ROW EXECUTE FUNCTION public.lp_require_employment()', t || '_employment_only', t);
  END LOOP;
END $$;

-- Content policies: staff read all, roster students read published, editors write
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('learning_path_target_roles','job_listings', true),
    ('learning_path_job_listings','job_listings', true),
    ('learning_path_capstone_projects','capstone_project', true),
    ('learning_path_communication_settings','communication', true),
    ('learning_path_story_questions','communication', true),
    ('learning_path_mock_questions','communication', true),
    ('learning_path_communication_documents','communication', false),
    ('learning_path_student_navigation_rules','__admin', false)
  ) v(tbl, step, has_pub) LOOP
    EXECUTE format('CREATE POLICY "Staff or roster students read" ON public.%I FOR SELECT TO authenticated USING ((select public.lp_can_view_staff(learning_path_id)) OR (%s (select public.is_path_roster_student(learning_path_id))))',
      r.tbl, CASE WHEN r.has_pub THEN 'is_published AND' ELSE '' END);
    IF r.step = '__admin' THEN
      EXECUTE format('CREATE POLICY "Admins insert" ON public.%I FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))))', r.tbl);
      EXECUTE format('CREATE POLICY "Admins update" ON public.%I FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))))', r.tbl);
      EXECUTE format('CREATE POLICY "Admins delete" ON public.%I FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))))', r.tbl);
    ELSE
      EXECUTE format('CREATE POLICY "Editors insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.lp_can_edit(learning_path_id, %L))', r.tbl, r.step);
      EXECUTE format('CREATE POLICY "Editors update" ON public.%I FOR UPDATE TO authenticated USING (public.lp_can_edit(learning_path_id, %L)) WITH CHECK (public.lp_can_edit(learning_path_id, %L))', r.tbl, r.step, r.step);
      EXECUTE format('CREATE POLICY "Editors delete" ON public.%I FOR DELETE TO authenticated USING (public.lp_can_edit(learning_path_id, %L))', r.tbl, r.step);
    END IF;
  END LOOP;
END $$;

-- Student-owned: own rows on roster; staff may read story responses and mock attempts (not chats)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('learning_path_story_responses', true), ('learning_path_mock_attempts', true),
    ('learning_path_student_progress', true), ('learning_path_concept_mastery', true),
    ('learning_path_chat_sessions', false), ('learning_path_chat_messages', false)
  ) v(tbl, staff_read) LOOP
    EXECUTE format('CREATE POLICY "Own rows or staff read" ON public.%I FOR SELECT TO authenticated USING (user_id = (select auth.uid()) %s)',
      r.tbl, CASE WHEN r.staff_read THEN 'OR (select public.lp_can_view_staff(learning_path_id))' ELSE '' END);
    EXECUTE format('CREATE POLICY "Students insert own" ON public.%I FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND (select public.is_path_roster_student(learning_path_id)))', r.tbl);
    IF r.tbl <> 'learning_path_mock_attempts' THEN
      EXECUTE format('CREATE POLICY "Students update own" ON public.%I FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()) AND (select public.is_path_roster_student(learning_path_id)))', r.tbl);
    END IF;
    IF r.tbl IN ('learning_path_chat_sessions','learning_path_chat_messages') THEN
      EXECUTE format('CREATE POLICY "Students delete own" ON public.%I FOR DELETE TO authenticated USING (user_id = (select auth.uid()))', r.tbl);
    END IF;
  END LOOP;
END $$;

-- Staff review of mock attempts (single take: students cannot update)
CREATE POLICY "Staff review attempts" ON public.learning_path_mock_attempts FOR UPDATE TO authenticated
  USING (public.lp_can_edit(learning_path_id, 'communication')) WITH CHECK (public.lp_can_edit(learning_path_id, 'communication'));