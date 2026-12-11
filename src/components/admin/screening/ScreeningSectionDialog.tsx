import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { SECTION_KIND_LABELS, validateSectionDraft, type ScreeningAuthoringSection, type ScreeningSectionKind } from "@/lib/screeningAuthoring";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  testId: string;
  position: number;
  remainingWeight: number;
  section: ScreeningAuthoringSection | null;
  onSaved: () => void;
}

export default function ScreeningSectionDialog({ open, onOpenChange, testId, position, remainingWeight, section, onSaved }: Props) {
  const { toast } = useToast();
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ScreeningSectionKind>("aptitude");
  const [duration, setDuration] = useState("30");
  const [weight, setWeight] = useState("100");
  const [minimum, setMinimum] = useState("");
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    if (!open) return;
    setTitle(section?.title ?? "Aptitude / Core Technical");
    setKind(section?.kind ?? "aptitude");
    setDuration(String(section?.duration_minutes ?? 30));
    setWeight(String(section?.weight_percent ?? Math.max(1, remainingWeight)));
    setMinimum(section?.minimum_score === null || section?.minimum_score === undefined ? "" : String(section.minimum_score));
    setInstructions(section?.instructions ?? "");
  }, [open, section, remainingWeight]);

  const save = useMutation({
    mutationFn: async () => {
      const draft = {
        title: title.trim(), kind, duration_minutes: Number(duration), weight_percent: Number(weight),
        minimum_score: minimum.trim() ? Number(minimum) : null, instructions: instructions.trim(),
      };
      const issues = validateSectionDraft(draft);
      if (issues.length) throw new Error(issues[0]);
      const payload = { ...draft, instructions: draft.instructions || null };
      if (section) {
        const { error } = await supabase.from("screening_sections").update(payload).eq("id", section.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("screening_sections").insert({ ...payload, test_id: testId, position });
        if (error) throw error;
      }
    },
    onSuccess: () => { onSaved(); onOpenChange(false); toast({ title: section ? "Section updated" : "Section added" }); },
    onError: (error: Error) => toast({ title: "Could not save section", description: error.message, variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{section ? "Edit section" : "Add section"}</DialogTitle>
          <DialogDescription>Each section has a strict timer. When it expires or is completed, the candidate moves on and cannot return.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="screening-section-title">Section title</Label>
            <Input id="screening-section-title" value={title} onChange={(event) => setTitle(event.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label>Section type</Label>
            <Select value={kind} disabled={!!section?.questions.length} onValueChange={(value) => {
              const next = value as ScreeningSectionKind;
              setKind(next);
              if (!section) setTitle(SECTION_KIND_LABELS[next]);
            }}>
              <SelectTrigger aria-label="Section type"><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(SECTION_KIND_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
            </Select>
            {!!section?.questions.length && <p className="text-xs text-muted-foreground">The type is locked because this section already contains questions.</p>}
          </div>
          <div className="space-y-2">
            <Label htmlFor="screening-section-duration">Time limit (minutes)</Label>
            <Input id="screening-section-duration" type="number" min={1} max={600} step={1} value={duration} onChange={(event) => setDuration(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="screening-section-weight">Score weight (%)</Label>
            <Input id="screening-section-weight" type="number" min={0.01} max={100} step={0.01} value={weight} onChange={(event) => setWeight(event.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="screening-section-minimum">Optional minimum section score (%)</Label>
            <Input id="screening-section-minimum" type="number" min={0} max={100} step={0.01} placeholder="No sectional cutoff" value={minimum} onChange={(event) => setMinimum(event.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="screening-section-instructions">Candidate instructions</Label>
            <Textarea id="screening-section-instructions" rows={4} value={instructions} onChange={(event) => setInstructions(event.target.value)} placeholder="Explain what candidates should do in this section." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save section"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
