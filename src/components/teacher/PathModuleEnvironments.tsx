import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, Server } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import TemplatePreviewDialog from "@/components/admin/environments/TemplatePreviewDialog";

type Choice = { id: string; module_id: string | null; title: string; description: string | null; access_type: string | null; template_title: string; template_slug: string; template_category: string };

export function usePathEnvironments(pathId: string) {
  return useQuery({ queryKey: ["path-environment-choices", pathId], enabled: Boolean(pathId), queryFn: async () => {
    const { data, error } = await supabase.rpc("path_environment_choices", { _path_id: pathId });
    if (error) throw error;
    return (data ?? []) as Choice[];
  }});
}

const accessLabel = (a: string | null) => a === "container" ? "Container" : a === "web_interface" ? "Web interface" : null;

export default function PathModuleEnvironments({ environments, error }: { environments: Choice[]; error?: boolean }) {
  const [preview, setPreview] = useState<Choice | null>(null);
  if (error) return <p role="alert" className="text-sm text-destructive">Could not load project environments.</p>;
  return <div className="space-y-2">
    {!environments.length ? <p className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-sm text-muted-foreground"><Server className="h-4 w-4" />No project environment configured by an admin for this module.</p>
      : environments.map(env => <article key={env.id} className="flex flex-wrap items-start gap-3 rounded-lg border bg-muted/30 p-4">
        <Server className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Project environment</p>
          <h4 className="break-words font-semibold">{env.title}</h4>
          <div className="flex flex-wrap gap-2"><Badge variant="secondary">{env.template_title}</Badge><Badge variant="outline" className="capitalize">{env.template_category}</Badge>{accessLabel(env.access_type) && <Badge variant="outline">{accessLabel(env.access_type)}</Badge>}</div>
          {env.description && <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{env.description}</p>}
        </div>
        <Button type="button" variant="outline" size="sm" aria-label={`Preview ${env.title}`} onClick={() => setPreview(env)}><Eye />Preview</Button>
      </article>)}
    {preview && <TemplatePreviewDialog key={preview.id} template={{ id: preview.id, title: preview.title, slug: preview.template_slug, category: preview.template_category, description: preview.description, integration_config: null, is_active: true } as unknown as Tables<"global_environment_templates">} onClose={() => setPreview(null)} />}
  </div>;
}
