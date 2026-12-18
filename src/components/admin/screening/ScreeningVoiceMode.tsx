import { useMutation } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { VoiceMode } from "@/lib/screeningVoice";

const NOTES: Record<VoiceMode, string> = {
  live: "Candidates talk to the live interviewer in one conversation.",
  recorded: "Candidates record one answer per question in the browser. The interviewer is not used.",
};

/** How spoken sections are answered. It can be changed at any time, published tests included; candidates who already began keep the way they began. */
export default function ScreeningVoiceMode({ testId, mode, onChanged }: { testId: string; mode: VoiceMode; onChanged: () => void }) {
  const { toast } = useToast();
  const save = useMutation({
    mutationFn: async (next: VoiceMode) => {
      const { data, error } = await supabase.from("screening_tests").update({ voice_mode: next }).eq("id", testId).select("voice_mode").single();
      if (error) throw error;
      return data.voice_mode as VoiceMode;
    },
    onSuccess: (next) => { onChanged(); toast({ title: next === "recorded" ? "Spoken answers are now recorded" : "Spoken answers now use the live interviewer", description: "This applies to candidates who have not started speaking yet. Anyone already in an interview finishes the way they began." }); },
    onError: (error: Error) => toast({ title: "Could not change spoken answers", description: error.message, variant: "destructive" }),
  });
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
      <Mic className="h-4 w-4 text-muted-foreground" />
      <Label htmlFor={`voice-mode-${testId}`} className="font-medium">Spoken answers</Label>
      <Select value={mode} disabled={save.isPending} onValueChange={(next) => save.mutate(next as VoiceMode)}>
        <SelectTrigger id={`voice-mode-${testId}`} className="h-7 w-48"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="live">Live interviewer</SelectItem>
          <SelectItem value="recorded">Recorded answers</SelectItem>
        </SelectContent>
      </Select>
      <span className="text-muted-foreground" data-testid="voice-mode-note">{NOTES[mode]}</span>
    </div>
  );
}
