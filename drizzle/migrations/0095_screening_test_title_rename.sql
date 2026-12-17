DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.screening_tests_publish_guard()'::regprocedure) INTO definition;
 IF position('NEW.title,NEW.description' in definition)=0 OR position('OLD.title,OLD.description' in definition)=0 THEN
  RAISE EXCEPTION 'Unexpected screening settings guard; refusing to change unrelated rules';
 END IF;
 definition := replace(definition,'NEW.title,NEW.description','NEW.description');
 definition := replace(definition,'OLD.title,OLD.description','OLD.description');
 EXECUTE definition;
END $migration$;

DO $regression$
DECLARE fixture uuid; state text; rejected boolean;
BEGIN
 BEGIN
  INSERT INTO public.screening_tests(title) VALUES ('Rename regression fixture') RETURNING id INTO fixture;
  PERFORM set_config('app.screening_publish','on',true);
  FOREACH state IN ARRAY ARRAY['draft','published','closed'] LOOP
   UPDATE public.screening_tests SET status=state WHERE id=fixture;
   UPDATE public.screening_tests SET title='Renamed ' || state WHERE id=fixture;
   IF NOT EXISTS(SELECT 1 FROM public.screening_tests WHERE id=fixture AND title='Renamed ' || state AND status=state) THEN
    RAISE EXCEPTION 'Rename did not preserve state %',state;
   END IF;
   rejected := false;
   BEGIN
    UPDATE public.screening_tests SET title=' ' WHERE id=fixture;
   EXCEPTION WHEN check_violation THEN rejected := true;
   END;
   IF NOT rejected THEN RAISE EXCEPTION 'Blank title was accepted'; END IF;
   rejected := false;
   BEGIN
    UPDATE public.screening_tests SET title=repeat('x',201) WHERE id=fixture;
   EXCEPTION WHEN check_violation THEN rejected := true;
   END;
   IF NOT rejected THEN RAISE EXCEPTION 'Overlong title was accepted'; END IF;
   IF state <> 'draft' THEN
    rejected := false;
    BEGIN
     UPDATE public.screening_tests SET title='Should roll back',description='Not allowed' WHERE id=fixture;
    EXCEPTION WHEN raise_exception THEN
     IF SQLERRM <> 'Only draft screening test settings can be edited' THEN RAISE; END IF;
     rejected := true;
    END;
    IF NOT rejected THEN RAISE EXCEPTION 'Protected settings were editable for %',state; END IF;
   END IF;
  END LOOP;
  RAISE SQLSTATE 'Z9001' USING MESSAGE='Rollback successful regression fixtures';
 EXCEPTION WHEN SQLSTATE 'Z9001' THEN NULL;
 END;
END $regression$;