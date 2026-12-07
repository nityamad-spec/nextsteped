import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

export class PathwayError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function pathResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
export async function requirePathAccess(req: Request, pathId: string, section: "assistant" | "content" | "setup", write = false) {
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) throw new PathwayError(401, "Please sign in again.");
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !anon || !service) throw new PathwayError(503, "Pathway service is unavailable.");
  const client = createClient(url, anon, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: auth, error } = await client.auth.getUser(authorization.slice(7));
  if (error || !auth.user) throw new PathwayError(401, "Please sign in again.");
  const access = await client.rpc("can_access_learning_path_section", { _path_id: pathId, _section: section });
  if (access.error || access.data !== true) throw new PathwayError(403, "This pathway section is not available for your role.");
  if (write) {
    const editable = await client.rpc("can_edit_learning_path_step", { _path_id: pathId, _step: "lesson_plan" });
    if (editable.error || editable.data !== true) throw new PathwayError(403, "Lesson Plan editing permission is required to manage files.");
  }
  return { client, user: auth.user, storage: createClient(url, service, { auth: { persistSession: false } }).storage };
}
export function pathFailure(error: unknown) {
  return pathResponse({ error: error instanceof PathwayError ? error.message : "The pathway request could not be completed." }, error instanceof PathwayError ? error.status : 500);
}
