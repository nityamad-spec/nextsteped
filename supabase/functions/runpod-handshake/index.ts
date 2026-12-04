import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SECRET_NAME = 'RUNPOD_API_KEY';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const url = Deno.env.get('SUPABASE_URL')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(url, service);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in required' }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Sign in required' }, 401);
  const { data: isAdmin } = await admin.rpc('is_admin', { _user_id: userData.user.id });
  if (!isAdmin) return json({ error: 'Admins only' }, 403);

  const checkedAt = new Date().toISOString();
  const save = async (status: 'connected' | 'failed', account_summary: unknown, last_error: string | null) => {
    const { error } = await admin.from('provider_connections').upsert({ provider: 'runpod', secret_name: SECRET_NAME, status, account_summary, last_error, last_checked_at: checkedAt, checked_by: userData.user.id, updated_at: checkedAt });
    if (error) console.error('Could not save connection status', error.message);
  };

  const key = Deno.env.get(SECRET_NAME);
  if (!key) {
    await save('failed', null, 'The RunPod API key has not been added yet.');
    return json({ status: 'failed', error: 'The RunPod API key has not been added yet.', checked_at: checkedAt });
  }
  try {
    const res = await fetch('https://api.runpod.io/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({ query: '{ myself { id email } }' }),
      signal: AbortSignal.timeout(10000),
    });
    const text = await res.text();
    let body: { data?: { myself?: { id?: string; email?: string } }; errors?: { message?: string }[] } = {};
    try { body = JSON.parse(text); } catch { /* non-JSON */ }
    if (!res.ok || body.errors?.length || !body.data?.myself?.id) {
      const message = res.status === 401 || res.status === 403 ? 'RunPod rejected the API key.' : `RunPod returned ${res.status}: ${String(body.errors?.[0]?.message ?? text).slice(0, 200)}`;
      console.error('RunPod handshake failed', res.status, text.slice(0, 300));
      await save('failed', null, message);
      return json({ status: 'failed', error: message, provider_status: res.status, checked_at: checkedAt });
    }
    const summary = { account_id: body.data.myself.id, email: body.data.myself.email ?? null };
    await save('connected', summary, null);
    return json({ status: 'connected', account_summary: summary, checked_at: checkedAt });
  } catch (e) {
    const message = `Could not reach RunPod: ${(e as Error).message}`;
    await save('failed', null, message);
    return json({ status: 'failed', error: message, checked_at: checkedAt });
  }
});
