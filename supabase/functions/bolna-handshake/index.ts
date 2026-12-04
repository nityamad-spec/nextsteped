import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';

const SECRET_NAME = 'BOLNA_API_KEY';
const BASE = 'https://api.bolna.ai';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : null);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return json({ error: 'Sign in required' }, 401);
  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: 'Sign in required' }, 401);
  const { data: isAdmin } = await admin.rpc('is_admin', { _user_id: userData.user.id });
  if (!isAdmin) return json({ error: 'Admins only' }, 403);

  const checkedAt = new Date().toISOString();
  const save = async (status: 'connected' | 'failed', account_summary: unknown, last_error: string | null) => {
    const { error } = await admin.from('provider_connections').upsert({ provider: 'bolna', secret_name: SECRET_NAME, status, account_summary, last_error, last_checked_at: checkedAt, checked_by: userData.user.id, updated_at: checkedAt });
    if (error) console.error('Could not save connection status', error.message);
  };
  const fail = async (message: string, extra: Record<string, unknown> = {}) => {
    await save('failed', null, message);
    return json({ status: 'failed', error: message, checked_at: checkedAt, ...extra });
  };

  const key = Deno.env.get(SECRET_NAME);
  if (!key) return fail('The Bolna API key has not been added yet.');
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  try {
    const me = await fetch(`${BASE}/user/me`, { headers, signal: AbortSignal.timeout(10000) });
    if (me.ok) {
      let body: Record<string, unknown> = {};
      try { body = await me.json(); } catch { /* non-JSON */ }
      const summary = { account_id: str(body.id) ?? str(body.user_id), name: str(body.name), email: str(body.email) };
      await save('connected', summary, null);
      return json({ status: 'connected', account_summary: summary, checked_at: checkedAt });
    }
    await me.body?.cancel();
    const agents = await fetch(`${BASE}/v2/agent/all`, { headers, signal: AbortSignal.timeout(10000) });
    if (!agents.ok) {
      const text = await agents.text();
      console.error('Bolna handshake failed', me.status, agents.status, text.slice(0, 300));
      const message = agents.status === 401 || agents.status === 403 ? 'Bolna rejected the API key.' : `Bolna returned ${agents.status}.`;
      return fail(message, { provider_status: agents.status });
    }
    let list: unknown = [];
    try { list = await agents.json(); } catch { /* non-JSON */ }
    const summary = { account_id: null, name: null, email: null, agent_count: Array.isArray(list) ? list.length : null };
    await save('connected', summary, null);
    return json({ status: 'connected', account_summary: summary, checked_at: checkedAt });
  } catch (e) {
    return fail(`Could not reach Bolna: ${(e as Error).message}`);
  }
});
