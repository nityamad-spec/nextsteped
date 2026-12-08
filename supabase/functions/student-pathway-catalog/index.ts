import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { studentCurriculumState } from "../_shared/student-pathway-access.ts";
import { loadStudentNavigation } from "../_shared/student-navigation-storage.ts";

const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
});

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply({ error: "Please sign in." }, 401);
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) return reply({ error: "Pathways temporarily unavailable." }, 503);
  try {
    const userClient = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user?.email || !user.email_confirmed_at) return reply({ error: "Please sign in with a verified email." }, 401);
    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    // The email comes exclusively from the verified session, never the request.
    const roster = await db.from("learning_path_roster").select("learning_path_id").eq("email", user.email.trim().toLowerCase());
    if (roster.error) throw roster.error;
    const ids = [...new Set((roster.data ?? []).map(r => r.learning_path_id))];
    if (!ids.length) return reply({ paths: [] });
    const [catalog, diagnostic] = await Promise.all([
      db.from("learning_paths").select("id,name,description,status,learning_path_types!learning_paths_type_id_fkey(name,code)").in("id", ids).order("name"),
      userClient.rpc("student_path_diagnostics"),
    ]);
    if (catalog.error) throw catalog.error;
    if (diagnostic.error) throw diagnostic.error;
    const diagnosticPaths = diagnostic.data as { pathId: string; rounds: { order: number; status: string; unlocked: boolean }[] }[];
    const paths = await Promise.all((catalog.data ?? []).map(async path => {
      const navigation = await loadStudentNavigation(db, path.id);
      const rounds = diagnosticPaths.find(p => p.pathId === path.id)?.rounds ?? [];
      // Check all configured diagnostics, even if the listing RPC does not support this path type.
      const count = await db.from("learning_path_diagnostics").select("id", { count: "exact", head: true }).eq("learning_path_id", path.id);
      if (count.error) throw count.error;
      const state = studentCurriculumState(path.status, rounds.length ? rounds : count.count ? [{ order: 1, status: "not_started", unlocked: false }] : []);
      const base = { id: path.id, name: path.name, description: path.description,
        typeName: (path.learning_path_types as unknown as { name: string } | null)?.name ?? "Learning Pathway",
        typeCode: (path.learning_path_types as unknown as { code: string } | null)?.code, state, rounds, studentSections: navigation.effective };
      if (state !== "available" || !navigation.effective.includes("learning-path")) return { ...base, modules: [], units: [] };
      const modules = await db.from("learning_path_modules").select("id,title,description,module_number,estimated_hours")
        .eq("learning_path_id", path.id).eq("status", "published").order("module_number");
      if (modules.error) throw modules.error;
      const moduleIds = (modules.data ?? []).map(m => m.id);
      if (!moduleIds.length) return { ...base, modules: [], units: [] };
      const units = await db.from("lesson_plan_weeks").select("id,module_id,unit_number,week_name,overview,concepts,resources,est_hours")
        .eq("learning_path_id", path.id).is("course_id", null).eq("locked", false).in("module_id", moduleIds).order("unit_number");
      if (units.error) throw units.error;
      return { ...base, modules: modules.data ?? [], units: units.data ?? [] };
    }));
    return reply({ paths });
  } catch {
    return reply({ error: "Could not load your learning pathways. Please try again." }, 500);
  }
});