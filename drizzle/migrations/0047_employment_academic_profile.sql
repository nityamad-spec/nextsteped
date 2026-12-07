CREATE OR REPLACE FUNCTION public.validate_learning_path_navigation()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
DECLARE key text;
BEGIN
 FOREACH key IN ARRAY NEW.enabled_sections || NEW.owner_allowed_sections || NEW.collaborator_allowed_sections LOOP
 IF key IS NULL OR (key NOT IN ('setup','assistant','content','analytics','support','step:diagnostic','step:academic_profile') AND NOT EXISTS(SELECT 1 FROM public.learning_path_type_steps WHERE 'step:'||step_key=key)) THEN RAISE EXCEPTION 'Unknown learning path navigation section' USING ERRCODE='23514'; END IF;
 END LOOP;
 NEW.updated_at:=now(); RETURN NEW;
END $function$;

CREATE TABLE public.learning_path_academic_profile_settings (
  learning_path_id uuid PRIMARY KEY REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  instructions text NOT NULL DEFAULT '',
  require_tenth boolean NOT NULL DEFAULT true,
  require_intermediate boolean NOT NULL DEFAULT true,
  require_btech boolean NOT NULL DEFAULT true,
  require_skills boolean NOT NULL DEFAULT true,
  require_certifications boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_academic_profile_settings TO authenticated;
GRANT ALL ON public.learning_path_academic_profile_settings TO service_role;
ALTER TABLE public.learning_path_academic_profile_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY lpaps_select ON public.learning_path_academic_profile_settings FOR SELECT TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_teacher(learning_path_id,(SELECT auth.uid())) OR public.is_path_roster_student(learning_path_id));
CREATE POLICY lpaps_insert ON public.learning_path_academic_profile_settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'academic_profile'));
CREATE POLICY lpaps_update ON public.learning_path_academic_profile_settings FOR UPDATE TO authenticated
  USING ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'academic_profile'))
  WITH CHECK ((SELECT public.is_admin((SELECT auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'academic_profile'));

CREATE TABLE public.learning_path_academic_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
  student_id uuid NOT NULL,
  tenth_score numeric, tenth_scale text,
  intermediate_kind text, intermediate_score numeric, intermediate_scale text,
  btech_score numeric, btech_scale text,
  technical_skills text[] NOT NULL DEFAULT '{}',
  certifications jsonb NOT NULL DEFAULT '[]'::jsonb,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (learning_path_id, student_id),
  CHECK (tenth_scale IS NULL OR tenth_scale IN ('percentage','cgpa')),
  CHECK (intermediate_scale IS NULL OR intermediate_scale IN ('percentage','cgpa')),
  CHECK (btech_scale IS NULL OR btech_scale IN ('percentage','cgpa')),
  CHECK (intermediate_kind IS NULL OR intermediate_kind IN ('intermediate','diploma')),
  CHECK (jsonb_typeof(certifications) = 'array'),
  CHECK (cardinality(technical_skills) <= 50)
);
CREATE INDEX lpap_student_idx ON public.learning_path_academic_profiles(student_id);
GRANT SELECT, INSERT, UPDATE ON public.learning_path_academic_profiles TO authenticated;
GRANT ALL ON public.learning_path_academic_profiles TO service_role;
ALTER TABLE public.learning_path_academic_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY lpap_select ON public.learning_path_academic_profiles FOR SELECT TO authenticated
  USING (student_id = (SELECT auth.uid()) OR (SELECT public.is_admin((SELECT auth.uid()))) OR public.is_learning_path_teacher(learning_path_id,(SELECT auth.uid())));
CREATE POLICY lpap_insert ON public.learning_path_academic_profiles FOR INSERT TO authenticated
  WITH CHECK (student_id = (SELECT auth.uid()) AND public.is_path_roster_student(learning_path_id));
CREATE POLICY lpap_update ON public.learning_path_academic_profiles FOR UPDATE TO authenticated
  USING (student_id = (SELECT auth.uid()) AND public.is_path_roster_student(learning_path_id))
  WITH CHECK (student_id = (SELECT auth.uid()) AND public.is_path_roster_student(learning_path_id));

CREATE OR REPLACE FUNCTION public.validate_academic_profile() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF (NEW.tenth_score IS NOT NULL AND (NEW.tenth_score < 0 OR NEW.tenth_score > CASE WHEN NEW.tenth_scale='cgpa' THEN 10 ELSE 100 END))
    OR (NEW.intermediate_score IS NOT NULL AND (NEW.intermediate_score < 0 OR NEW.intermediate_score > CASE WHEN NEW.intermediate_scale='cgpa' THEN 10 ELSE 100 END))
    OR (NEW.btech_score IS NOT NULL AND (NEW.btech_score < 0 OR NEW.btech_score > CASE WHEN NEW.btech_scale='cgpa' THEN 10 ELSE 100 END)) THEN
    RAISE EXCEPTION 'Marks must be 0–100 for percentage or 0–10 for CGPA' USING ERRCODE='23514';
  END IF;
  IF jsonb_array_length(NEW.certifications) > 30 THEN RAISE EXCEPTION 'Too many certifications' USING ERRCODE='23514'; END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER validate_academic_profile BEFORE INSERT OR UPDATE ON public.learning_path_academic_profiles FOR EACH ROW EXECUTE FUNCTION public.validate_academic_profile();

-- Student: is the academic profile step on for this pathway?
CREATE OR REPLACE FUNCTION public.path_academic_profile_required(_path_id uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_path_roster_student(_path_id) AND COALESCE(
    (SELECT 'step:academic_profile' = ANY(enabled_sections) FROM learning_path_navigation_rules WHERE learning_path_id = _path_id), true);
$$;
REVOKE EXECUTE ON FUNCTION public.path_academic_profile_required(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.path_academic_profile_required(uuid) TO authenticated;