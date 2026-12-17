import { voiceAgentId } from './screening-voice.ts';

/** Only explicit set links are accepted: a legacy first-agent ID must never leak into another set. */
export function screeningAgentMapping(setIds: string[], supplied: Record<string, string | null>): Record<string, string> {
  if (Object.keys(supplied).some(id => !setIds.includes(id))) throw new Error('Agent links contain an unknown question set. Refresh and try again.');
  const agents: Record<string, string> = {};
  for (const id of setIds) {
    const agent = supplied[id];
    if (agent == null || agent === '') continue;
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(agent)) throw new Error('Use a valid Bolna agent ID for each set.');
    if (Object.values(agents).includes(agent)) throw new Error('Use a different Bolna agent ID for each question set.');
    agents[id] = agent;
  }
  return agents;
}

/** Saving links only preserves prompts, resume support, and previous sync metadata. */
export function linkedScreeningConfig(config: unknown, setIds: string[], supplied: Record<string, string | null>) {
  const base = config && typeof config === 'object' && !Array.isArray(config) ? config as Record<string, unknown> : {};
  const agents = screeningAgentMapping(setIds, supplied);
  return { ...base, agents, agentId: agents[setIds[0]] ?? null };
}

/** A provided replacement wins over a saved ID, including explicit unlink before create/sync. */
export function screeningSyncAgentId(config: unknown, setId: string, supplied?: Record<string, string | null>): string | null {
  return supplied && Object.prototype.hasOwnProperty.call(supplied, setId) ? supplied[setId] || null : voiceAgentId(config, setId);
}