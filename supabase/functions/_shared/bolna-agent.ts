import { BOLNA_OPENING_VARIABLE, buildBolnaSystemPrompt, type BolnaQuestionSet } from './bolna-question-sets.ts';
export type BolnaAgentInput = { agentName: string; roleTitle: string; welcomeMessage: string; agentPrompt: string; sets: BolnaQuestionSet[]; existingAgentId?: string | null; callTerminateSeconds?: number;
  /** The caller supplies each call's opening line (greeting, or the reached question after a dropped call). */
  resumable?: boolean };
/** Seconds of silence before the interviewer hangs up; long enough for a thinking pause or a brief network stall. */
export const HANGUP_AFTER_SILENCE_SECONDS = 45;
export function bolnaAgentPayload(d: BolnaAgentInput) {
  return {
    agent_config: {
      agent_name: d.agentName, agent_welcome_message: d.resumable ? BOLNA_OPENING_VARIABLE : d.welcomeMessage, agent_type: 'other',
      tasks: [{
        task_type: 'conversation',
        task_config: { hangup_after_silence: HANGUP_AFTER_SILENCE_SECONDS, call_terminate: Math.min(3600, Math.max(60, Math.round(d.callTerminateSeconds ?? 1800))), incremental_delay: 800, number_of_words_for_interruption: 4, check_if_user_online: true },
        tools_config: {
          input: { provider: 'twilio', format: 'wav' }, output: { provider: 'twilio', format: 'wav' },
          llm_agent: { agent_type: 'simple_llm_agent', agent_flow_type: 'streaming', llm_config: { provider: 'openai', family: 'openai', model: 'gpt-4o-mini', max_tokens: 150, temperature: 0.2 } },
          synthesizer: { provider: 'elevenlabs', provider_config: { voice: 'George', voice_id: 'JBFqnCBsd6RMkjVDRZzb', model: 'eleven_turbo_v2_5' }, stream: true, buffer_size: 200, audio_format: 'wav' },
          transcriber: { provider: 'deepgram', model: 'nova-3', language: 'en', stream: true, sampling_rate: 16000, encoding: 'linear16', endpointing: 1000 },
        },
        toolchain: { execution: 'parallel', pipelines: [['transcriber', 'llm', 'synthesizer']] },
      }],
    },
    agent_prompts: { task_1: { system_prompt: buildBolnaSystemPrompt(d) } },
  };
}