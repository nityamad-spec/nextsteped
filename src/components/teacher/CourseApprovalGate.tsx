import { useEffect, useState, type ReactNode } from "react";
import { Clock, XCircle, Loader2, Send } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type Approval = { status: "pending" | "approved" | "rejected"; note: string | null; requestedAt: string | null; name: string; courseType: string };

/** Blocks course setup until an admin approves the professor's course request. */
export default function CourseApprovalGate({ courseId, children }: { courseId: string | null; children: ReactNode }) {
  const [approval, setApproval] = useState<Approval | null>(null);
  const [loading, setLoading] = useState(true);
  const [resubmitting, setResubmitting] = useState(false);

  const load = async () => {
    if (!courseId) { setLoading(false); return; }
    const { data } = await supabase
      .from("courses")
      .select("name, course_type, approval_status, approval_note, approval_requested_at")
      .eq("id", courseId)
      .maybeSingle();
    setApproval(data ? {
      status: (data.approval_status as Approval["status"]) ?? "approved",
      note: data.approval_note, requestedAt: data.approval_requested_at,
      name: data.name, courseType: data.course_type,
    } : null);
    setLoading(false);
  };
  useEffect(() => { setLoading(true); void load(); }, [courseId]);

  if (loading) return <div className="p-8 text-sm text-muted-foreground">Checking course status…</div>;
  if (!approval || approval.status === "approved") return <>{children}</>;

  const resubmit = async () => {
    if (!courseId) return;
    setResubmitting(true);
    const { error } = await supabase.from("courses").update({ approval_status: "pending" }).eq("id", courseId);
    setResubmitting(false);
    if (error) { toast.error(`Could not resubmit: ${error.message}`); return; }
    toast.success("Request sent to admin again");
    void load();
  };

  const pending = approval.status === "pending";
  return (
    <div className="p-6 md:p-8">
      <Card className="mx-auto max-w-xl">
        <CardContent className="space-y-4 p-6 text-center">
          <div className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${pending ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive"}`}>
            {pending ? <Clock className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
          </div>
          <h1 className="font-heading text-2xl font-bold">{pending ? "Waiting for admin approval" : "Course request not approved"}</h1>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{approval.name}</span> ·{" "}
            {approval.courseType === "employment" ? "Employment pathway" : "Academic course"}
          </p>
          <p className="text-sm text-muted-foreground">
            {pending
              ? `Your request was sent${approval.requestedAt ? ` on ${new Date(approval.requestedAt).toLocaleDateString()}` : ""}. Course setup unlocks as soon as an admin approves it.`
              : "An admin reviewed this request and did not approve it."}
          </p>
          {!pending && approval.note && (
            <p className="rounded-md border bg-muted/40 p-3 text-left text-sm"><span className="font-medium">Admin note: </span>{approval.note}</p>
          )}
          {!pending && (
            <Button onClick={resubmit} disabled={resubmitting} className="gap-2">
              {resubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Resubmit request
            </Button>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
