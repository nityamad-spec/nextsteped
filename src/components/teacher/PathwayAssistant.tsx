import { useEffect, useRef, useState } from "react";
import { History, Plus, Send, Sparkles, User, Loader2, MessageSquare, ClipboardList, Lightbulb, Briefcase, BookOpen } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { pathwayChatKey, readPathConversations, readPathReply, type PathConversation, type PathChatMessage } from "@/lib/pathwayAssistant";

const prompts = [
  { icon: Briefcase, label: "Design a practical project", text: "Suggest a practical project for this pathway with milestones, exercises and an assessment rubric." },
  { icon: ClipboardList, label: "Technical interview questions", text: "Draft technical interview questions aligned to this pathway’s concepts, with evaluation criteria." },
  { icon: MessageSquare, label: "Behavioral interview prompts", text: "Suggest behavioral interview prompts and a rubric for evaluating STAR responses for this pathway." },
  { icon: BookOpen, label: "Refine a lesson outline", text: "Suggest a lesson outline that combines theory with hands-on exercises for the first module." },
  { icon: Lightbulb, label: "Explain a concept", text: "Choose a core concept in this pathway and explain it through a real-world example and practical exercise." },
];
export default function PathwayAssistant({ pathId, pathName }: { pathId: string; pathName: string }) {
  const { user } = useAuth();
  const storageKey = pathwayChatKey(user?.id ?? "", pathId);
  const [conversations, setConversations] = useState<PathConversation[]>(() => { try { return readPathConversations(user ? localStorage.getItem(storageKey) : null); } catch { return []; } });
  const [activeId, setActiveId] = useState(conversations[0]?.id ?? "");
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [partial, setPartial] = useState("");
  const [error, setError] = useState("");
  const [storageError, setStorageError] = useState(false);
  const [history, setHistory] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const active = conversations.find(item => item.id === activeId);
  useEffect(() => { if (!user) return; try { localStorage.setItem(storageKey, JSON.stringify(conversations)); setStorageError(false); } catch { setStorageError(true); } }, [conversations, storageKey, user]);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "auto", block: "nearest" }); }, [partial, active?.messages.length]);
  const send = async (text = input) => {
    const content = text.trim();
    if (!content || busy || !user) return;
    const conversationId = active?.id ?? crypto.randomUUID();
    const previous = active?.messages ?? [];
    const messages: PathChatMessage[] = [...previous, { role: "user", content }];
    const title = active?.title ?? content.slice(0, 60);
    setConversations(items => [{ id: conversationId, title, messages }, ...items.filter(item => item.id !== conversationId)].slice(0, 30));
    setActiveId(conversationId); setInput(""); setError(""); setPartial(""); setBusy(true);
    let reply = "";
    try {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw new Error("Please sign in again.");
      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/pathway-assistant`, { method: "POST", headers: { "Content-Type": "application/json", apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${data.session.access_token}` }, body: JSON.stringify({ pathId, messages: messages.slice(-20) }) });
      if (!response.ok) { const detail = await response.json(); throw new Error(detail.error ?? "Could not get an assistant reply."); }
      if (!response.body) throw new Error("No reply received.");
      await readPathReply(response.body, delta => { reply += delta; setPartial(reply); });
      if (!reply.trim()) throw new Error("The assistant did not return a reply.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not get an assistant reply."); }
    finally {
      if (reply) setConversations(items => items.map(item => item.id === conversationId ? { ...item, messages: [...messages, { role: "assistant", content: reply }] } : item));
      setPartial(""); setBusy(false);
    }
  };
  return <div className="flex min-h-[calc(100dvh-1rem)] min-w-0 flex-col p-4 md:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-5"><div><h1 className="font-heading text-3xl font-bold">AI Assistant</h1><p className="mt-1 break-words text-sm text-muted-foreground">{pathName}</p></div><div className="flex gap-2"><Button variant="outline" size="icon" title="Conversation history" aria-label="Conversation history" disabled={busy} onClick={() => setHistory(true)}><History className="h-4 w-4" /></Button><Button variant="outline" disabled={busy} onClick={() => { setActiveId(""); setError(""); setInput(""); }}><Plus className="h-4 w-4" />New chat</Button></div></header>
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col">
      {!active?.messages.length && <div className="my-auto py-12"><Sparkles className="mb-5 h-8 w-8 text-primary" /><h2 className="font-heading text-2xl font-semibold">Pathway Assistant</h2><p className="mt-3 max-w-2xl text-muted-foreground">Hi Professor! What would you like to work on for {pathName}?</p><div className="mt-8 grid gap-3 sm:grid-cols-2">{prompts.map(prompt => <Button key={prompt.label} variant="outline" className="h-auto justify-start gap-3 whitespace-normal px-4 py-4 text-left" disabled={busy} onClick={() => void send(prompt.text)}><prompt.icon className="h-4 w-4 shrink-0 text-primary" />{prompt.label}</Button>)}</div></div>}
      <div className="space-y-6 py-6">{[...(active?.messages ?? []), ...(partial ? [{ role: "assistant" as const, content: partial }] : [])].map((message, index) => <article key={index} className="flex min-w-0 gap-3"><div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${message.role === "assistant" ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"}`}>{message.role === "assistant" ? <Sparkles className="h-4 w-4" /> : <User className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><p className="mb-2 text-xs font-semibold text-muted-foreground">{message.role === "assistant" ? "Pathway Assistant" : "You"}</p><div className="prose prose-sm max-w-none break-words dark:prose-invert [&_pre]:overflow-x-auto"><ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown></div></div></article>)}{busy && !partial && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Thinking…</p>}<div ref={end} /></div>
      {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
      <form className="sticky bottom-0 mt-auto border-t bg-background py-4" onSubmit={event => { event.preventDefault(); void send(); }}><div className="flex items-end gap-3"><Textarea aria-label="Message pathway assistant" placeholder="Ask about this pathway…" rows={2} maxLength={12000} value={input} disabled={busy} onChange={event => setInput(event.target.value)} /><Button type="submit" size="icon" title="Send message" aria-label="Send message" disabled={busy || !input.trim()} className="shrink-0"><Send className="h-4 w-4" /></Button></div><p role="status" className="mt-2 text-xs text-muted-foreground">{storageError ? "History could not be saved on this device." : "Conversation history is saved on this device only."}</p></form>
    </div>
    <Sheet open={history} onOpenChange={setHistory}><SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>Conversation history</SheetTitle><SheetDescription>{pathName} · This device</SheetDescription></SheetHeader><div className="mt-6 space-y-2">{!conversations.length && <p className="text-sm text-muted-foreground">No conversations yet.</p>}{conversations.map(item => <Button key={item.id} variant={activeId === item.id ? "secondary" : "ghost"} className="h-auto w-full justify-start whitespace-normal break-words py-3 text-left" onClick={() => { setActiveId(item.id); setError(""); setHistory(false); }}>{item.title}</Button>)}</div></SheetContent></Sheet>
  </div>;
}
