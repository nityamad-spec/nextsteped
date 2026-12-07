import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { GraduationCap, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import AcademicProfileForm from "./AcademicProfileForm";
import { DEFAULT_SETTINGS, emptyProfile, needsProfile, validateProfile, type AcademicProfile } from "@/lib/academicProfile";

/** Shows the academic profile form once a diagnostic round is done; blocks the rounds list until it's submitted. */
export default function StudentAcademicProfileGate({ pathId, completedRounds, children }: { pathId: string; completedRounds: number; children: React.ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const key = ["student-academic-profile", pathId, user?.id];
  const q = useQuery({ queryKey: key, enabled: !!user, queryFn: async () => {
    const [req, settings, profile] = await Promise.all([
      supabase.rpc("path_academic_profile_required", { _path_id: pathId }),
      supabase.from("learning_path_academic_profile_settings").select("*").eq("learning_path_id", pathId).maybeSingle(),
      supabase.from("learning_path_academic_profiles").select("id").eq("learning_path_id", pathId).eq("student_id", user!.id).maybeSingle(),
    ]);
    for (const r of [req, settings, profile]) if (r.error) throw r.error;
    return { required: !!req.data, settings: settings.data ? { ...DEFAULT_SETTINGS, ...settings.data } : DEFAULT_SETTINGS, has: !!profile.data };
  } });
  const [p, setP] = useState<AcademicProfile>(emptyProfile());
  const [busy, setBusy] = useState(false);
  useEffect(() => { setP(emptyProfile()); }, [pathId]);

  if (!q.data || !needsProfile(q.data.required, completedRounds, q.data.has)) return <>{children}</>;
  const submit = async () => {
    const errors = validateProfile(p, q.data.settings);
    if (errors.length) return toast.error(errors[0]);
    setBusy(true);
    const { error } = await supabase.from("learning_path_academic_profiles").insert({
      ...p, learning_path_id: pathId, student_id: user!.id,
      certifications: p.certifications.map((c) => ({ name: c.name.trim(), issuer: c.issuer.trim(), year: c.year.trim() })),
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Academic profile submitted");
    qc.invalidateQueries({ queryKey: key });
  };
  return (
    <div className="space-y-4 rounded-md border border-primary/40 p-4">
      <div className="flex items-start gap-2">
        <GraduationCap className="mt-0.5 h-5 w-5 text-primary" />
        <div><p className="font-semibold">Complete your academic profile</p>
          <p className="text-sm text-muted-foreground">Your diagnostic is submitted. Please share your academic details before continuing.</p></div>
      </div>
      <AcademicProfileForm value={p} onChange={setP} settings={q.data.settings} disabled={busy} />
      <Button onClick={submit} disabled={busy}>{busy && <Loader2 className="animate-spin" />}Submit profile</Button>
    </div>
  );
}
