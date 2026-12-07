export type PathChatMessage = { role: "user" | "assistant"; content: string };
export type PathConversation = { id: string; title: string; messages: PathChatMessage[] };
export const pathwayChatKey = (userId: string, pathId: string) => `pathway-assistant:v1:${userId}:${pathId}`;
export function readPathConversations(raw: string | null): PathConversation[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is PathConversation => Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.title === "string" && Array.isArray(item.messages) && item.messages.every((message: PathChatMessage) => message && ["user", "assistant"].includes(message.role) && typeof message.content === "string"))).slice(0, 30);
  } catch { return []; }
}
export async function readPathReply(body: ReadableStream<Uint8Array>, onDelta: (delta: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let completed = false;
  const consume = (line: string) => {
    if (!line.startsWith("data: ")) return;
    const event: { delta?: string; error?: string; done?: boolean } = JSON.parse(line.slice(6));
    if (event.error) throw new Error(event.error);
    if (event.delta) onDelta(event.delta);
    if (event.done) completed = true;
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
      lines.forEach(consume);
    }
    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
    if (!completed) throw new Error("The reply was interrupted. Your conversation has been kept.");
  } finally { reader.releaseLock(); }
}
