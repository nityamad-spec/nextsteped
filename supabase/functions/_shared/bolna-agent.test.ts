import { describe, expect, it } from 'vitest';
import { bolnaAgentPayload } from './bolna-agent';

const input = {
  agentName: 'Interviewer', roleTitle: 'Engineer', welcomeMessage: 'Welcome.',
  agentPrompt: 'Ask concise questions. Preserve this custom instruction.',
  sets: [{ label: 'Set 1', questions: [{ prompt: 'Describe a conflict you resolved.' }] }],
  callTerminateSeconds: 720,
};

describe('patient Bolna interviewer configuration', () => {
  it('waits 1000ms for endpointing and uses an 800ms response delay', () => {
    const task = bolnaAgentPayload(input).agent_config.tasks[0];
    expect(task.tools_config.transcriber.endpointing).toBe(1000);
    expect(task.task_config.incremental_delay).toBe(800);
  });

  it('waits 45 seconds of silence before hanging up', () => {
    expect(bolnaAgentPayload(input).agent_config.tasks[0].task_config.hangup_after_silence).toBe(45);
  });

  it('keeps the owner-selected four-word barge-in threshold', () => {
    expect(bolnaAgentPayload(input).agent_config.tasks[0].task_config.number_of_words_for_interruption).toBe(4);
  });

  it('adds hesitation guidance while preserving custom instructions and the interview cutoff', () => {
    const payload = bolnaAgentPayload(input);
    const prompt = payload.agent_prompts.task_1.system_prompt;
    expect(prompt).toContain(input.agentPrompt);
    expect(prompt).toContain('Do not treat filler-only speech or an incomplete thought as a completed answer');
    expect(prompt).toContain('remain silent while they formulate their answer');
    expect(prompt).toContain('Respect the interview time limit and an explicit request to move to the next question');
    expect(prompt).toContain(input.sets[0].questions[0].prompt);
    expect(payload.agent_config.tasks[0].task_config.call_terminate).toBe(720);
  });

  it('tells the interviewer to move straight on when the Next question request is heard', () => {
    const prompt = bolnaAgentPayload(input).agent_prompts.task_1.system_prompt;
    expect(prompt).toContain('"Please move on to the next question."');
    expect(prompt).toContain('never return to a skipped or unanswered question later');
    expect(prompt).toContain('Do not ask a follow-up');
    expect(prompt).toContain(input.agentPrompt);
  });

  it('keeps the authored welcome and adds no resume rule unless the interviewer is resumable', () => {
    const payload = bolnaAgentPayload(input);
    expect(payload.agent_config.agent_welcome_message).toBe('Welcome.');
    expect(payload.agent_prompts.task_1.system_prompt).not.toContain('{start_question}');
  });
  it('lets each call supply its opening line and start question when resumable', () => {
    const payload = bolnaAgentPayload({ ...input, resumable: true });
    expect(payload.agent_config.agent_welcome_message).toBe('{interview_opening}');
    const prompt = payload.agent_prompts.task_1.system_prompt;
    expect(prompt).toContain('opening kind is "{opening_kind}"');
    expect(prompt).toContain('never ask or mention a question numbered lower than {start_question}');
    expect(prompt).toContain('do not welcome them back');
  });
});
