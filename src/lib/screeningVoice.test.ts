import { describe, expect, it } from "vitest";
import { combineCallTranscripts, transcriptText, voiceAgentId, voiceCallAllowance } from "./screeningVoice";

describe("live interview reconnect rule", () => {
  it("allows the first conversation and exactly one reconnect", () => {
    expect(voiceCallAllowance(0, 0, 600)).toMatchObject({ canStart: true, remaining: 2 });
    expect(voiceCallAllowance(1, 1, 600)).toMatchObject({ canStart: true, remaining: 1 });
    expect(voiceCallAllowance(2, 2, 600)).toMatchObject({ canStart: false, remaining: 0, reason: "no_calls_left" });
  });
  it("stops new conversations when section time has almost run out", () => {
    expect(voiceCallAllowance(1, 1, 29)).toMatchObject({ canStart: false, reason: "no_time_left" });
    expect(voiceCallAllowance(1, 1, 30).canStart).toBe(true);
  });
  it("caps failed connection attempts", () => {
    expect(voiceCallAllowance(0, 3, 600).canStart).toBe(true);
    expect(voiceCallAllowance(0, 4, 600)).toMatchObject({ canStart: false, reason: "too_many_attempts" });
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
