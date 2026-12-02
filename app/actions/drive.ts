"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertActionProfile, AuthorizationError } from "@/lib/auth/rbac";
import { fail, ok, type ActionResponse } from "@/lib/action-utils";
import {
  downloadDriveFile,
  getAccessToken,
  isDriveConfigured,
  listDriveFiles,
  shareDriveFile,
  uploadToDrive,
  type DriveFile,
} from "@/lib/google/drive";
import { DOCUMENTS_BUCKET, MAX_DOCUMENT_BYTES, resolveMimeType, safeFileName } from "@/lib/documents-config";

export interface DriveStatus {
  configured: boolean;
  connected: boolean;
  email: string | null;
}

export async function getDriveStatusAction(): Promise<ActionResponse<DriveStatus>> {
  try {
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const { data } = await supabase
      .from("google_drive_connections")
      .select("google_email")
      .eq("user_id", ctx.user.id)
      .maybeSingle();
    return ok("", { configured: isDriveConfigured(), connected: Boolean(data), email: data?.google_email ?? null });
  } catch (err) {
    return fail(err);
  }
}

export async function listDriveFilesAction(query?: string, pageToken?: string): Promise<ActionResponse<{ files: DriveFile[]; nextPageToken?: string }>> {
  try {
    const q = z.string().max(100).optional().parse(query);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const token = await getAccessToken(supabase, ctx.user.id);
    return ok("", await listDriveFiles(token, q, pageToken));
  } catch (err) {
    return fail(err, "Google Drive indisponible.");
  }
}

/** Import a Drive file into the document store (copied into private Supabase Storage). */
export async function importDriveFileAction(
  fileId: string,
  target: { folder_id?: string | null; department_id?: string | null; visibility?: "TEAM" | "DEPARTMENT" | "RESTRICTED" }
): Promise<ActionResponse<{ id: string }>> {
  try {
    const id = z.string().min(5).max(200).regex(/^[\w-]+$/).parse(fileId);
    const t = z
      .object({
        folder_id: z.string().uuid().nullable().optional(),
        department_id: z.string().uuid().nullable().optional(),
        visibility: z.enum(["TEAM", "DEPARTMENT", "RESTRICTED"]).default("TEAM"),
      })
      .parse(target);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const token = await getAccessToken(supabase, ctx.user.id);
    const file = await downloadDriveFile(token, id);
    if (file.buffer.byteLength > MAX_DOCUMENT_BYTES) throw new AuthorizationError("Fichier trop volumineux (50 Mo max).");
    const mime = resolveMimeType(file.name, file.mimeType);
    if (!mime) throw new AuthorizationError("Type de fichier non pris en charge.");

    const docId = randomUUID();
    const path = `${docId}/v1-${safeFileName(file.name)}`;
    const { error: insErr } = await supabase.from("documents").insert({
      id: docId,
      title: file.name.slice(0, 200),
      folder_id: t.folder_id ?? null,
      department_id: t.department_id ?? null,
      visibility: t.visibility,
      source: "GOOGLE_DRIVE",
      external_id: id,
      external_url: file.webViewLink,
      file_name: file.name,
      mime_type: mime,
      file_size: file.buffer.byteLength,
      storage_path: path,
      upload_status: "PENDING",
      created_by: ctx.user.id,
    });
    if (insErr) throw insErr;

    const { error: upErr } = await supabase.storage.from(DOCUMENTS_BUCKET).upload(path, file.buffer, { contentType: mime });
    if (upErr) {
      await supabase.from("documents").delete().eq("id", docId);
      throw upErr;
    }
    await supabase.from("documents").update({ upload_status: "READY" }).eq("id", docId);
    await supabase.from("document_versions").insert({
      document_id: docId,
      version: 1,
      storage_path: path,
      file_name: file.name,
      mime_type: mime,
      file_size: file.buffer.byteLength,
      uploaded_by: ctx.user.id,
      note: "Importé depuis Google Drive",
    });
    revalidatePath("/dashboard/documents");
    return ok(`« ${file.name} » importé depuis Google Drive.`, { id: docId });
  } catch (err) {
    return fail(err, "Import Google Drive impossible.");
  }
}

/** Send a document to the user's Drive and optionally share it with team members by e-mail. */
export async function exportDocumentToDriveAction(
  documentId: string,
  shareWith: { user_ids?: string[]; role?: "reader" | "writer" } = {}
): Promise<ActionResponse<{ url: string | null }>> {
  try {
    const id = z.string().uuid().parse(documentId);
    const share = z
      .object({ user_ids: z.array(z.string().uuid()).max(30).default([]), role: z.enum(["reader", "writer"]).default("reader") })
      .parse(shareWith);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const { data: doc } = await supabase
      .from("documents")
      .select("storage_path, file_name, mime_type")
      .eq("id", id)
      .maybeSingle();
    if (!doc) throw new AuthorizationError("Document introuvable.");
    const { data: blob, error } = await supabase.storage.from(DOCUMENTS_BUCKET).download(doc.storage_path);
    if (error || !blob) throw error ?? new Error("Lecture du fichier impossible");

    const token = await getAccessToken(supabase, ctx.user.id);
    const uploaded = await uploadToDrive(token, doc.file_name, doc.mime_type || "application/octet-stream", Buffer.from(await blob.arrayBuffer()));

    if (share.user_ids.length) {
      const { data: people } = await supabase.from("profiles").select("email").in("id", share.user_ids);
      for (const p of people || []) {
        if (p.email) await shareDriveFile(token, uploaded.id, p.email, share.role);
      }
    }
    return ok(
      share.user_ids.length ? "Document envoyé sur Google Drive et partagé." : "Document envoyé sur votre Google Drive.",
      { url: uploaded.webViewLink ?? null }
    );
  } catch (err) {
    return fail(err, "Export vers Google Drive impossible.");
  }
}
