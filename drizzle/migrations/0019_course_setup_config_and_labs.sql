
CREATE OR REPLACE FUNCTION public.is_course_teacher(_course_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM courses WHERE id=_course_id AND teacher_id=_user_id)
      OR EXISTS (SELECT 1 FROM course_teachers WHERE course_id=_course_id AND teacher_id=_user_id)
$$;
CREATE OR REPLACE FUNCTION public.is_active_student(_course_id uuid, _user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM enrollments WHERE course_id=_course_id AND student_id=_user_id AND suspended_at IS NULL)
$$;

ALTER TABLE public.courses ADD COLUMN IF NOT EXISTS sandbox_type text
  CHECK (sandbox_type IS NULL OR sandbox_type IN ('none','cpu_fullstack','gpu_ml','fullstack_ml'));
CREATE OR REPLACE FUNCTION public.enforce_sandbox_academic() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.sandbox_type IS NOT NULL AND NEW.sandbox_type <> 'none' AND NEW.course_type <> 'academic' THEN
    RAISE EXCEPTION 'Sandbox settings apply to academic courses only';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER courses_sandbox_academic BEFORE INSERT OR UPDATE OF sandbox_type, course_type ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sandbox_academic();
CREATE OR REPLACE FUNCTION public.guard_sandbox_admin() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.sandbox_type IS DISTINCT FROM OLD.sandbox_type AND auth.uid() IS NOT NULL AND NOT is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Only admins can change the sandbox setting';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER courses_sandbox_admin BEFORE UPDATE OF sandbox_type ON public.courses
  FOR EACH ROW EXECUTE FUNCTION public.guard_sandbox_admin();

CREATE TABLE public.setup_step_defaults (
  course_type text NOT NULL CHECK (course_type IN ('academic','employment')),
  step_id text NOT NULL,
  sort_order int NOT NULL,
  PRIMARY KEY (course_type, step_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.setup_step_defaults TO authenticated;
GRANT ALL ON public.setup_step_defaults TO service_role;
ALTER TABLE public.setup_step_defaults ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read defaults" ON public.setup_step_defaults FOR SELECT TO authenticated USING (true);
CREATE POLICY "admin writes defaults" ON public.setup_step_defaults FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
INSERT INTO public.setup_step_defaults (course_type, step_id, sort_order) VALUES
 ('academic','upload',1),('academic','concept-review',2),('academic','lesson-plan',3),('academic','diagnostic',4),
 ('academic','exam-mode',5),('academic','course-labs',6),('academic','project-lab',7),('academic','enrollment',8),
 ('employment','upload',1),('employment','concept-review',2),('employment','lesson-plan',3),('employment','dsa-questions',4),
 ('employment','practice-pool',5),('employment','capstone',6),('employment','soft-skills',7),('employment','diagnostic',8),
 ('employment','exam-mode',9),('employment','enrollment',10),('employment','jobs',11);

CREATE TABLE public.setup_step_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL CHECK (scope IN ('course','teacher')),
  course_id uuid REFERENCES public.courses(id) ON DELETE CASCADE,
  teacher_id uuid,
  step_id text NOT NULL,
  visible boolean NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope='course' AND course_id IS NOT NULL AND teacher_id IS NULL) OR (scope='teacher' AND teacher_id IS NOT NULL AND course_id IS NULL))
);
CREATE UNIQUE INDEX setup_step_overrides_course_uq ON public.setup_step_overrides(course_id, step_id) WHERE scope='course';
CREATE UNIQUE INDEX setup_step_overrides_teacher_uq ON public.setup_step_overrides(teacher_id, step_id) WHERE scope='teacher';
GRANT SELECT, INSERT, UPDATE, DELETE ON public.setup_step_overrides TO authenticated;
GRANT ALL ON public.setup_step_overrides TO service_role;
ALTER TABLE public.setup_step_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin manages overrides" ON public.setup_step_overrides FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher reads own overrides" ON public.setup_step_overrides FOR SELECT TO authenticated
  USING (teacher_id = auth.uid() OR (course_id IS NOT NULL AND is_course_teacher(course_id, auth.uid())));

CREATE OR REPLACE FUNCTION public.resolve_setup_steps(_course_id uuid)
RETURNS TABLE(step_id text, sort_order int, visible boolean, source text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH c AS (SELECT id, teacher_id, course_type FROM courses WHERE id=_course_id
             AND (auth.uid() IS NULL OR is_admin(auth.uid()) OR is_course_teacher(_course_id, auth.uid()))),
  steps AS (
    SELECT d.step_id AS sid, d.sort_order AS so, true AS dflt FROM setup_step_defaults d, c WHERE d.course_type=c.course_type
    UNION
    SELECT o.step_id, 1000, false FROM setup_step_overrides o, c
      WHERE (o.course_id=c.id OR o.teacher_id=c.teacher_id)
        AND NOT EXISTS (SELECT 1 FROM setup_step_defaults d WHERE d.course_type=c.course_type AND d.step_id=o.step_id)
  )
  SELECT s.sid, s.so,
    COALESCE(co.visible, tov.visible, s.dflt),
    CASE WHEN co.visible IS NOT NULL THEN 'course' WHEN tov.visible IS NOT NULL THEN 'teacher' ELSE 'default' END
  FROM steps s CROSS JOIN c
  LEFT JOIN setup_step_overrides co ON co.scope='course' AND co.course_id=c.id AND co.step_id=s.sid
  LEFT JOIN setup_step_overrides tov ON tov.scope='teacher' AND tov.teacher_id=c.teacher_id AND tov.step_id=s.sid
  ORDER BY s.so, s.sid
$$;
GRANT EXECUTE ON FUNCTION public.resolve_setup_steps(uuid) TO authenticated;

CREATE TABLE public.course_labs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  title text NOT NULL,
  description text,
  environment text NOT NULL DEFAULT 'cpu' CHECK (environment IN ('cpu','gpu')),
  est_gpu_hours numeric NOT NULL DEFAULT 0 CHECK (est_gpu_hours >= 0),
  dataset_notes text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','approved')),
  approved_by uuid, approved_at timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX course_labs_course_idx ON public.course_labs(course_id, sort_order);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_labs TO authenticated;
GRANT ALL ON public.course_labs TO service_role;
ALTER TABLE public.course_labs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin labs" ON public.course_labs FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher labs" ON public.course_labs FOR ALL TO authenticated USING (is_course_teacher(course_id, auth.uid())) WITH CHECK (is_course_teacher(course_id, auth.uid()));
CREATE POLICY "student approved labs" ON public.course_labs FOR SELECT TO authenticated USING (status='approved' AND is_active_student(course_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.enforce_academic_course() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF (SELECT course_type FROM courses WHERE id=NEW.course_id) <> 'academic' THEN
    RAISE EXCEPTION 'Labs apply to academic courses only';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER course_labs_academic BEFORE INSERT OR UPDATE OF course_id ON public.course_labs FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_course();

CREATE TABLE public.course_project_lab (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL UNIQUE REFERENCES public.courses(id) ON DELETE CASCADE,
  brief text,
  mode text NOT NULL DEFAULT 'individual' CHECK (mode IN ('individual','team')),
  max_team_size int NOT NULL DEFAULT 1 CHECK (max_team_size >= 1),
  deadline timestamptz,
  gpu_budget_hours_per_team numeric CHECK (gpu_budget_hours_per_team IS NULL OR gpu_budget_hours_per_team >= 0),
  rubric jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (mode='team' OR max_team_size=1)
);
CREATE TRIGGER course_project_lab_academic BEFORE INSERT OR UPDATE OF course_id ON public.course_project_lab FOR EACH ROW EXECUTE FUNCTION public.enforce_academic_course();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_project_lab TO authenticated;
GRANT ALL ON public.course_project_lab TO service_role;
ALTER TABLE public.course_project_lab ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin pl" ON public.course_project_lab FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher pl" ON public.course_project_lab FOR ALL TO authenticated USING (is_course_teacher(course_id, auth.uid())) WITH CHECK (is_course_teacher(course_id, auth.uid()));
CREATE POLICY "student pl" ON public.course_project_lab FOR SELECT TO authenticated USING (is_active_student(course_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.project_lab_course(_pl uuid) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT course_id FROM course_project_lab WHERE id=_pl $$;

CREATE TABLE public.project_lab_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_lab_id uuid NOT NULL REFERENCES public.course_project_lab(id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  title text NOT NULL,
  description text,
  due_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_lab_milestones TO authenticated;
GRANT ALL ON public.project_lab_milestones TO service_role;
ALTER TABLE public.project_lab_milestones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin ms" ON public.project_lab_milestones FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher ms" ON public.project_lab_milestones FOR ALL TO authenticated USING (is_course_teacher(project_lab_course(project_lab_id), auth.uid())) WITH CHECK (is_course_teacher(project_lab_course(project_lab_id), auth.uid()));
CREATE POLICY "student ms" ON public.project_lab_milestones FOR SELECT TO authenticated USING (is_active_student(project_lab_course(project_lab_id), auth.uid()));

CREATE TABLE public.project_lab_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_lab_id uuid NOT NULL REFERENCES public.course_project_lab(id) ON DELETE CASCADE,
  name text NOT NULL,
  is_solo boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.project_lab_team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES public.project_lab_teams(id) ON DELETE CASCADE,
  project_lab_id uuid NOT NULL REFERENCES public.course_project_lab(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_lab_id, student_id)
);
CREATE OR REPLACE FUNCTION public.is_team_member(_team uuid, _user uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM project_lab_team_members WHERE team_id=_team AND student_id=_user) $$;
CREATE OR REPLACE FUNCTION public.enforce_team_size() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cap int; n int;
BEGIN
  IF (SELECT project_lab_id FROM project_lab_teams WHERE id=NEW.team_id) <> NEW.project_lab_id THEN
    RAISE EXCEPTION 'Team does not belong to this project lab';
  END IF;
  SELECT max_team_size INTO cap FROM course_project_lab WHERE id=NEW.project_lab_id;
  SELECT count(*) INTO n FROM project_lab_team_members WHERE team_id=NEW.team_id AND id<>NEW.id;
  IF n >= cap THEN RAISE EXCEPTION 'Team is full (max % members)', cap; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER team_size_check BEFORE INSERT OR UPDATE ON public.project_lab_team_members FOR EACH ROW EXECUTE FUNCTION public.enforce_team_size();
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_lab_teams TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_lab_team_members TO authenticated;
GRANT ALL ON public.project_lab_teams TO service_role;
GRANT ALL ON public.project_lab_team_members TO service_role;
ALTER TABLE public.project_lab_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_lab_team_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin teams" ON public.project_lab_teams FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher teams" ON public.project_lab_teams FOR ALL TO authenticated USING (is_course_teacher(project_lab_course(project_lab_id), auth.uid())) WITH CHECK (is_course_teacher(project_lab_course(project_lab_id), auth.uid()));
CREATE POLICY "student own team" ON public.project_lab_teams FOR SELECT TO authenticated USING (is_team_member(id, auth.uid()));
CREATE POLICY "admin members" ON public.project_lab_team_members FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher members" ON public.project_lab_team_members FOR ALL TO authenticated USING (is_course_teacher(project_lab_course(project_lab_id), auth.uid())) WITH CHECK (is_course_teacher(project_lab_course(project_lab_id), auth.uid()));
CREATE POLICY "student own team members" ON public.project_lab_team_members FOR SELECT TO authenticated USING (is_team_member(team_id, auth.uid()));

CREATE OR REPLACE FUNCTION public.ensure_solo_team(_project_lab_id uuid, _student_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t uuid; c uuid;
BEGIN
  SELECT course_id INTO c FROM course_project_lab WHERE id=_project_lab_id AND mode='individual';
  IF c IS NULL THEN RAISE EXCEPTION 'Project lab is not in individual mode'; END IF;
  IF NOT (is_admin(auth.uid()) OR is_course_teacher(c, auth.uid()) OR (_student_id=auth.uid() AND is_active_student(c, auth.uid()))) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  SELECT team_id INTO t FROM project_lab_team_members WHERE project_lab_id=_project_lab_id AND student_id=_student_id;
  IF t IS NOT NULL THEN RETURN t; END IF;
  INSERT INTO project_lab_teams(project_lab_id, name, is_solo) VALUES (_project_lab_id, 'Solo', true) RETURNING id INTO t;
  INSERT INTO project_lab_team_members(team_id, project_lab_id, student_id) VALUES (t, _project_lab_id, _student_id);
  RETURN t;
END $$;
GRANT EXECUTE ON FUNCTION public.ensure_solo_team(uuid, uuid) TO authenticated;

CREATE TABLE public.gpu_cost_settings (
  sandbox_type text PRIMARY KEY CHECK (sandbox_type IN ('cpu_fullstack','gpu_ml','fullstack_ml')),
  cost_per_gpu_hour numeric NOT NULL DEFAULT 0 CHECK (cost_per_gpu_hour >= 0),
  currency text NOT NULL DEFAULT 'USD',
  updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.course_gpu_limits (
  course_id uuid PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
  per_student_hours_cap numeric CHECK (per_student_hours_cap IS NULL OR per_student_hours_cap >= 0),
  course_budget_hours numeric CHECK (course_budget_hours IS NULL OR course_budget_hours >= 0),
  updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.gpu_cost_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.course_gpu_limits TO authenticated;
GRANT ALL ON public.gpu_cost_settings TO service_role;
GRANT ALL ON public.course_gpu_limits TO service_role;
ALTER TABLE public.gpu_cost_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_gpu_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin costs" ON public.gpu_cost_settings FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "admin limits" ON public.course_gpu_limits FOR ALL TO authenticated USING (is_admin(auth.uid())) WITH CHECK (is_admin(auth.uid()));
CREATE POLICY "teacher reads limits" ON public.course_gpu_limits FOR SELECT TO authenticated USING (is_course_teacher(course_id, auth.uid()));
CREATE POLICY "student reads limits" ON public.course_gpu_limits FOR SELECT TO authenticated USING (is_active_student(course_id, auth.uid()));

CREATE TABLE public.lab_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL DEFAULT auth.uid(),
  course_id uuid NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
  course_lab_id uuid REFERENCES public.course_labs(id) ON DELETE SET NULL,
  project_lab_id uuid REFERENCES public.course_project_lab(id) ON DELETE SET NULL,
  team_id uuid REFERENCES public.project_lab_teams(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz,
  gpu_seconds bigint NOT NULL DEFAULT 0 CHECK (gpu_seconds >= 0),
  idle_seconds bigint NOT NULL DEFAULT 0 CHECK (idle_seconds >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lab_sessions_course_student_idx ON public.lab_sessions(course_id, student_id);
CREATE TABLE public.lab_session_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.lab_sessions(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('snapshot','run','error','submission')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lab_session_events_session_idx ON public.lab_session_events(session_id, created_at);

CREATE OR REPLACE FUNCTION public.can_launch_lab(_course_id uuid, _student_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE cap numeric; budget numeric; used_student bigint; used_course bigint;
BEGIN
  SELECT per_student_hours_cap, course_budget_hours INTO cap, budget FROM course_gpu_limits WHERE course_id=_course_id;
  IF cap IS NOT NULL THEN
    SELECT COALESCE(sum(gpu_seconds),0) INTO used_student FROM lab_sessions WHERE course_id=_course_id AND student_id=_student_id;
    IF used_student >= cap*3600 THEN RETURN false; END IF;
  END IF;
  IF budget IS NOT NULL THEN
    SELECT COALESCE(sum(gpu_seconds),0) INTO used_course FROM lab_sessions WHERE course_id=_course_id;
    IF used_course >= budget*3600 THEN RETURN false; END IF;
  END IF;
  RETURN true;
END $$;
GRANT EXECUTE ON FUNCTION public.can_launch_lab(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.lab_session_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF (NEW.course_lab_id IS NULL) = (NEW.project_lab_id IS NULL) THEN
    RAISE EXCEPTION 'A session needs exactly one lab';
  END IF;
  IF NOT can_launch_lab(NEW.course_id, NEW.student_id) THEN
    RAISE EXCEPTION 'GPU hour limit reached for this course';
  END IF;
  IF NEW.course_lab_id IS NOT NULL AND (SELECT course_id FROM course_labs WHERE id=NEW.course_lab_id) <> NEW.course_id THEN
    RAISE EXCEPTION 'Lab does not belong to this course';
  END IF;
  IF NEW.project_lab_id IS NOT NULL AND project_lab_course(NEW.project_lab_id) <> NEW.course_id THEN
    RAISE EXCEPTION 'Project lab does not belong to this course';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER lab_sessions_guard BEFORE INSERT ON public.lab_sessions FOR EACH ROW EXECUTE FUNCTION public.lab_session_guard();

GRANT SELECT, INSERT ON public.lab_sessions TO authenticated;
GRANT SELECT, INSERT ON public.lab_session_events TO authenticated;
GRANT ALL ON public.lab_sessions TO service_role;
GRANT ALL ON public.lab_session_events TO service_role;
ALTER TABLE public.lab_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_session_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin sessions read" ON public.lab_sessions FOR SELECT TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "student own sessions read" ON public.lab_sessions FOR SELECT TO authenticated USING (student_id=auth.uid());
CREATE POLICY "student own sessions insert" ON public.lab_sessions FOR INSERT TO authenticated
  WITH CHECK (student_id=auth.uid() AND is_active_student(course_id, auth.uid())
    AND (course_lab_id IS NULL OR EXISTS (SELECT 1 FROM course_labs l WHERE l.id=course_lab_id AND l.status='approved')));
CREATE OR REPLACE FUNCTION public.owns_session(_s uuid, _u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM lab_sessions WHERE id=_s AND student_id=_u) $$;
CREATE POLICY "admin events read" ON public.lab_session_events FOR SELECT TO authenticated USING (is_admin(auth.uid()));
CREATE POLICY "student own events read" ON public.lab_session_events FOR SELECT TO authenticated USING (owns_session(session_id, auth.uid()));
CREATE POLICY "student own events insert" ON public.lab_session_events FOR INSERT TO authenticated WITH CHECK (owns_session(session_id, auth.uid()));
COMMENT ON TABLE public.lab_sessions IS 'Usage timing (gpu_seconds, idle_seconds, ended_at) is written by the lab runtime via service_role; students may only insert launches.';

CREATE OR REPLACE FUNCTION public.course_lab_usage_summary(_course_id uuid)
RETURNS TABLE(lab_id uuid, lab_kind text, sessions bigint, students bigint, gpu_hours numeric, idle_hours numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT (is_admin(auth.uid()) OR is_course_teacher(_course_id, auth.uid())) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  RETURN QUERY
  SELECT COALESCE(s.course_lab_id, s.project_lab_id),
         CASE WHEN s.course_lab_id IS NOT NULL THEN 'course_lab' ELSE 'project_lab' END,
         count(*), count(DISTINCT s.student_id),
         round(sum(s.gpu_seconds)/3600.0, 2), round(sum(s.idle_seconds)/3600.0, 2)
  FROM lab_sessions s WHERE s.course_id=_course_id
  GROUP BY 1, 2;
END $$;
GRANT EXECUTE ON FUNCTION public.course_lab_usage_summary(uuid) TO authenticated;
