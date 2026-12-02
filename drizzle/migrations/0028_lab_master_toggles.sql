ALTER TABLE public.course_lab_settings ADD COLUMN course_labs_enabled boolean NOT NULL DEFAULT false;
UPDATE public.course_lab_settings SET course_labs_enabled = true WHERE environments <> '{}'::text[];
ALTER TABLE public.courses ADD COLUMN project_labs_enabled boolean NOT NULL DEFAULT false;
UPDATE public.courses c SET project_labs_enabled = true
 WHERE EXISTS (SELECT 1 FROM public.project_environments p WHERE p.course_id = c.id AND p.is_enabled);
CREATE FUNCTION public.courses_project_labs_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF NEW.project_labs_enabled IS DISTINCT FROM OLD.project_labs_enabled
    AND auth.uid() IS NOT NULL AND NOT public.is_admin(auth.uid()) THEN
  RAISE EXCEPTION 'Only admins can change project lab access' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.courses_project_labs_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.courses_project_labs_guard() TO authenticated, service_role;
CREATE TRIGGER courses_project_labs_guard BEFORE UPDATE OF project_labs_enabled ON public.courses
 FOR EACH ROW EXECUTE FUNCTION public.courses_project_labs_guard();
COMMENT ON COLUMN public.course_lab_settings.course_labs_enabled IS 'Admin master switch for course labs; environments are kept when off.';
COMMENT ON COLUMN public.courses.project_labs_enabled IS 'Admin master switch for all project labs on this course; individual labs keep their own is_enabled.';