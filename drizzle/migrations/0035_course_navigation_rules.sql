CREATE TABLE public.course_navigation_rules (
 course_id uuid PRIMARY KEY REFERENCES public.courses(id) ON DELETE CASCADE,
 enabled_sections text[] NOT NULL DEFAULT ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support'],
 owner_allowed_sections text[] NOT NULL DEFAULT ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support'],
 collaborator_allowed_sections text[] NOT NULL DEFAULT ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support'],
 updated_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT valid_navigation_sections CHECK (enabled_sections <@ ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support']::text[] AND owner_allowed_sections <@ ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support']::text[] AND collaborator_allowed_sections <@ ARRAY['/teacher/setup','/teacher/courses/dashboard','/teacher/chat','/teacher/content-library','/teacher/analytics','/teacher/support']::text[])
);
GRANT SELECT,INSERT,UPDATE,DELETE ON public.course_navigation_rules TO authenticated;
GRANT ALL ON public.course_navigation_rules TO service_role;
REVOKE ALL ON public.course_navigation_rules FROM anon;
ALTER TABLE public.course_navigation_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY navigation_read ON public.course_navigation_rules FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.is_course_teacher(course_id,(select auth.uid())));
CREATE POLICY navigation_insert ON public.course_navigation_rules FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))) AND EXISTS (SELECT 1 FROM public.courses WHERE id=course_id AND course_type='academic'));
CREATE POLICY navigation_update ON public.course_navigation_rules FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid())))) WITH CHECK ((select public.is_admin((select auth.uid()))) AND EXISTS (SELECT 1 FROM public.courses WHERE id=course_id AND course_type='academic'));
CREATE POLICY navigation_delete ON public.course_navigation_rules FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))));
INSERT INTO public.course_navigation_rules(course_id) SELECT id FROM public.courses WHERE course_type='academic';
COMMENT ON COLUMN public.teacher_nav_permissions.allowed_paths IS 'DEPRECATED: academic navigation is configured through course_navigation_rules; teacher capabilities remain active.';