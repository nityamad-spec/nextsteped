import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import AcademicProfileForm from "@/components/pathway/AcademicProfileForm";
import { DEFAULT_SETTINGS, emptyProfile, type ProfileSettings } from "@/lib/academicProfile";

const FIELDS: { key: keyof ProfileSettings; label: string }[] = [
  { key: "require_tenth", label: "10th grade marks" },
  { key: "require_intermediate", label: "Intermediate / Diploma marks" },
  { key: "require_btech", label: "B.Tech marks" },
  { key: "require_skills", label: "Technical skills" },
  { key: "require_certifications", label: "Certifications completed" },
];

export default function PathAcademicProfileSetup({ pathId, onDirtyChange }: { pathId: string; onDirtyChange?: (d: boolean) => void }) {
  const qc = useQueryClient();
  const key = ["path-academic-profile-settings", pathId];
  const q = useQuery({ queryKey: key, queryFn: async () => {
    const { data, error } = await supabase.from("learning_path_academic_profile_settings").select("*").eq("learning_path_id", pathId).maybeSingle();
    if (error) throw error;
    return data;
  } });
  const [s, setS] = useState<ProfileSettings>(DEFAULT_SETTINGS);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(emptyProfile());
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (q.data) { const { learning_path_id, updated_at, ...rest } = q.data; setS(rest); } }, [q.data]);
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const update = (patch: Partial<ProfileSettings>) => { setS((v) => ({ ...v, ...patch })); setDirty(true); };

  const save = async () => {
    setSaving(true);
    const { error } = await supabase.from("learning_path_academic_profile_settings")
      .upsert({ learning_path_id: pathId, ...s, instructions: s.instructions.trim().slice(0, 2000), updated_at: new Date().toISOString() });
    setSaving(false);
    if (error) return toast.error(error.message.includes("row-level") ? "You don't have permission to edit this step." : error.message);
    setDirty(false); toast.success("Academic profile settings saved"); qc.invalidateQueries({ queryKey: key });
  };

  if (q.isLoading) return <Skeleton className="mt-6 h-64" />;
  return (
    <div className="grid gap-6 py-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <Card>
        <CardHeader><CardTitle>Requirements</CardTitle>
          <CardDescription>Students fill this in right after they finish a diagnostic round. Admins see it next to their diagnostic results.</CardDescription></CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label htmlFor="instructions">Instructions for students</Label>
            <Textarea id="instructions" rows={4} maxLength={2000} value={s.instructions} onChange={(e) => update({ instructions: e.target.value })}
              placeholder="e.g. Enter your marks as shown on your mark sheets." />
          </div>
          <div className="space-y-3">
            <p className="text-sm font-medium">Required fields</p>
            {FIELDS.map((f) => (
              <div key={f.key} className="flex items-center justify-between gap-3">
                <Label htmlFor={f.key} className="font-normal">{f.label}</Label>
                <Switch id={f.key} checked={s[f.key] as boolean} onCheckedChange={(c) => update({ [f.key]: c })} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Fields that aren't required still appear as optional.</p>
          </div>
          <Button onClick={save} disabled={saving || (!dirty && !!q.data)}><Save />{saving ? "Saving…" : "Save"}</Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Student preview</CardTitle><CardDescription>What students will see. Nothing you type here is saved.</CardDescription></CardHeader>
        <CardContent><AcademicProfileForm value={preview} onChange={setPreview} settings={s} /></CardContent>
      </Card>
    </div>
  );
}
