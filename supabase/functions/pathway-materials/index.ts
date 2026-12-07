import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { z } from "npm:zod@3";
import { requirePathAccess, pathFailure, pathResponse, PathwayError } from "../_shared/pathway-access.ts";
import { isPathMaterialStoragePath } from "../_shared/pathway-material-scope.ts";
const id = z.string().uuid();
const actionSchema = z.object({ pathId: id, fileId: id, action: z.enum(["download", "delete"]) }).strict();
const uploadSchema = z.object({ pathId: id, moduleId: id, folderType: z.enum(["syllabus", "teaching-materials", "lesson-plans"]), replaceId: id.optional() });
const allowedExtension = /\.(pdf|pptx?|docx?|txt|csv|png|jpe?g|webp)$/i;
Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (req.method !== "POST") throw new PathwayError(405, "Use POST.");
    if (req.headers.get("Content-Type")?.includes("multipart/form-data")) {
      const form = await req.formData();
      const parsed = uploadSchema.safeParse({ pathId: form.get("pathId"), moduleId: form.get("moduleId"), folderType: form.get("folderType"), replaceId: form.get("replaceId") ?? undefined });
      const file = form.get("file");
      if (!parsed.success || !(file instanceof File)) throw new PathwayError(400, "Select a file and a pathway module.");
      if (!file.size || file.size > 10 * 1024 * 1024 || !allowedExtension.test(file.name)) throw new PathwayError(400, "Choose a supported document or image up to 10 MB.");
      const { pathId, moduleId, folderType, replaceId } = parsed.data;
      const { client, storage, user } = await requirePathAccess(req, pathId, "content", true);
      const module = await client.from("learning_path_modules").select("id").eq("id", moduleId).eq("learning_path_id", pathId).single();
      if (module.error) throw new PathwayError(403, "This module is not available in the selected pathway.");
      let oldPath: string | undefined;
      if (replaceId) {
        const old = await client.from("course_material_files").select("storage_path,folder_type").eq("id", replaceId).eq("learning_path_id", pathId).eq("module_id", moduleId).is("course_id", null).single();
        if (old.error || old.data.folder_type !== folderType) throw new PathwayError(403, "Replacement must stay in the original module and folder.");
        if (!isPathMaterialStoragePath(old.data.storage_path, pathId, moduleId)) throw new PathwayError(403, "This file’s storage location does not match its pathway module.");
        oldPath = old.data.storage_path;
      }
      const storagePath = `${pathId}/pathway/${moduleId}/${crypto.randomUUID()}/${file.name.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
      const uploaded = await storage.from("course-materials").upload(storagePath, file, { contentType: "application/octet-stream", upsert: false });
      if (uploaded.error) throw new PathwayError(500, "Could not upload the file.");
      const values = { file_name: file.name, file_size: file.size, storage_path: storagePath, rag_status: "skipped", rag_error: null, rag_indexed_at: null, content_hash: null };
      const saved = replaceId
        ? await client.from("course_material_files").update(values).eq("id", replaceId).eq("learning_path_id", pathId).eq("module_id", moduleId).is("course_id", null).select("id").single()
        : await client.from("course_material_files").insert({ ...values, course_id: null, learning_path_id: pathId, module_id: moduleId, folder_type: folderType, teacher_id: user.id }).select("id").single();
      if (saved.error) { await storage.from("course-materials").remove([storagePath]); throw new PathwayError(403, "Could not save the file. Check your pathway editing access."); }
      // Replacement bytes stay unindexed; this assistant never consumes RAG chunks.
      if (oldPath) {
        const { error: cleanup } = await storage.from("course-materials").remove([oldPath]);
        if (cleanup) console.error("Pathway replaced-file cleanup failed");
      }
      return pathResponse({ id: saved.data.id });
    }
    const parsed = actionSchema.safeParse(await req.json());
    if (!parsed.success) throw new PathwayError(400, "Provide a valid pathway file action.");
    const { pathId, fileId, action } = parsed.data;
    const { client, storage } = await requirePathAccess(req, pathId, "content", action === "delete");
    const result = await client.from("course_material_files").select("id,storage_path,file_name,module_id").eq("id", fileId).eq("learning_path_id", pathId).is("course_id", null).single();
    if (result.error || !result.data.module_id) throw new PathwayError(404, "File not found in this pathway.");
    if (!isPathMaterialStoragePath(result.data.storage_path, pathId, result.data.module_id)) throw new PathwayError(403, "This file’s storage location does not match its pathway module.");
    if (action === "download") {
      const link = await storage.from("course-materials").createSignedUrl(result.data.storage_path, 60, { download: result.data.file_name });
      if (link.error) throw new PathwayError(500, "Could not download the file.");
      return pathResponse({ url: link.data.signedUrl });
    }
    const removed = await client.from("course_material_files").delete().eq("id", fileId).eq("learning_path_id", pathId).is("course_id", null).select("id").single();
    if (removed.error) throw new PathwayError(403, "Could not remove the file.");
    const cleanup = await storage.from("course-materials").remove([result.data.storage_path]);
    if (cleanup.error) console.error("Pathway deleted-file cleanup failed");
    return pathResponse({ deleted: true });
  } catch (error) { return pathFailure(error); }
});
