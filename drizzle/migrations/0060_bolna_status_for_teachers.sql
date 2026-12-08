CREATE OR REPLACE FUNCTION public.bolna_connection_status()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT status FROM public.provider_connections WHERE provider = 'bolna'
$$;
REVOKE EXECUTE ON FUNCTION public.bolna_connection_status() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.bolna_connection_status() TO authenticated, service_role;