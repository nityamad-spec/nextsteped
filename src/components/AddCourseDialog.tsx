import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, Check, AlertCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { extractFunctionError } from "@/lib/extractFunctionError";
import { enrollmentDestination } from "@/lib/enrollmentDestination";
import { useAuth } from "@/contexts/AuthContext";
import { rememberStudentPath } from "@/lib/studentPathwaySelection";

type CodeStatus = "idle" | "checking" | "valid" | "invalid";

interface AddCourseDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

const AddCourseDialog = ({ open, onOpenChange }: AddCourseDialogProps) => {
  const { user } = useAuth();
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<CodeStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [courseName, setCourseName] = useState<string | null>(null);
  const [catalogType, setCatalogType] = useState<"academic" | "learning_path" | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setCode(""); setStatus("idle"); setError(null); setCourseName(null); setCatalogType(null);
    }
  }, [open]);

  // Live validation
  useEffect(() => {
    const c = code.trim();
    let cancelled = false;
    setCatalogType(null); setCourseName(null);
    if (!c) { setStatus("idle"); setError(null); setCourseName(null); return; }
    setStatus("checking");
    const t = setTimeout(async () => {
      try {
        const { data, error: err } = await supabase.functions.invoke("validate-enrollment-code", {
          body: { enrollment_code: c, include_learning_paths: true },
        });
        if (cancelled) return;
        if (err) throw err;
        if (data?.valid) {
          setStatus("valid"); setError(null);
          setCatalogType(data.type === "learning_path" ? "learning_path" : "academic");
          setCourseName(data.learning_path?.name || data.course?.name || null);
        } else {
          setStatus("invalid"); setError(data?.error || "Invalid enrollment code"); setCourseName(null);
        }
      } catch (err: any) {
        if (cancelled) return;
        const message = await extractFunctionError(err, "Couldn't validate code");
        if (cancelled) return;
        setStatus("invalid");
        setError(message);
        setCourseName(null);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(t); };
  }, [code]);

  const submit = async () => {
    if (status !== "valid") return;
    setSubmitting(true);
    try {
      const { data, error: err } = await supabase.functions.invoke("enroll-additional-course", {
        body: { enrollment_code: code.trim() },
      });
      if (err) throw err;
      const payload = data as any;
      if (payload?.error) throw new Error(payload.error);

      const destination = enrollmentDestination(payload);
      if (payload.type !== "learning_path") localStorage.setItem("enrolledCourseId", payload.course_id);
      if (user) rememberStudentPath(user.id, payload.type === "learning_path" ? payload.learning_path_id : null);

      // Always go through the diagnostic for a freshly added course.
      // (If they were already enrolled and the diagnostic exists, the
      // diagnostic page will detect that and bounce to /student/home.)
      onOpenChange(false);
      toast.success(`Enrolled in ${payload.learning_path_name || payload.course_name}`);
      window.location.assign(destination);
    } catch (err: any) {
      toast.error(await extractFunctionError(err, "Couldn't enroll"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{catalogType === "learning_path" ? "Add Learning Path" : catalogType === "academic" ? "Add Course" : "Add Course or Learning Path"}</DialogTitle>
          <DialogDescription>
            Enter the enrollment code your professor gave you.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="additional-enrollment-code">Enrollment Code</Label>
          <div className="relative">
            <Input
              id="additional-enrollment-code"
              autoFocus
              placeholder="e.g. a1b2c3d4"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={
                status === "invalid" ? "border-destructive focus-visible:ring-destructive"
                  : status === "valid" ? "border-primary"
                    : ""
              }
            />
            <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2">
              {status === "checking" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              {status === "valid" && <Check className="h-4 w-4 text-primary" />}
              {status === "invalid" && <AlertCircle className="h-4 w-4 text-destructive" />}
            </div>
          </div>
          {status === "valid" && courseName && (
            <p className="text-xs text-primary">✓ {courseName}</p>
          )}
          {status === "invalid" && error && (
            <p className="text-xs text-destructive">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={status !== "valid" || submitting}>
            {submitting ? "Enrolling…" : catalogType === "learning_path" ? "Enroll & Open Pathway Diagnostics" : "Enroll & Take Diagnostic"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AddCourseDialog;
