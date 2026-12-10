import { useId, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import type { LearningPath } from "@/lib/learningPaths";
import { canRenameLearningPath, renameLearningPath } from "@/lib/renameLearningPath";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Props = { path: Pick<LearningPath, "id" | "name" | "created_by"> };

function OwnerRenameButton({ path, userId }: Props & { userId: string }) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(path.name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await renameLearningPath(path, userId, name);
      await queryClient.invalidateQueries({ queryKey: ["learning-paths"] });
      setOpen(false);
      toast.success("Learning path renamed.");
    } catch {
      setError("Could not rename the learning path. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <Button type="button" variant="ghost" size="icon" className="shrink-0" title={`Rename ${path.name}`} aria-label={`Rename ${path.name}`} onClick={() => { setName(path.name); setError(""); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
    <Dialog open={open} onOpenChange={next => { if (!saving) setOpen(next); }}>
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-lg">
        <DialogHeader><DialogTitle>Rename learning path</DialogTitle><DialogDescription className="break-words">{path.name}</DialogDescription></DialogHeader>
        <form onSubmit={event => void save(event)} className="space-y-4">
          <div className="space-y-2"><Label htmlFor={inputId}>Learning path name</Label><Input id={inputId} value={name} onChange={event => setName(event.target.value)} disabled={saving} required autoFocus /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2"><Button type="button" variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" disabled={saving || !name.trim() || name.trim() === path.name}>{saving && <Loader2 className="h-4 w-4 animate-spin" />}Save name</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}

export default function RenameLearningPathButton({ path }: Props) {
  const { user } = useAuth();
  if (!user || !canRenameLearningPath(path, user.id)) return null;
  return <OwnerRenameButton key={path.id} path={path} userId={user.id} />;
}