import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';

const BASE = 'https://api.bolna.ai';
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

const Body = z.object({
  pathId: z.string().uuid(),
  agentName: z.string().trim().min(1).max(120),
  roleTitle: z.string().trim().max(200).default(''),
  welcomeMessage: z.string().trim().min(1).max(1000),
  agentPrompt: z.string().trim().min(1).max(8000),
  questions: z.array(z.object({ prompt: z.string().trim().min(1).max(2000), competency: z.string().max(200).optional() })).min(1).max(50),
  existingAgentId: z.string().trim().max(100).regex(/^[A-Za-z0-9_-]*$/).optional().nullable(),
});
type Input = z.infer<typeof Body>;

function systemPrompt(d: Input) {
  const role = d.roleTitle || 'this role';
  const list = d.questions.map((q, i) => `${i + 1}. ${q.prompt}`).join('\n');
  return `You are an AI interviewer for the role of ${role}. Conduct a professional, friendly voice interview. Ask one question at a time, listen carefully, and ask brief follow-ups when useful. Keep your spoken responses concise.\n\n${d.agentPrompt}\n\nCover these questions during the interview, naturally and in order:\n${list}`;
}

function payload(d: Input) {
  return {
    agent_config: {
      agent_name: d.agentName, agent_welcome_message: d.welcomeMessage, agent_type: 'other',
      tasks: [{
        task_type: 'conversation',
        task_config: { hangup_after_silence: 15, call_terminate: 1800, incremental_delay: 400, number_of_words_for_interruption: 2, check_if_user_online: true },
        tools_config: {
          input: { provider: 'twilio', format: 'wav' }, output: { provider: 'twilio', format: 'wav' },
          llm_agent: { agent_type: 'simple_llm_agent', agent_flow_type: 'streaming', llm_config: { provider: 'openai', family: 'openai', model: 'gpt-4o-mini', max_tokens: 150, temperature: 0.2 } },
          synthesizer: { provider: 'elevenlabs', provider_config: { voice: 'George', voice_id: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_turbo_v2_5' }, stream: true, buffer_size: 200, audio_format: 'wav' },
          transcriber: { provider: 'deepgram', model: 'nova-3', language: 'en', stream: true, sampling_rate: 16000, encoding: 'linear16', endpointing: 250 },
        },
        toolchain: { execution: 'parallel', pipelines: [['transcriber', 'llm', 'synthesizer']] },
      }],
    },
    agent_prompts: { task_1: { system_prompt: systemPrompt(d) } },
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in required' }, 401);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  const { data: claims, error: authErr } = await db.auth.getClaims(auth.slice(7));
  if (authErr || !claims?.claims) return json({ error: 'Sign in required' }, 401);

  let raw: unknown; try { raw = await req.json(); } catch { return json({ error: 'Invalid JSON' }, 400); }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid request', fields: parsed.error.flatten().fieldErrors }, 400);
  const d = parsed.data;

  const [{ data: isAdmin }, { data: canEdit }] = await Promise.all([
    db.rpc('is_admin', { _user_id: claims.claims.sub }),
    db.rpc('can_edit_learning_path_step', { _path_id: d.pathId, _step: 'diagnostic' }),
  ]);
  if (!isAdmin && !canEdit) return json({ error: 'You cannot edit diagnostics for this pathway.' }, 403);

  const key = Deno.env.get('BOLNA_API_KEY');
  if (!key) return json({ error: 'Bolna is not connected yet. Ask an admin to add the Bolna key.' }, 503);
  const headers = { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  const body = JSON.stringify(payload(d));
  try {
    if (d.existingAgentId) {
      const res = await fetch(`${BASE}/v2/agent/${d.existingAgentId}`, { method: 'PUT', headers, body, signal: AbortSignal.timeout(20000) });
      if (res.ok) { await res.body?.cancel(); return json({ bolnaAgentId: d.existingAgentId, created: false }); }
      const text = await res.text();
      if (res.status !== 404) { console.error('Bolna update failed', res.status, text.slice(0, 300)); return json({ error: `Bolna could not update the agent (${res.status}).`, details: text.slice(0, 300) }, 502); }
    }
    const res = await fetch(`${BASE}/v2/agent`, { method: 'POST', headers, body, signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    if (!res.ok) { console.error('Bolna create failed', res.status, text.slice(0, 300)); return json({ error: `Bolna could not create the agent (${res.status}).`, details: text.slice(0, 300) }, 502); }
    let out: { agent_id?: string; id?: string } = {}; try { out = JSON.parse(text); } catch { /* non-JSON */ }
    const id = out.agent_id ?? out.id;
    if (!id) return json({ error: 'Bolna did not return an agent ID.' }, 502);
    return json({ bolnaAgentId: id, created: true });
  } catch (e) {
    return json({ error: `Could not reach Bolna: ${(e as Error).message}` }, 502);
  }
});
