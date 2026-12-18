import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { ENDPOINT_FAMILY, ENDPOINT_NAME, EXECUTION_TIMEOUT_MS, HANDLER_SOURCE, MAX_CODE_LENGTH, endpointSpec, gpuJobView } from './endpoint.ts';

const MANAGE = 'https://api.runpod.io/v2/serverless';
const JOBS = 'https://api.runpod.ai/v2';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
const jobId = z.string().regex(/^[A-Za-z0-9_-]{6,100}$/);
const Body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('run'), session: z.string().uuid(), code: z.string().min(1).max(MAX_CODE_LENGTH) }),
  z.object({ action: z.literal('status'), job_id: jobId }),
  z.object({ action: z.literal('cancel'), job_id: jobId }),
]);

class ProviderError extends Error {}
let cachedEndpoint: string | null = null;

async function runpod(key: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
  const raw = await res.text();
  let body: unknown = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { /* non-JSON */ }
  if (!res.ok) {
    console.error('Runpod request failed', res.status, url.replace(/\/v2\/[^/]+\//, '/v2/…/'), raw.slice(0, 300));
    const detail = body && typeof body === 'object' && typeof (body as { detail?: unknown }).detail === 'string' ? (body as { detail: string }).detail : '';
    // The endpoint may have been removed or replaced: look it up again on the next request.
    if (res.status === 404) cachedEndpoint = null;
    throw new ProviderError(res.status === 401 || res.status === 403 ? 'Runpod rejected the API key, or the key cannot manage serverless endpoints.' : `Runpod returned ${res.status}${detail ? `: ${detail.slice(0, 200)}` : '.'}`);
  }
  return body as Record<string, unknown> | null;
}

type Listed = { id: string; name: string; createdAt: string };
/** Every endpoint on the account that this app created (any version), oldest first. */
async function appEndpoints(key: string): Promise<Listed[]> {
  const found: Listed[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 20; page++) {
    const listed = await runpod(key, cursor ? `${MANAGE}?cursor=${encodeURIComponent(cursor)}` : MANAGE);
    const endpoints = Array.isArray(listed?.endpoints) ? (listed!.endpoints as { id?: string; name?: string; createdAt?: string }[]) : [];
    for (const endpoint of endpoints) if (typeof endpoint.name === 'string' && ENDPOINT_FAMILY.test(endpoint.name) && typeof endpoint.id === 'string') found.push({ id: endpoint.id, name: endpoint.name, createdAt: endpoint.createdAt ?? '' });
    const pagination = (listed?.pagination ?? {}) as { hasNextPage?: boolean; nextCursor?: string | null };
    if (!pagination.hasNextPage || !pagination.nextCursor) break;
    cursor = pagination.nextCursor;
  }
  return found.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}
const current = (all: Listed[]) => all.filter((endpoint) => endpoint.name === ENDPOINT_NAME);

/** Finds this app's endpoint by name, creating it on first use. Other endpoints on the account are never touched. */
async function ensureEndpoint(key: string): Promise<string> {
  if (cachedEndpoint) return cachedEndpoint;
  const all = await appEndpoints(key);
  const existing = current(all);
  if (existing.length) return (cachedEndpoint = existing[0].id);
  const created = await runpod(key, MANAGE, { method: 'POST', body: JSON.stringify(endpointSpec(btoa(HANDLER_SOURCE))) });
  if (typeof created?.id !== 'string') throw new ProviderError('Runpod did not return the new endpoint.');
  console.log('Created Runpod serverless endpoint', ENDPOINT_NAME);
  // Two first runs at once can both create one. Everyone settles on the oldest, and the copy made here is removed if it lost.
  const settled = current(await appEndpoints(key).catch(() => []))[0]?.id ?? created.id;
  if (settled !== created.id) await runpod(key, `${MANAGE}/${created.id}`, { method: 'DELETE' }).catch(() => undefined);
  // Endpoints left by an earlier version of this notebook are no longer used: remove them so they cannot start workers.
  for (const old of all) await runpod(key, `${MANAGE}/${old.id}`, { method: 'DELETE' }).then(() => console.log('Removed superseded endpoint', old.name)).catch(() => console.error('Could not remove superseded endpoint', old.name));
  return (cachedEndpoint = settled);
}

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

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
  const key = Deno.env.get('RUNPOD_API_KEY');
  if (!key) return json({ error: 'The Runpod API key has not been added yet.' }, 503);

  try {
    const endpoint = await ensureEndpoint(key);
    const input = parsed.data;
    if (input.action === 'run') {
      const job = await runpod(key, `${JOBS}/${endpoint}/run`, { method: 'POST', body: JSON.stringify({ input: { session: input.session, code: input.code }, policy: { executionTimeout: EXECUTION_TIMEOUT_MS, ttl: 900_000 } }) });
      if (typeof job?.id !== 'string') throw new ProviderError('Runpod did not accept the run.');
      return json({ job_id: job.id });
    }
    if (input.action === 'cancel') {
      await runpod(key, `${JOBS}/${endpoint}/cancel/${input.job_id}`, { method: 'POST' });
      return json({ cancelled: true });
    }
    const job = await runpod(key, `${JOBS}/${endpoint}/status/${input.job_id}`);
    const health = job?.status === 'IN_QUEUE' ? await runpod(key, `${JOBS}/${endpoint}/health`).catch(() => null) : null;
    return json(gpuJobView(job, health));
  } catch (error) {
    if (error instanceof ProviderError) return json({ error: error.message }, 502);
    console.error('GPU notebook request failed', (error as Error).message);
    return json({ error: `Could not reach Runpod: ${(error as Error).message}` }, 502);
  }
});
