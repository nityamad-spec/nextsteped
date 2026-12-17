import { describe, expect, it } from 'vitest';
import { linkedScreeningConfig, screeningAgentMapping, screeningSyncAgentId } from './screening-agent-mapping';
import { voiceAgentId } from './screening-voice';

const sets = ['set_1', 'set_2', 'set_3', 'set_4'];
const agents = { set_1: 'one', set_2: 'two', set_3: 'three', set_4: 'four' };
describe('screening agent links', () => {
  it('preserves every prompt and sync setting while connecting only the assigned set', () => {
    const old = { agentId: 'one', agents, agentPrompt: 'Hardcoded canvas', welcomeMessage: 'Hello', resumable: true, syncedAt: 'yesterday' };
    const result = linkedScreeningConfig(old, sets, { ...agents, set_2: 'new-two' });
    expect(result).toEqual({ ...old, agents: { ...agents, set_2: 'new-two' } });
    for (const id of sets) expect(voiceAgentId(result, id)).toBe(id === 'set_2' ? 'new-two' : agents[id]);
  });
  it('uses an edited per-set ID before the saved ID when syncing', () => {
    expect(screeningSyncAgentId({ agents }, 'set_2', { set_2: 'new-two' })).toBe('new-two');
    expect(screeningSyncAgentId({ agents }, 'set_2')).toBe('two');
    expect(screeningSyncAgentId({ agents }, 'set_2', { set_2: null })).toBeNull();
  });
  it('unlinks blank sets and never uses the legacy first agent for other sets', () => {
    const result = linkedScreeningConfig({ agentId: 'legacy' }, sets, { set_1: 'one', set_2: null });
    expect(voiceAgentId(result, 'set_1')).toBe('one');
    expect(voiceAgentId(result, 'set_2')).toBeNull();
    expect(screeningSyncAgentId({ agentId: 'legacy' }, 'set_2')).toBeNull();
  });
  it('rejects foreign sets, malformed IDs and accidentally reused agents', () => {
    expect(() => screeningAgentMapping(sets, { other: 'one' })).toThrow('unknown question set');
    expect(() => screeningAgentMapping(sets, { set_2: 'bad id' })).toThrow('valid Bolna agent ID');
    expect(() => screeningAgentMapping(sets, { set_1: 'one', set_2: 'one' })).toThrow('different Bolna agent ID');
  });
});