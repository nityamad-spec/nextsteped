import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { probeJudge0 } from '../_shared/judge0Connection.ts';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) return json({ error: 'Connection test is unavailable.' }, 503);
  const admin = createClient(url, serviceKey);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in required' }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Sign in required' }, 401);
  const { data: isAdmin, error: roleError } = await admin.rpc('is_admin', { _user_id: userData.user.id });
  if (roleError || !isAdmin) return json({ error: 'Admins only' }, 403);
  const parsed = z.object({}).strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success || new URL(req.url).search) return json({ error: 'Send an empty connection-test request.' }, 400);

  const checkedAt = new Date().toISOString();
  let status: 'connected' | 'failed' = 'failed';
  let summary: Awaited<ReturnType<typeof probeJudge0>> | null = null;
  let lastError: string | null = null;
  const key = Deno.env.get('JUDGE0_API_KEY');
  const host = Deno.env.get('JUDGE0_API_HOST');
  if (!key || !host) lastError = 'Judge0 host and API key must be configured.';
  else {
    try {
      summary = await probeJudge0(host, key);
      status = 'connected';
    } catch (error) {
      // Only expose our fixed messages, never upstream response bodies or secret values.
      const message = error instanceof Error ? error.message : '';
      lastError = /^(Judge0 (rejected|request quota|returned)|Invalid Judge0 host)/.test(message) ? message : 'Could not reach Judge0. Check the host and try again.';
    }
  }
  const { error: saveError } = await admin.from('provider_connections').upsert({ provider: 'judge0', secret_name: 'JUDGE0_API_KEY', status, account_summary: summary, last_error: lastError, last_checked_at: checkedAt, checked_by: userData.user.id, updated_at: checkedAt });
  if (saveError) return json({ error: 'Could not save the Judge0 connection result. Try again.' }, 500);
  return json({ status, account_summary: summary, error: lastError, checked_at: checkedAt });
});