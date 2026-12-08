CREATE OR REPLACE FUNCTION public.save_learning_path_enrollment(_path_id uuid, _start date, _end date, _self_paced boolean, _enforce boolean, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT (coalesce(public.is_admin((select auth.uid())),false) OR coalesce(public.can_edit_learning_path_step(_path_id,'enrollment'),false)) THEN
  RAISE EXCEPTION 'Not allowed to edit enrollment for this learning path' USING ERRCODE='42501';
 END IF;
 IF _status IS NULL OR _status NOT IN ('draft','published') THEN
  RAISE EXCEPTION 'Pathway status must be draft or published' USING ERRCODE='23514';
 END IF;
 IF NOT _self_paced AND (_start IS NULL OR _end IS NULL) THEN
  RAISE EXCEPTION 'Start and end dates are required unless self-paced' USING ERRCODE='23514';
 END IF;
 IF _start IS NOT NULL AND _end IS NOT NULL AND _end < _start THEN
  RAISE EXCEPTION 'End date must be on or after the start date' USING ERRCODE='23514';
 END IF;
 UPDATE public.learning_paths SET start_date=_start,end_date=_end,self_paced=_self_paced,roster_enforcement=_enforce,status=_status,updated_at=now() WHERE id=_path_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Learning path not found' USING ERRCODE='P0002'; END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.save_learning_path_enrollment(uuid,date,date,boolean,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_learning_path_enrollment(uuid,date,date,boolean,boolean,text) TO authenticated,service_role;