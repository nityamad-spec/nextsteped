import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { pathResponse, pathFailure, PathwayError } from "../_shared/pathway-access.ts";
import { loadStudentNavigation } from "../_shared/student-navigation-storage.ts";
const schema = z.object({ pathId: z.string().uuid(), allowed: z.array(z.enum(["learning-path", "daily-dsa", "pathway-diagnostics", "job-listings", "capstone", "communication"])).max(6).optional() }).strict();
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") throw new PathwayError(405, "Use POST.");
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new PathwayError(400, "Provide valid student navigation settings.");
    const { pathId, allowed } = parsed.data;
    const authorization = req.headers.get("Authorization");
    if (!authorization?.startsWith("Bearer ")) throw new PathwayError(401, "Please sign in again.");
    const url = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anon || !service) throw new PathwayError(503, "Student navigation is unavailable.");
    const client = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) throw new PathwayError(401, "Please sign in again.");
    const db = createClient(url, service, { auth: { persistSession: false } });
    const admin = await client.rpc("is_admin", { _user_id: user.id });
    if (admin.error) throw new PathwayError(503, "Could not verify access.");
    if (admin.data !== true) {
      if (allowed !== undefined) throw new PathwayError(403, "Only admins can change student navigation access.");
      if (!user.email || !user.email_confirmed_at) throw new PathwayError(403, "A verified enrollment is required.");
      const roster = await db.from("learning_path_roster").select("learning_path_id").eq("learning_path_id", pathId).eq("email", user.email.trim().toLowerCase()).maybeSingle();
      if (roster.error || !roster.data) throw new PathwayError(403, "You are not enrolled in this learning pathway.");
    }
    const path = await db.from("learning_paths").select("id").eq("id", pathId).maybeSingle();
    if (path.error || !path.data) throw new PathwayError(404, "Learning pathway not found.");
    if (allowed !== undefined) {
      const result = await db.storage.from("course-materials").upload(`pathway-content/${pathId}/student-navigation.json`, JSON.stringify({ version: 1, pathId, allowed: [...new Set(allowed)] }), { upsert: true, contentType: "application/json" });
      if (result.error) throw new PathwayError(503, "Could not save student navigation access.");
    }
    return pathResponse(await loadStudentNavigation(db, pathId));
  } catch (error) { return pathFailure(error); }
});
