/**
 * validate-enrollment-code
 *
 * Purpose:
 *   Public real-time check of an enrollment code during student signup, so the
 *   UI can surface course info (or a specific error) before submission.
 *
 * Auth / Access:
 *   Public (no JWT); service-role backed lookup.
 *
 * Inputs:
 *   - enrollment_code: string
 *
 * Steps:
 *   1. Validate the body with Zod.
 *   2. Look up the course by enrollment_code.
 *   3. Return typed errors for not-found / not-published / not-open.
 *   4. On success return { valid: true, type: "academic", course: { id, name, course_code } }.
 */

// Public endpoint to validate an enrollment code in real time during signup.
// Returns { valid: true, type: "academic", course: { id, name, course_code } } or { valid: false, error }.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { z } from "https://esm.sh/zod@3.23.8";

import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { PATH_ENROLLMENT_COLUMNS, pathEnrollmentError } from "../_shared/path-enrollment.ts";

const BodySchema = z.object({
  enrollment_code: z.string().trim().min(1).max(50),
  include_learning_paths: z.boolean().optional().default(false),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const body = await req.json();
    const parsed = BodySchema.safeParse(body);
    if (!parsed.success) {
      return new Response(
        JSON.stringify({ valid: false, error: "Enrollment code is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const code = parsed.data.enrollment_code.trim();
    const adminClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    const { data: course, error: courseError } = await adminClient
      .from("courses")
      .select("id, name, course_code, enrollment_open, published")
      .eq("enrollment_code", code)
      .maybeSingle();

    if (courseError) throw courseError;
    if (!course && parsed.data.include_learning_paths) {
      // Path codes are generated uppercase; academic codes retain their existing exact matching.
      const { data: path, error: pathError } = await adminClient
        .from("learning_paths").select(PATH_ENROLLMENT_COLUMNS)
        .eq("enrollment_code", code.toUpperCase()).maybeSingle();
      if (pathError) throw pathError;
      if (path) {
        const error = pathEnrollmentError(path);
        return new Response(JSON.stringify(error ? { valid: false, error } : {
          valid: true, type: "learning_path", learning_path: { id: path.id, name: path.name },
        }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
    }
    if (!course) {
      return new Response(
        JSON.stringify({ valid: false, error: "Invalid enrollment code. Please check with your instructor." }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!course.published) {
      return new Response(
        JSON.stringify({ valid: false, error: "Your instructor hasn't published this course yet. Please ask them to publish it from their dashboard." }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }
    if (!course.enrollment_open) {
      return new Response(
        JSON.stringify({ valid: false, error: "Enrollment is closed for this course. Please contact your instructor to reopen it." }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    return new Response(
      JSON.stringify({ valid: true, type: "academic", course: { id: course.id, name: course.name, course_code: course.course_code } }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: any) {
    console.error("validate-enrollment-code error:", err);
    return new Response(
      JSON.stringify({ valid: false, error: "An unexpected error occurred" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
