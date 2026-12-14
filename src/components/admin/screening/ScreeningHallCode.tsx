import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, KeyRound, Pencil, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { hallCodeIssue, normalizeHallCode, randomHallCode } from "@/lib/screeningHall";

interface Props {
  testId: string;
  hallCode: string | null;
  onChanged: () => void;
}

/** The code the invigilator gives out in the exam hall. It can be set, changed or removed at any time, published tests included. */
export default function ScreeningHallCode({ testId, hallCode, onChanged }: Props) {
  const { toast } = useToast();
  const [shown, setShown] = useState(false);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const issue = draft.trim() ? hallCodeIssue(draft) : null;

  const save = useMutation({
    mutationFn: async (value: string | null) => {
      const { error } = await supabase.from("screening_tests").update({ hall_code: value }).eq("id", testId);
      if (error) throw error;
      return value;
    },
    onSuccess: (value) => { setOpen(false); onChanged(); toast({ title: value ? "Exam hall code saved" : "Exam hall code removed", description: value ? "Candidates must now enter it after their email and access code." : "Candidates can start with their email and access code alone." }); },
    onError: (error: Error) => toast({ title: "Could not save the exam hall code", description: error.message, variant: "destructive" }),
  });

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
      <KeyRound className="h-4 w-4 text-muted-foreground" />
      <span className="font-medium">Exam hall code:</span>
      {hallCode ? (
        <>
          <span className="font-mono tracking-widest" data-testid="hall-code-value">{shown ? hallCode : "••••••"}</span>
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={shown ? "Hide exam hall code" : "Show exam hall code"} onClick={() => setShown(!shown)}>{shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</Button>
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Copy exam hall code" onClick={async () => {
            try { await navigator.clipboard.writeText(hallCode); toast({ title: "Exam hall code copied" }); } catch { toast({ title: "Could not copy", variant: "destructive" }); }
          }}><Copy className="h-3.5 w-3.5" /></Button>
        </>
      ) : <span className="text-muted-foreground">Not set — candidates can start from anywhere</span>}
      <Button size="sm" variant="outline" className="h-7" onClick={() => { setDraft(hallCode ?? ""); setOpen(true); }}><Pencil className="h-3.5 w-3.5 mr-1" />{hallCode ? "Change" : "Set code"}</Button>

      <Dialog open={open} onOpenChange={(next) => !save.isPending && setOpen(next)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Exam hall code</DialogTitle>
            <DialogDescription>Candidates enter this after their email and access code, so the test can only be started where you give the code out. It is never included in invitation emails. Changing it does not affect candidates who have already started.</DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="screening-hall-code">Code</Label>
            <div className="flex gap-2">
              <Input id="screening-hall-code" autoComplete="off" maxLength={20} className="font-mono uppercase tracking-widest" value={draft} onChange={(event) => setDraft(event.target.value)} />
              <Button type="button" variant="outline" onClick={() => setDraft(randomHallCode())}><RefreshCw className="h-4 w-4 mr-1" />Generate</Button>
            </div>
            <p className={`text-xs ${issue ? "text-destructive" : "text-muted-foreground"}`} role={issue ? "alert" : undefined}>{issue ?? "4 to 12 letters or numbers. Capitals and spaces do not matter when candidates type it."}</p>
          </div>
          <DialogFooter className="gap-2 sm:justify-between">
            {hallCode ? <Button variant="ghost" className="text-destructive" disabled={save.isPending} onClick={() => save.mutate(null)}>Remove code</Button> : <span />}
            <div className="flex gap-2">
              <Button variant="outline" disabled={save.isPending} onClick={() => setOpen(false)}>Cancel</Button>
              <Button disabled={save.isPending || !draft.trim() || !!issue} onClick={() => save.mutate(normalizeHallCode(draft))}>{save.isPending ? "Saving…" : "Save code"}</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
