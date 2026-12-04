-- Read-only structural checks for the unified environment catalog.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='configured_environments' AND column_name='template_id' AND is_nullable='NO') THEN
 RAISE EXCEPTION 'Every configured environment must require a global template id'; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.configured_environments'::regclass AND confrelid='public.global_environment_templates'::regclass AND contype='f') THEN
 RAISE EXCEPTION 'Configured environments must derive from the global catalog'; END IF;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='global_environment_templates' AND column_name IN ('environment_type','default_dockerfile','dockerfile_content','integration_provider','base_url')) THEN
 RAISE EXCEPTION 'Templates must not duplicate type, Dockerfile, or dedicated integration fields'; END IF;
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='global_environment_templates' AND column_name='integration_config' AND data_type='jsonb' AND is_nullable='YES' AND column_default IS NULL) THEN
 RAISE EXCEPTION 'Generic integration configuration must be a single nullable JSONB column without a default'; END IF;
END $$;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='configured_environments' AND column_name='dockerfile_content' AND data_type='text' AND is_nullable='YES') THEN
 RAISE EXCEPTION 'Instance Dockerfile code must be optional'; END IF;
 IF (SELECT count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='configured_environments' AND column_name IN ('max_execution_timeout_seconds','idle_shutdown_minutes') AND is_nullable='YES' AND column_default IS NULL)<>2 THEN
 RAISE EXCEPTION 'Execution timeout and idle shutdown belong on configured instances, without assumed defaults'; END IF;
END $$;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.configured_environments'::regclass AND confrelid='public.learning_path_modules'::regclass AND array_length(conkey,1)=2) THEN
 RAISE EXCEPTION 'Module configurations must enforce matching learning-path/module scope'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.configured_environments'::regclass AND tgname='configured_validate' AND NOT tgisinternal) THEN
 RAISE EXCEPTION 'External-only per-template scope uniqueness must be validated'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.configured_environments'::regclass AND relrowsecurity) THEN
 RAISE EXCEPTION 'Configured environment access must be protected'; END IF;
END $$;
