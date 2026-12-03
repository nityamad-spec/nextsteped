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

const INTERNAL_ENVIRONMENTS = [
  { id: "judge0", label: "Judge0" },
  { id: "serverless_gpu", label: "Serverless GPU" },
] as const;

const EXTERNAL_ENVIRONMENT_TYPES = [
  { id: "full_stack_cpu", label: "Full stack (CPU)" },
  { id: "ml_gpu", label: "ML (GPU)" },
  { id: "full_stack_ml_cpu_gpu", label: "Full stack + ML (CPU + GPU)" },
] as const;

interface ExternalEnvironment {
  id: string;
  title: string;
  description: string | null;
  environment_type: string;
  is_enabled: boolean;
  position: number;
}

/** Admin-only coding environment configuration for one academic or employment course. */
export default function CourseCodingEnvironmentSection({ courseId }: { courseId: string }) {
  const { user } = useAuth();
  const [internalEnvs, setInternalEnvs] = useState<string[]>([]);
  const [savedInternalEnvs, setSavedInternalEnvs] = useState<string[]>([]);
  const [externalEnvs, setExternalEnvs] = useState<ExternalEnvironment[]>([]);
  const [saving, setSaving] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [newType, setNewType] = useState<string>("");
  const [adding, setAdding] = useState(false);
  const [internalOn, setInternalOn] = useState(false);
  const [externalOn, setExternalOn] = useState(false);

  const load = async () => {
    const [{ data: settings }, { data: external }, { data: course }] = await Promise.all([
      supabase.from("internal_coding_environments").select("environments, internal_coding_environments_enabled").eq("course_id", courseId).maybeSingle(),
      supabase.from("external_coding_environments").select("id, title, description, environment_type, is_enabled, position").eq("course_id", courseId).order("position"),
      supabase.from("courses").select("external_coding_environments_enabled").eq("id", courseId).maybeSingle(),
    ]);
    setInternalOn(!!settings?.internal_coding_environments_enabled);
    setExternalOn(!!course?.external_coding_environments_enabled);
    const selected = (settings?.environments as string[] | undefined) ?? [];
    setInternalEnvs(selected);
    setSavedInternalEnvs(selected);
    setExternalEnvs((external ?? []) as ExternalEnvironment[]);
  };
  useEffect(() => { void load(); }, [courseId]);

  const saveInternalEnvironments = async () => {
    setSaving(true);
    const ordered = INTERNAL_ENVIRONMENTS.map((environment) => environment.id).filter((id) => internalEnvs.includes(id));
    const { error } = await supabase.from("internal_coding_environments").upsert(
      { course_id: courseId, environments: ordered },
      { onConflict: "course_id" },
    );
    setSaving(false);
    if (error) { toast.error(`Could not save internal coding environment: ${error.message}`); return; }
    setSavedInternalEnvs(ordered);
    toast.success(ordered.length ? "Internal coding environment updated" : "Internal coding environment selection cleared");
  };

  const toggleInternalEnvironment = async (on: boolean) => {
    const { error } = await supabase.from("internal_coding_environments").upsert(
      { course_id: courseId, internal_coding_environments_enabled: on, environments: savedInternalEnvs },
      { onConflict: "course_id" },
    );
    if (error) { toast.error(`Could not update internal coding environment: ${error.message}`); return; }
    setInternalOn(on);
    toast.success(on ? "Internal coding environment turned on" : "Internal coding environment turned off");
  };

  const toggleExternalEnvironment = async (on: boolean) => {
    const { error } = await supabase.from("courses").update({ external_coding_environments_enabled: on }).eq("id", courseId);
    if (error) { toast.error(`Could not update external coding environment: ${error.message}`); return; }
    setExternalOn(on);
    toast.success(on ? "External coding environment turned on" : "External coding environment turned off");
  };

  const addExternalEnvironment = async () => {
    if (!newTitle.trim() || !newType) return;
    setAdding(true);
    const position = (externalEnvs.at(-1)?.position ?? 0) + 1;
    const { error } = await supabase.from("external_coding_environments").insert({
      course_id: courseId,
      title: newTitle.trim(),
      description: newDesc.trim() || null,
      environment_type: newType,
      position,
      created_by: user?.id ?? null,
    });
    setAdding(false);
    if (error) { toast.error(`Could not add external coding environment: ${error.message}`); return; }
    setNewTitle("");
    setNewDesc("");
    setNewType("");
    toast.success("External coding environment added");
    void load();
  };

  const updateExternalEnvironment = async (id: string, patch: Partial<ExternalEnvironment>) => {
    const { error } = await supabase.from("external_coding_environments").update(patch).eq("id", id);
    if (error) { toast.error(`Could not update external coding environment: ${error.message}`); return; }
    setExternalEnvs((list) => list.map((environment) => (environment.id === id ? { ...environment, ...patch } : environment)));
  };

  const removeExternalEnvironment = async (environment: ExternalEnvironment) => {
    if (!window.confirm(`Remove external coding environment "${environment.title}"?`)) return;
    const { error } = await supabase.from("external_coding_environments").delete().eq("id", environment.id);
    if (error) { toast.error(`Could not remove external coding environment: ${error.message}`); return; }
    setExternalEnvs((list) => list.filter((item) => item.id !== environment.id));
  };

  const dirty = internalEnvs.slice().sort().join() !== savedInternalEnvs.slice().sort().join();

  return (
    <div className="rounded-lg border p-4 space-y-5">
      <div className="flex items-center gap-2">
        <FlaskConical className="h-4 w-4 text-primary" />
        <h3 className="text-sm font-semibold">Coding Environment</h3>
      </div>

      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-medium">Internal coding environment</h4>
          <Badge variant="outline" className="text-[10px]">{internalOn ? "On" : "Off"}</Badge>
          <Switch className="ml-auto" checked={internalOn} onCheckedChange={toggleInternalEnvironment} aria-label="Turn internal coding environment on or off" />
        </div>
        <p className="text-xs text-muted-foreground">Pick the environments this course's professor can use. Use the switch to turn the internal coding environment on or off; your choices are kept either way.</p>
        <div className="flex flex-wrap gap-4">
          {INTERNAL_ENVIRONMENTS.map((environment) => (
            <label key={environment.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={internalEnvs.includes(environment.id)}
                onCheckedChange={(checked) => setInternalEnvs((current) => checked
                  ? [...new Set([...current, environment.id])]
                  : current.filter((id) => id !== environment.id))}
              />
              {environment.label}
            </label>
          ))}
        </div>
        <Button size="sm" onClick={saveInternalEnvironments} disabled={!dirty || saving}>
          {saving && <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />}Save internal coding environment
        </Button>
      </section>

      <section className="space-y-3">
        <div className="flex items-center gap-2">
          <h4 className="text-sm font-medium">External coding environment</h4>
          <Badge variant="outline" className="text-[10px]">{externalOn ? "On" : "Off"}</Badge>
          <Switch className="ml-auto" checked={externalOn} onCheckedChange={toggleExternalEnvironment} aria-label="Turn external coding environment on or off" />
        </div>
        <p className="text-xs text-muted-foreground">Each external environment has its own compute type. The switch above turns all external environments on or off; each environment can also be turned off on its own.</p>
        {externalEnvs.length === 0 && <p className="text-xs text-muted-foreground italic">No external coding environments yet.</p>}
        {externalEnvs.map((environment) => (
          <div key={environment.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{environment.title}</div>
              {environment.description && <div className="text-xs text-muted-foreground">{environment.description}</div>}
            </div>
            <Select value={environment.environment_type} onValueChange={(value) => updateExternalEnvironment(environment.id, { environment_type: value })}>
              <SelectTrigger className="h-8 w-56 text-xs" aria-label={`Environment for ${environment.title}`}><SelectValue /></SelectTrigger>
              <SelectContent>{EXTERNAL_ENVIRONMENT_TYPES.map((type) => <SelectItem key={type.id} value={type.id}>{type.label}</SelectItem>)}</SelectContent>
            </Select>
            <label className="flex items-center gap-2 text-xs">
              <Switch checked={environment.is_enabled} onCheckedChange={(checked) => updateExternalEnvironment(environment.id, { is_enabled: checked })} aria-label={`Enable ${environment.title}`} /> Enabled
            </label>
            <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => removeExternalEnvironment(environment)} aria-label={`Remove ${environment.title}`}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="grid gap-2 rounded-md border border-dashed p-3 sm:grid-cols-[1fr_1fr_14rem_auto]">
          <Input placeholder="Environment name" aria-label="New external environment name" value={newTitle} onChange={(event) => setNewTitle(event.target.value)} className="h-8 text-xs" />
          <Input placeholder="Description (optional)" aria-label="New external environment description" value={newDesc} onChange={(event) => setNewDesc(event.target.value)} className="h-8 text-xs" />
          <Select value={newType} onValueChange={setNewType}>
            <SelectTrigger className="h-8 text-xs" aria-label="New external environment type"><SelectValue placeholder="Environment" /></SelectTrigger>
            <SelectContent>{EXTERNAL_ENVIRONMENT_TYPES.map((type) => <SelectItem key={type.id} value={type.id}>{type.label}</SelectItem>)}</SelectContent>
          </Select>
          <Button size="sm" onClick={addExternalEnvironment} disabled={!newTitle.trim() || !newType || adding} className="gap-1">
            {adding ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}Add
          </Button>
        </div>
      </section>
    </div>
  );
}
