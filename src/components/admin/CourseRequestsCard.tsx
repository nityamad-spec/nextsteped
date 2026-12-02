import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Inbox, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

interface RequestRow {
  id: string; name: string; course_code: string | null; term: string; course_type: string;
  objectives: string[] | null; graduation_year: string[] | null; approval_requested_at: string | null;
  teacher_name: string; teacher_email: string | null; can_create_courses: boolean;
}

/** Admin queue of professor course requests awaiting approval. */
export default function CourseRequestsCard({ onChanged }: { onChanged?: () => void }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejecting, setRejecting] = useState<RequestRow | null>(null);
  const [note, setNote] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    const { data } = await supabase
      .from("courses")
      .select("id, name, course_code, term, course_type, objectives, graduation_year, approval_requested_at, teacher_id")
      .eq("approval_status", "pending")
      .order("approval_requested_at", { ascending: true });
    const list = data ?? [];
    const ids = [...new Set(list.map((c) => c.teacher_id))];
    const [{ data: profs }, { data: perms }] = ids.length
      ? await Promise.all([
          supabase.from("profiles").select("id, name, email").in("id", ids),
          supabase.from("teacher_nav_permissions").select("teacher_id, can_create_courses").in("teacher_id", ids),
        ])
      : [{ data: [] as any[] }, { data: [] as any[] }];
    const pm = new Map((profs ?? []).map((p: any) => [p.id, p]));
    const perm = new Map((perms ?? []).map((p: any) => [p.teacher_id, p.can_create_courses]));
    setRows(list.map((c) => ({
      ...c,
      teacher_name: pm.get(c.teacher_id)?.name ?? "Unknown",
      teacher_email: pm.get(c.teacher_id)?.email ?? null,
      can_create_courses: Boolean(perm.get(c.teacher_id)),
    })));
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const review = async (row: RequestRow, decision: "approved" | "rejected", reviewNote?: string) => {
    if (!user) return;
    setBusyId(row.id);
    const { error } = await supabase.from("courses").update({
      approval_status: decision,
      approval_reviewed_at: new Date().toISOString(),
      approval_reviewed_by: user.id,
      approval_note: reviewNote?.trim() || null,
    }).eq("id", row.id);
    setBusyId(null);
    if (error) { toast.error(`Could not update request: ${error.message}`); return; }
    toast.success(decision === "approved" ? `Approved "${row.name}"` : `Rejected "${row.name}"`);
    setRejecting(null); setNote("");
    void load(); onChanged?.();
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Inbox className="h-4 w-4 text-primary" /> Course requests
          <Badge variant="secondary" className="text-[10px]">{rows.length} pending</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {loading ? <p className="text-sm text-muted-foreground">Loading…</p>
          : rows.length === 0 ? <p className="text-sm text-muted-foreground">No course requests waiting for review.</p>
          : rows.map((r) => (
            <div key={r.id} className="rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.name}</span>
                    {r.course_code && <span className="text-xs text-muted-foreground">{r.course_code}</span>}
                    <Badge variant="outline" className="text-[10px]">{r.course_type === "employment" ? "Employment pathway" : "Academic course"}</Badge>
                    {!r.can_create_courses && <Badge variant="outline" className="text-[10px] border-warning/40 text-warning">New: no creation permission yet</Badge>}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.teacher_name}{r.teacher_email ? ` · ${r.teacher_email}` : ""} · {r.term}
                    {r.graduation_year?.length ? ` · Class of ${r.graduation_year.join(", ")}` : ""}
                    {r.approval_requested_at ? ` · Requested ${new Date(r.approval_requested_at).toLocaleDateString()}` : ""}
                  </p>
                  {r.objectives?.length ? <p className="text-xs text-foreground/80 whitespace-pre-wrap">{r.objectives.join("\n")}</p> : null}
                </div>
                <div className="flex gap-2">
                  <Button size="sm" onClick={() => review(r, "approved")} disabled={busyId === r.id}>
                    {busyId === r.id && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Approve
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => { setRejecting(r); setNote(""); }} disabled={busyId === r.id}>Reject</Button>
                </div>
              </div>
            </div>
          ))}
        <p className="text-[11px] text-muted-foreground">Approving a request unlocks course setup and turns on course creation for that professor.</p>
      </CardContent>
      <Dialog open={!!rejecting} onOpenChange={(o) => { if (!o) setRejecting(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject course request</DialogTitle>
            <DialogDescription>The professor sees this note and can resubmit the request.</DialogDescription>
          </DialogHeader>
          <Textarea aria-label="Note to professor" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button variant="destructive" disabled={!rejecting || busyId === rejecting.id} onClick={() => rejecting && review(rejecting, "rejected", note)}>Reject request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
