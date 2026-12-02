import { useEffect, useState } from "react";
import { FlaskConical, Loader2, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

const COURSE_LAB_ENVS = [
  { id: "judge0", label: "Judge0" },
  { id: "serverless_gpu", label: "Serverless GPU" },
] as const;

const PROJECT_ENV_TYPES = [
  { id: "full_stack_cpu", label: "Full stack (CPU)" },
  { id: "ml_gpu", label: "ML (GPU)" },
  { id: "full_stack_ml_cpu_gpu", label: "Full stack + ML (CPU + GPU)" },
] as const;

interface ProjectEnv { id: string; title: string; description: string | null; environment_type: string; is_enabled: boolean; position: number }

/** Admin-only lab configuration for one course: course labs (academic only) and project lab environments. */
export default function CourseLabsSection({ courseId, courseType }: { courseId: string; courseType: string }) {
  const { user } = useAuth();
  const isAcademic = courseType === "academic";
  const [envs, setEnvs] = useState<string[]>([]);
  const [savedEnvs, setSavedEnvs] = useState<string[]>([]);
  const [projectEnvs, setProjectEnvs] = useState<ProjectEnv[]>([]);
  const [saving, setSaving] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [courseLabsOn, setCourseLabsOn] = useState(false);
  const [projectLabsOn, setProjectLabsOn] = useState(false);

  const load = async () => {
    const [{ data: settings }, { data: pe }, { data: course }] = await Promise.all([
      supabase.from("course_lab_settings").select("environments, course_labs_enabled").eq("course_id", courseId).maybeSingle(),
      supabase.from("project_environments").select("id, title, description, environment_type, is_enabled, position").eq("course_id", courseId).order("position"),
      supabase.from("courses").select("project_labs_enabled").eq("id", courseId).maybeSingle(),
    ]);
    setCourseLabsOn(!!settings?.course_labs_enabled);
    setProjectLabsOn(!!course?.project_labs_enabled);
    const e = (settings?.environments as string[] | undefined) ?? [];
    setEnvs(e); setSavedEnvs(e);
    setProjectEnvs((pe ?? []) as ProjectEnv[]);
  };
  useEffect(() => { void load(); }, [courseId]);

  const saveCourseLabs = async () => {
    setSaving(true);
    const ordered = COURSE_LAB_ENVS.map((x) => x.id).filter((id) => envs.includes(id));
    const { error } = await supabase.from("course_lab_settings").upsert({ course_id: courseId, environments: ordered }, { onConflict: "course_id" });
    setSaving(false);
    if (error) { toast.error(`Could not save course labs: ${error.message}`); return; }
    setSavedEnvs(ordered);
    toast.success(ordered.length ? "Course labs updated" : "Course labs turned off");
  };

  const toggleCourseLabs = async (on: boolean) => {
    const { error } = await supabase.from("course_lab_settings").upsert({ course_id: courseId, course_labs_enabled: on, environments: savedEnvs }, { onConflict: "course_id" });
    if (error) { toast.error(`Could not update course labs: ${error.message}`); return; }
    setCourseLabsOn(on);
    toast.success(on ? "Course labs turned on" : "Course labs turned off");
  };

  const toggleProjectLabs = async (on: boolean) => {
    const { error } = await supabase.from("courses").update({ project_labs_enabled: on }).eq("id", courseId);
    if (error) { toast.error(`Could not update project labs: ${error.message}`); return; }
    setProjectLabsOn(on);
    toast.success(on ? "Project labs turned on" : "Project labs turned off");
  };

  const addProjectEnv = async () => {
    if (!newTitle.trim() || !newType) return;
    setAdding(true);
    const position = (projectEnvs.at(-1)?.position ?? 0) + 1;
    const { error } = await supabase.from("project_environments").insert({
      course_id: courseId, title: newTitle.trim(), description: newDesc.trim() || null,
      environment_type: newType, position, created_by: user?.id ?? null,
    });
    setAdding(false);
    if (error) { toast.error(`Could not add project lab: ${error.message}`); return; }
    setNewTitle(""); setNewDesc(""); setNewType("");
    toast.success("Project lab added");
    void load();
  };

  const updateProjectEnv = async (id: string, patch: Partial<ProjectEnv>) => {
    const { error } = await supabase.from("project_environments").update(patch).eq("id", id);
    if (error) { toast.error(`Could not update project lab: ${error.message}`); return; }
    setProjectEnvs((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const removeProjectEnv = async (p: ProjectEnv) => {
    if (!window.confirm(`Remove project lab "${p.title}"?`)) return;
    const { error } = await supabase.from("project_environments").delete().eq("id", p.id);
    if (error) { toast.error(`Could not remove project lab: ${error.message}`); return; }
    setProjectEnvs((list) => list.filter((x) => x.id !== p.id));
  };

  const dirty = envs.slice().sort().join() !== savedEnvs.slice().sort().join();

  return (
    <div className="rounded-lg border p-4 space-y-5">
      <div className="flex items-center gap-2">
        <FlaskConical className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Labs</h3>
      </div>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-medium">Course labs</h4>
          <Badge variant="outline" className="text-[10px]">{!isAcademic ? "Academic only" : courseLabsOn ? "On" : "Off"}</Badge>
          {isAcademic && <Switch className="ml-auto" checked={courseLabsOn} onCheckedChange={toggleCourseLabs} aria-label="Turn course labs on or off" />}
        </div>
        {!isAcademic ? (
          <p className="text-xs text-muted-foreground">Course labs are only available for academic courses.</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Pick the environments this course's professor can use. Use the switch to turn course labs on or off; your choices are kept either way.</p>
            <div className="flex flex-wrap gap-4">
              {COURSE_LAB_ENVS.map((e) => (
                <label key={e.id} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={envs.includes(e.id)} onCheckedChange={(v) => setEnvs((cur) => v ? [...new Set([...cur, e.id])] : cur.filter((x) => x !== e.id))} />
                  {e.label}
                </label>
              ))}
            </div>
            <Button size="sm" onClick={saveCourseLabs} disabled={!dirty || saving}>
              {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Save course labs
            </Button>
          </>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-medium">Project labs</h4>
          <Badge variant="outline" className="text-[10px]">{projectLabsOn ? "On" : "Off"}</Badge>
          <Switch className="ml-auto" checked={projectLabsOn} onCheckedChange={toggleProjectLabs} aria-label="Turn project labs on or off" />
        </div>
        <p className="text-xs text-muted-foreground">Each project lab has its own environment. The switch above turns all project labs on or off; each lab can also be turned off on its own.</p>
        {projectEnvs.length === 0 && <p className="text-xs text-muted-foreground italic">No project labs yet.</p>}
        {projectEnvs.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{p.title}</div>
              {p.description && <div className="text-xs text-muted-foreground">{p.description}</div>}
            </div>
            <Select value={p.environment_type} onValueChange={(v) => updateProjectEnv(p.id, { environment_type: v })}>
              <SelectTrigger className="h-8 w-56 text-xs" aria-label={`Environment for ${p.title}`}><SelectValue /></SelectTrigger>
              <SelectContent>{PROJECT_ENV_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-xs">
              <Switch checked={p.is_enabled} onCheckedChange={(v) => updateProjectEnv(p.id, { is_enabled: v })} aria-label={`Enable ${p.title}`} /> Enabled
            </label>
            <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => removeProjectEnv(p)} aria-label={`Remove ${p.title}`}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="grid gap-2 rounded-md border border-dashed p-3 sm:grid-cols-[1fr_1fr_14rem_auto]">
          <Input placeholder="Lab name" aria-label="New project lab name" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} className="h-8 text-xs" />
          <Input placeholder="Description (optional)" aria-label="New project lab description" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className="h-8 text-xs" />
          <Select value={newType} onValueChange={setNewType}>
            <SelectTrigger className="h-8 text-xs" aria-label="New project lab environment"><SelectValue placeholder="Environment" /></SelectTrigger>
            <SelectContent>{PROJECT_ENV_TYPES.map((t) => <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" onClick={addProjectEnv} disabled={!newTitle.trim() || !newType || adding} className="gap-1">
            {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Add
          </Button>
        </div>
      </section>
    </div>
  );
}
