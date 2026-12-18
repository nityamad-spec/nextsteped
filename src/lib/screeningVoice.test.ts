import { describe, expect, it } from "vitest";
import { combineCallTranscripts, markMoveOnCue, transcriptText, voiceAgentId, voiceCallAllowance, voiceCallOpening } from "./screeningVoice";

describe("live interview reconnect rule", () => {
  it("allows the first conversation and four reconnects", () => {
    expect(voiceCallAllowance(0, 0, 600)).toMatchObject({ canStart: true, remaining: 5 });
    expect(voiceCallAllowance(1, 1, 600)).toMatchObject({ canStart: true, remaining: 4 });
    expect(voiceCallAllowance(4, 4, 600)).toMatchObject({ canStart: true, remaining: 1 });
    expect(voiceCallAllowance(5, 5, 600)).toMatchObject({ canStart: false, remaining: 0, reason: "no_calls_left" });
  });
  it("stops new conversations when section time has almost run out", () => {
    expect(voiceCallAllowance(1, 1, 29)).toMatchObject({ canStart: false, reason: "no_time_left" });
    expect(voiceCallAllowance(1, 1, 30).canStart).toBe(true);
  });
  it("caps failed connection attempts", () => {
    expect(voiceCallAllowance(0, 9, 600).canStart).toBe(true);
    expect(voiceCallAllowance(0, 10, 600)).toMatchObject({ canStart: false, reason: "too_many_attempts" });
  });
});

describe("live interview scoring evidence", () => {
  it("scores both conversations together in the order they happened", () => {
    const combined = combineCallTranscripts([
      { call_number: 2, transcript: "assistant: Welcome back.\nuser: I led the migration." },
      { call_number: 1, transcript: "assistant: Tell me about yourself.\nuser: I am an engineer." },
    ]);
    expect(combined.indexOf("I am an engineer")).toBeLessThan(combined.indexOf("I led the migration"));
    expect(combined).toContain("Conversation 2 (after reconnecting)");
  });
  it("uses a single conversation as it is and ignores silent calls", () => {
    expect(combineCallTranscripts([{ call_number: 1, transcript: " " }, { call_number: 2, transcript: "user: Hello" }])).toBe("user: Hello");
    expect(combineCallTranscripts([{ call_number: 1, transcript: null }])).toBe("");
  });
  it("reads transcripts delivered as text or as turns", () => {
    expect(transcriptText(" user: Hi ")).toBe("user: Hi");
    expect(transcriptText([{ role: "assistant", content: "Hello" }, { role: "user", content: "Hi" }, { role: "user", content: "" }])).toBe("assistant: Hello\nuser: Hi");
    expect(transcriptText(null)).toBe("");
  });
});

describe("interviewer per question set", () => {
  it("finds only the agent synced for the candidate's own set", () => {
    const config = { agentId: "legacy", agents: { set_1: "agent-a", set_2: "agent_b" } };
    expect(voiceAgentId(config, "set_2")).toBe("agent_b");
    expect(voiceAgentId(config, "set_3")).toBeNull();
    expect(voiceAgentId({ agentId: "legacy" }, "set_1")).toBeNull();
    expect(voiceAgentId({ agents: { set_1: "bad id!" } }, "set_1")).toBeNull();
  });
});

describe("automatic move-on request in transcripts", () => {
  const marker = "[The screen moved on to the next question]";
  it("replaces the spoken request with a neutral marker instead of candidate speech", () => {
    const out = markMoveOnCue("assistant: Tell me about a conflict.\nuser: Please move on to the next question.\nassistant: Sure. What motivates you?");
    expect(out).toBe(`assistant: Tell me about a conflict.\n${marker}\nassistant: Sure. What motivates you?`);
  });
  it("keeps what the candidate said around it, whatever the transcriber's punctuation", () => {
    expect(markMoveOnCue("user:  so I split the work please move onto the next question")).toBe(`user:  so I split the work\n${marker}`);
    expect(markMoveOnCue("user: Please, move on to next question! and then I")).toBe(`user: and then I\n${marker}`);
  });
  it("leaves the interviewer's lines and ordinary answers untouched", () => {
    const text = "assistant: Please move on to the next question.\nuser: I would move on to the next task.";
    expect(markMoveOnCue(text)).toBe(text);
  });
});

describe("how a conversation opens", () => {
  const prompts = ["Q one?", "Q two?", "Q three?"];
  it("opens the first call with the greeting, whatever place the page reports", () => {
    expect(voiceCallOpening({ connectedCalls: 0, resumable: true, resumeFrom: 3, prompts, welcome: "Hi there." }))
      .toEqual({ kind: "greeting", startQuestion: 1, userData: { interview_opening: "Hi there.", start_question: "1", opening_kind: "greeting" } });
  });
  it("opens a rejoin straight on the question the candidate had reached, with no greeting", () => {
    expect(voiceCallOpening({ connectedCalls: 1, resumable: true, resumeFrom: 3, prompts, welcome: "Hi there." }))
      .toEqual({ kind: "question", startQuestion: 3, userData: { interview_opening: "Q three?", start_question: "3", opening_kind: "question" } });
    expect(voiceCallOpening({ connectedCalls: 1, resumable: true, resumeFrom: 1, prompts, welcome: "Hi there." }).userData.interview_opening).toBe("Q one?");
    expect(voiceCallOpening({ connectedCalls: 1, resumable: true, resumeFrom: 9, prompts, welcome: "Hi there." }).startQuestion).toBe(3);
  });
  it("starts over when the interviewer has not been synced with resume support", () => {
    expect(voiceCallOpening({ connectedCalls: 1, resumable: false, resumeFrom: 3, prompts, welcome: "" }))
      .toMatchObject({ kind: "greeting", startQuestion: 1, userData: { interview_opening: "Hello. Let us begin the interview." } });
  });
});

describe("live or recorded spoken answers", () => {
  it("follows the test setting for a candidate who has not spoken yet", async () => {
    const { voiceAnswerMode } = await import("./screeningVoice");
    expect(voiceAnswerMode("recorded", { calls: 0, recordings: 0 })).toBe("recorded");
    expect(voiceAnswerMode("live", { calls: 0, recordings: 0 })).toBe("live");
    expect(voiceAnswerMode(undefined, { calls: 0, recordings: 0 })).toBe("live");
  });
  it("keeps a candidate on the way they began when the test is switched", async () => {
    const { voiceAnswerMode } = await import("./screeningVoice");
    expect(voiceAnswerMode("recorded", { calls: 1, recordings: 0 })).toBe("live");
    expect(voiceAnswerMode("live", { calls: 0, recordings: 2 })).toBe("recorded");
  });
});
