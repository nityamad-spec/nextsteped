CREATE OR REPLACE FUNCTION public.learning_path_diagnostic_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE mid uuid;
BEGIN
  IF NOT public.is_employment_learning_path(NEW.learning_path_id) THEN
    RAISE EXCEPTION 'Diagnostics can only be added to Employment pathways';
  END IF;
  IF TG_TABLE_NAME = 'learning_path_diagnostic_questions' THEN
    mid := (to_jsonb(NEW)->>'module_id')::uuid;
    IF mid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM learning_path_modules m WHERE m.id = mid AND m.learning_path_id = NEW.learning_path_id) THEN
      RAISE EXCEPTION 'Question module must belong to the same pathway';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.learning_path_id <> OLD.learning_path_id THEN
    RAISE EXCEPTION 'Diagnostic pathway cannot change';
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END $function$;