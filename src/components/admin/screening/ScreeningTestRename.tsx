import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export default function ScreeningTestRename({ testId, title }: { testId: string; title: string }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(title);
  const qc = useQueryClient();
  const { toast } = useToast();
  const rename = useMutation({
    mutationFn: async (newTitle: string) => {
      if (!newTitle || newTitle.length > 200) throw new Error("Enter a test name between 1 and 200 characters.");
      const { data, error } = await supabase.from("screening_tests").update({ title: newTitle }).eq("id", testId).select("id,title").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (saved) => {
      qc.setQueryData<{ id: string; title: string }[]>(["screening-tests"], (tests) => tests?.map((test) => test.id === saved.id ? { ...test, title: saved.title } : test));
      qc.invalidateQueries({ queryKey: ["screening-tests"] });
      setOpen(false);
      toast({ title: "Screening test renamed" });
    },
    onError: (error: Error) => toast({ title: "Could not rename test", description: error.message, variant: "destructive" }),
  });

  return <>
    <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Rename screening test" title="Rename screening test" onClick={() => { setName(title); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={(value) => { if (!rename.isPending) setOpen(value); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(event) => { event.preventDefault(); if (!rename.isPending) rename.mutate(name.trim()); }} className="space-y-4">
          <DialogHeader><DialogTitle>Rename screening test</DialogTitle><DialogDescription>Change the name only. Questions, timing, and results stay unchanged.</DialogDescription></DialogHeader>
          <div className="space-y-2"><Label htmlFor="screening-test-name">Test name</Label><Input id="screening-test-name" value={name} maxLength={200} required disabled={rename.isPending} onChange={(event) => setName(event.target.value)} /></div>
          <DialogFooter><Button type="button" variant="outline" disabled={rename.isPending} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={!name.trim() || name.trim().length > 200 || rename.isPending}>{rename.isPending ? "Saving…" : "Save"}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}