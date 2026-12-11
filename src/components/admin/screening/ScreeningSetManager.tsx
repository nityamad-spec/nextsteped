import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { ScreeningQuestionSet } from "@/lib/screeningSets";

type Editor = { mode: "add" | "rename"; set?: ScreeningQuestionSet } | null;

interface Props {
  testId: string;
  sets: ScreeningQuestionSet[];
  activeSetId: string;
  editable: boolean;
  onActiveSetChange: (setId: string) => void;
  onChanged: () => void;
}

export default function ScreeningSetManager({ testId, sets, activeSetId, editable, onActiveSetChange, onChanged }: Props) {
  const { toast } = useToast();
  const [editor, setEditor] = useState<Editor>(null);
  const [label, setLabel] = useState("");
  const [source, setSource] = useState("blank");
  const [deleting, setDeleting] = useState<ScreeningQuestionSet | null>(null);

  useEffect(() => {
    if (!editor) return;
    setLabel(editor.mode === "rename" ? editor.set?.label ?? "" : `Set ${sets.length + 1}`);
    setSource(editor.mode === "add" && sets.length === 1 ? sets[0].id : "blank");
  }, [editor, sets]);

  const save = useMutation({
    mutationFn: async () => {
      if (!label.trim()) throw new Error("Set name is required.");
      if (editor?.mode === "rename") {
        const { error } = await supabase.rpc("rename_screening_set", { _test_id: testId, _set_id: editor.set!.id, _label: label.trim() });
        if (error) throw error;
        return editor.set!.id;
      }
      const { data, error } = await supabase.rpc("add_screening_set", { _test_id: testId, _label: label.trim(), _source_set_id: source === "blank" ? null : source });
      if (error) throw error;
      return data;
    },
    onSuccess: (setId) => {
      setEditor(null);
      onActiveSetChange(setId);
      onChanged();
      toast({ title: editor?.mode === "rename" ? "Set renamed" : source === "blank" ? "Blank set added" : "Set cloned" });
    },
    onError: (error: Error) => toast({ title: "Could not save set", description: error.message, variant: "destructive" }),
  });

  const remove = useMutation({
    mutationFn: async (setId: string) => {
      const { error } = await supabase.rpc("delete_screening_set", { _test_id: testId, _set_id: setId });
      if (error) throw error;
    },
    onSuccess: () => {
      const remaining = sets.filter((set) => set.id !== deleting?.id);
      if (deleting?.id === activeSetId && remaining[0]) onActiveSetChange(remaining[0].id);
      setDeleting(null);
      onChanged();
      toast({ title: "Set deleted" });
    },
    onError: (error: Error) => toast({ title: "Could not delete set", description: error.message, variant: "destructive" }),
  });

  return (
    <div className="rounded-lg border p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">Question sets</h3>
          <p className="text-xs text-muted-foreground">Each candidate receives one random set for the entire test. Every section needs equal question counts across sets.</p>
        </div>
        <Badge variant="secondary">{sets.length} {sets.length === 1 ? "set" : "sets"}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {sets.map((set) => (
          <Button key={set.id} type="button" size="sm" variant={set.id === activeSetId ? "default" : "outline"} onClick={() => onActiveSetChange(set.id)}>{set.label}</Button>
        ))}
        {editable && <Button type="button" size="sm" variant="outline" disabled={sets.length >= 8} onClick={() => setEditor({ mode: "add" })}><Plus className="h-4 w-4 mr-1" /> Add set</Button>}
        {editable && <Button type="button" size="icon" variant="ghost" aria-label="Rename active set" onClick={() => setEditor({ mode: "rename", set: sets.find((set) => set.id === activeSetId) })}><Pencil className="h-4 w-4" /></Button>}
        {editable && <Button type="button" size="icon" variant="ghost" className="text-destructive" aria-label="Delete active set" disabled={sets.length <= 1} onClick={() => setDeleting(sets.find((set) => set.id === activeSetId) ?? null)}><Trash2 className="h-4 w-4" /></Button>}
      </div>

      <Dialog open={!!editor} onOpenChange={(open) => !open && setEditor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editor?.mode === "rename" ? "Rename question set" : "Add question set"}</DialogTitle>
            <DialogDescription>Sets apply to the whole test. Publishing requires the same number of questions in every section of every set.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label htmlFor="screening-set-label">Set name</Label><Input id="screening-set-label" maxLength={60} value={label} onChange={(event) => setLabel(event.target.value)} /></div>
            {editor?.mode === "add" && <div className="space-y-2"><Label>Starting content</Label><Select value={source} onValueChange={setSource}><SelectTrigger aria-label="Starting content"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="blank">Blank set</SelectItem>{sets.map((set) => <SelectItem key={set.id} value={set.id}><span className="flex items-center gap-2"><Copy className="h-3 w-3" /> Clone {set.label}</span></SelectItem>)}</SelectContent></Select><p className="text-xs text-muted-foreground">Cloning copies questions and coding test cases; you can then edit each copy independently.</p></div>}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEditor(null)}>Cancel</Button><Button disabled={save.isPending || !label.trim()} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : editor?.mode === "rename" ? "Rename set" : "Add set"}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Delete {deleting?.label}?</AlertDialogTitle><AlertDialogDescription>This permanently removes every question and coding test case in this set across all sections. Other sets are unchanged.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" disabled={remove.isPending} onClick={(event) => { event.preventDefault(); if (deleting) remove.mutate(deleting.id); }}>{remove.isPending ? "Deleting…" : "Delete set"}</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
