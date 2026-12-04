ALTER TABLE public.learning_paths
 ADD COLUMN start_date date,
 ADD COLUMN end_date date,
 ADD COLUMN self_paced boolean NOT NULL DEFAULT false,
 ADD COLUMN enrollment_code text DEFAULT upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
 ADD COLUMN roster_enforcement boolean NOT NULL DEFAULT false;
UPDATE public.learning_paths SET enrollment_code = upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)) WHERE enrollment_code IS NULL;
ALTER TABLE public.learning_paths ADD CONSTRAINT learning_paths_enrollment_code_key UNIQUE (enrollment_code);
ALTER TABLE public.learning_paths ADD CONSTRAINT learning_paths_dates_check CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date);

CREATE FUNCTION public.save_learning_path_enrollment(_path_id uuid,_start date,_end date,_self_paced boolean,_enforce boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT (public.is_admin((select auth.uid())) OR public.can_edit_learning_path_step(_path_id,'enrollment')) THEN
  RAISE EXCEPTION 'Not allowed to edit enrollment for this learning path' USING ERRCODE='42501';
 END IF;
 IF NOT _self_paced AND (_start IS NULL OR _end IS NULL) THEN RAISE EXCEPTION 'Start and end dates are required unless self-paced'; END IF;
 UPDATE public.learning_paths SET start_date=_start,end_date=_end,self_paced=_self_paced,roster_enforcement=_enforce,updated_at=now() WHERE id=_path_id;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_learning_path_enrollment(uuid,date,date,boolean,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_learning_path_enrollment(uuid,date,date,boolean,boolean) TO authenticated,service_role;

CREATE TABLE public.learning_path_roster (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 learning_path_id uuid NOT NULL REFERENCES public.learning_paths(id) ON DELETE CASCADE,
 email text NOT NULL CHECK (email = lower(email) AND length(email) <= 255),
 full_name text CHECK (length(full_name) <= 200),
 university text CHECK (length(university) <= 200),
 source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','csv')),
 added_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (learning_path_id, email)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.learning_path_roster TO authenticated;
GRANT ALL ON public.learning_path_roster TO service_role;
ALTER TABLE public.learning_path_roster ENABLE ROW LEVEL SECURITY;
CREATE POLICY lp_roster_select ON public.learning_path_roster FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'enrollment'));
CREATE POLICY lp_roster_insert ON public.learning_path_roster FOR INSERT TO authenticated WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'enrollment'));
CREATE POLICY lp_roster_update ON public.learning_path_roster FOR UPDATE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'enrollment')) WITH CHECK ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'enrollment'));
CREATE POLICY lp_roster_delete ON public.learning_path_roster FOR DELETE TO authenticated USING ((select public.is_admin((select auth.uid()))) OR public.can_edit_learning_path_step(learning_path_id,'enrollment'));