ALTER TABLE public.teacher_nav_permissions ADD COLUMN can_create_learning_paths boolean NOT NULL DEFAULT false;

ALTER TABLE public.courses
 ADD COLUMN approval_status text NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending','approved','rejected')),
 ADD COLUMN approval_requested_at timestamptz,
 ADD COLUMN approval_reviewed_at timestamptz,
 ADD COLUMN approval_reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 ADD COLUMN approval_note text;
CREATE INDEX courses_approval_status_idx ON public.courses(approval_status, approval_requested_at);
CREATE INDEX courses_approval_reviewed_by_idx ON public.courses(approval_reviewed_by);

CREATE FUNCTION public.courses_approval_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF auth.uid() IS NULL OR public.is_admin(auth.uid()) THEN
  RETURN NEW;
 END IF;
 IF TG_OP = 'INSERT' THEN
  NEW.approval_status := 'pending';
  NEW.approval_requested_at := now();
  NEW.approval_reviewed_at := NULL;
  NEW.approval_reviewed_by := NULL;
  NEW.approval_note := NULL;
  NEW.published := false;
  RETURN NEW;
 END IF;
 IF NEW.approval_status IS DISTINCT FROM OLD.approval_status
    OR NEW.approval_reviewed_at IS DISTINCT FROM OLD.approval_reviewed_at
    OR NEW.approval_reviewed_by IS DISTINCT FROM OLD.approval_reviewed_by
    OR NEW.approval_note IS DISTINCT FROM OLD.approval_note
    OR NEW.approval_requested_at IS DISTINCT FROM OLD.approval_requested_at THEN
  IF NOT (OLD.approval_status = 'rejected' AND NEW.approval_status = 'pending'
          AND NEW.approval_reviewed_at IS NOT DISTINCT FROM OLD.approval_reviewed_at
          AND NEW.approval_reviewed_by IS NOT DISTINCT FROM OLD.approval_reviewed_by) THEN
   RAISE EXCEPTION 'Only admins can review course requests' USING ERRCODE='42501';
  END IF;
  NEW.approval_requested_at := now();
 END IF;
 IF NEW.approval_status <> 'approved' AND NEW.published AND NOT OLD.published THEN
  RAISE EXCEPTION 'Course must be approved by an admin before publishing' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.courses_approval_guard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.courses_approval_guard() TO authenticated, service_role;
CREATE TRIGGER courses_approval_guard BEFORE INSERT OR UPDATE ON public.courses
 FOR EACH ROW EXECUTE FUNCTION public.courses_approval_guard();

CREATE FUNCTION public.courses_grant_creation_on_approval() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF NEW.approval_status = 'approved' AND OLD.approval_status IS DISTINCT FROM 'approved' THEN
  INSERT INTO public.teacher_nav_permissions(teacher_id, can_create_courses, updated_by, updated_at)
  VALUES (NEW.teacher_id, true, auth.uid(), now())
  ON CONFLICT (teacher_id) DO UPDATE SET can_create_courses = true, updated_by = auth.uid(), updated_at = now();
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE EXECUTE ON FUNCTION public.courses_grant_creation_on_approval() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.courses_grant_creation_on_approval() TO authenticated, service_role;
CREATE TRIGGER courses_grant_creation_on_approval AFTER UPDATE OF approval_status ON public.courses
 FOR EACH ROW EXECUTE FUNCTION public.courses_grant_creation_on_approval();

DROP POLICY learning_paths_insert ON public.learning_paths;
CREATE POLICY learning_paths_insert ON public.learning_paths FOR INSERT TO authenticated WITH CHECK (
 (select public.is_admin((select auth.uid())))
 OR (created_by = (select auth.uid()) AND EXISTS (
   SELECT 1 FROM public.teacher_nav_permissions p JOIN public.profiles pr ON pr.id = p.teacher_id
   WHERE p.teacher_id = (select auth.uid()) AND pr.role = 'teacher' AND p.can_create_learning_paths))
);

COMMENT ON COLUMN public.courses.approval_status IS 'Admin review of professor course requests. Professor inserts start pending; only admins approve/reject; unapproved courses cannot be published.';