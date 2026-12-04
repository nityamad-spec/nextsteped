CREATE TABLE public.provider_connections (
  provider text PRIMARY KEY CHECK (provider IN ('runpod')),
  secret_name text NOT NULL,
  status text NOT NULL DEFAULT 'not_connected' CHECK (status IN ('not_connected','connected','failed')),
  account_summary jsonb,
  last_checked_at timestamptz,
  last_error text,
  checked_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.provider_connections TO authenticated;
GRANT ALL ON public.provider_connections TO service_role;
ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can view provider connections" ON public.provider_connections FOR SELECT TO authenticated USING ((select public.is_admin((select auth.uid()))));

CREATE OR REPLACE FUNCTION public.validate_runpod_environment()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  r jsonb; c jsonb; p jsonb; ports int[] := '{}'; port int; repo text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM global_environment_templates t WHERE t.id = NEW.template_id AND t.integration_config->>'provider' = 'runpod') THEN
    RETURN NEW;
  END IF;
  r := NEW.resource_specs->'runpod';
  c := NEW.config->'runpod';
  IF r IS NULL OR jsonb_typeof(r) <> 'object' THEN RAISE EXCEPTION 'RunPod settings are required for this template.'; END IF;
  IF r->>'compute' NOT IN ('GPU','CPU') THEN RAISE EXCEPTION 'Choose GPU or CPU compute.'; END IF;
  IF coalesce(r->>'cloud_type','') NOT IN ('COMMUNITY','SECURE') THEN RAISE EXCEPTION 'Choose Community or Secure cloud.'; END IF;
  IF r->>'compute' = 'GPU' THEN
    IF coalesce(r->>'gpu_type','') = '' THEN RAISE EXCEPTION 'Choose a GPU type.'; END IF;
    IF r->>'fallback_gpu_type' = r->>'gpu_type' THEN RAISE EXCEPTION 'The fallback GPU must differ from the primary GPU.'; END IF;
    IF coalesce((r->>'gpu_count')::int,0) NOT BETWEEN 1 AND 8 THEN RAISE EXCEPTION 'GPU count must be between 1 and 8.'; END IF;
    IF coalesce((r->>'volume_gb')::int,0) < 1 THEN RAISE EXCEPTION 'GPU environments need a workspace volume.'; END IF;
  ELSIF jsonb_array_length(coalesce(r->'cpu_instance_ids','[]'::jsonb)) = 0 THEN
    RAISE EXCEPTION 'Add at least one CPU instance type.';
  END IF;
  IF coalesce(c->>'image_name','') = '' AND coalesce(NEW.dockerfile_content,'') = '' THEN RAISE EXCEPTION 'Add a base image or a Dockerfile.'; END IF;
  IF jsonb_array_length(coalesce(r->'ports','[]'::jsonb)) = 0 THEN RAISE EXCEPTION 'Add at least one exposed port.'; END IF;
  FOR p IN SELECT * FROM jsonb_array_elements(r->'ports') LOOP
    port := (p->>'port')::int;
    IF port IS NULL OR port NOT BETWEEN 1 AND 65535 THEN RAISE EXCEPTION 'Ports must be between 1 and 65535.'; END IF;
    IF port = ANY(ports) THEN RAISE EXCEPTION 'Port % is listed twice.', port; END IF;
    ports := ports || port;
  END LOOP;
  IF coalesce((r->>'container_disk_gb')::int,0) NOT BETWEEN 1 AND 2000 THEN RAISE EXCEPTION 'Container disk must be between 1 and 2000 GB.'; END IF;
  IF coalesce((r->>'volume_gb')::int,-1) NOT BETWEEN 0 AND 2000 THEN RAISE EXCEPTION 'Workspace volume must be between 0 and 2000 GB.'; END IF;
  IF coalesce(NEW.idle_shutdown_minutes,0) NOT BETWEEN 1 AND 1440 THEN RAISE EXCEPTION 'Auto-pause must be between 1 and 1440 minutes.'; END IF;
  repo := c->>'git_repo_url';
  IF repo IS NOT NULL AND repo <> '' AND (repo !~ '^https://[^/@\s]+/' ) THEN RAISE EXCEPTION 'The Git repository must be an https URL without credentials.'; END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER configured_environments_validate_runpod
BEFORE INSERT OR UPDATE ON public.configured_environments
FOR EACH ROW EXECUTE FUNCTION public.validate_runpod_environment();