"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertActionProfile, AuthorizationError } from "@/lib/auth/rbac";
import type { TablesUpdate } from "@/types/database";
import { fail, invalid, ok, type ActionResponse } from "@/lib/action-utils";
import {
  DOCUMENTS_BUCKET,
  MAX_DOCUMENT_BYTES,
  resolveMimeType,
  safeFileName,
} from "@/lib/documents-config";

const uuid = z.string().uuid("Identifiant invalide");
const optionalUuid = uuid.optional().nullable().or(z.literal("")).transform((v) => v || null);

const FileMetaSchema = z.object({
  file_name: z.string().trim().min(1).max(255),
  mime_type: z.string().max(200).optional().nullable(),
  file_size: z.coerce.number().int().min(1, "Fichier vide").max(MAX_DOCUMENT_BYTES, "Fichier trop volumineux (50 Mo max)"),
});

const PrepareSchema = FileMetaSchema.extend({
  title: z.string().trim().max(200).optional().nullable(),
  description: z.string().trim().max(2000).optional().nullable(),
  folder_id: optionalUuid,
  department_id: optionalUuid,
  project_id: optionalUuid,
  task_id: optionalUuid,
  meeting_id: optionalUuid,
  visibility: z.enum(["TEAM", "DEPARTMENT", "RESTRICTED"]).default("TEAM"),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]),
});

function revalidateDocs(doc?: { task_id?: string | null; meeting_id?: string | null }) {
  revalidatePath("/dashboard/documents");
  if (doc?.task_id) revalidatePath(`/dashboard/tasks/${doc.task_id}`);
  if (doc?.meeting_id) revalidatePath(`/dashboard/meetings/${doc.meeting_id}`);
}

export interface PreparedUpload {
  documentId: string;
  path: string;
  version: number;
  mimeType: string;
}

/** Step 1: register the document and get the storage path the browser must upload to. */
export async function prepareDocumentUploadAction(raw: unknown): Promise<ActionResponse<PreparedUpload>> {
  try {
    const ctx = await assertActionProfile();
    const parsed = PrepareSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Fichier refusé");
    const d = parsed.data;
    const mime = resolveMimeType(d.file_name, d.mime_type);
    if (!mime) throw new AuthorizationError("Type de fichier non autorisé (PDF, DOCX, XLSX, PPTX, ZIP, images, vidéos, audio, texte).");

    const supabase = await createClient();
    const id = randomUUID();
    const path = `${id}/v1-${safeFileName(d.file_name)}`;
    const { error } = await supabase.from("documents").insert({
      id,
      title: (d.title || d.file_name).slice(0, 200),
      description: d.description || null,
      folder_id: d.folder_id,
      department_id: d.department_id,
      project_id: d.project_id,
      task_id: d.task_id,
      meeting_id: d.meeting_id,
      visibility: d.task_id || d.meeting_id ? "RESTRICTED" : d.visibility,
      tags: d.tags,
      file_name: d.file_name,
      mime_type: mime,
      file_size: d.file_size,
      storage_path: path,
      upload_status: "PENDING",
      created_by: ctx.user.id,
    });
    if (error) throw error;
    return ok("", { documentId: id, path, version: 1, mimeType: mime });
  } catch (err) {
    return fail(err, "Préparation du téléversement impossible.");
  }
}

async function objectExists(supabase: Awaited<ReturnType<typeof createClient>>, path: string) {
  const [folder, ...rest] = path.split("/");
  const name = rest.join("/");
  const { data } = await supabase.storage.from(DOCUMENTS_BUCKET).list(folder, { search: name, limit: 10 });
  return Boolean(data?.some((o) => o.name === name));
}

/** Step 2: after the browser upload, mark the document as ready and record version 1. */
export async function finalizeDocumentUploadAction(documentId: string): Promise<ActionResponse<{ id: string }>> {
  try {
    const id = uuid.parse(documentId);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const { data: doc, error } = await supabase
      .from("documents")
      .select("id, storage_path, file_name, mime_type, file_size, upload_status, task_id, meeting_id")
      .eq("id", id)
      .maybeSingle();
    if (error || !doc) throw new AuthorizationError("Document introuvable.");
    if (doc.upload_status === "READY") return ok("Déjà finalisé.", { id });
    if (!(await objectExists(supabase, doc.storage_path))) {
      throw new AuthorizationError("Le fichier n'a pas été reçu par le stockage.");
    }
    const { error: upErr } = await supabase.from("documents").update({ upload_status: "READY" }).eq("id", id);
    if (upErr) throw upErr;
    await supabase.from("document_versions").insert({
      document_id: id,
      version: 1,
      storage_path: doc.storage_path,
      file_name: doc.file_name,
      mime_type: doc.mime_type,
      file_size: doc.file_size,
      uploaded_by: ctx.user.id,
      note: "Version initiale",
    });
    revalidateDocs(doc);
    return ok("Document ajouté.", { id });
  } catch (err) {
    return fail(err, "Finalisation impossible.");
  }
}

/** Remove a document whose upload failed (only while still pending). */
export async function cancelPendingUploadAction(documentId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    await assertActionProfile();
    const supabase = await createClient();
    await supabase.from("documents").delete().eq("id", id).eq("upload_status", "PENDING");
    return ok("");
  } catch (err) {
    return fail(err);
  }
}

/** New version: returns the path for the next version. */
export async function prepareNewVersionAction(documentId: string, raw: unknown): Promise<ActionResponse<PreparedUpload>> {
  try {
    const id = uuid.parse(documentId);
    await assertActionProfile();
    const meta = FileMetaSchema.parse(raw);
    const mime = resolveMimeType(meta.file_name, meta.mime_type);
    if (!mime) throw new AuthorizationError("Type de fichier non autorisé.");
    const supabase = await createClient();
    const { data: doc } = await supabase.from("documents").select("id, current_version").eq("id", id).maybeSingle();
    if (!doc) throw new AuthorizationError("Document introuvable.");
    const version = doc.current_version + 1;
    return ok("", { documentId: id, path: `${id}/v${version}-${safeFileName(meta.file_name)}`, version, mimeType: mime });
  } catch (err) {
    return fail(err, "Nouvelle version impossible.");
  }
}

export async function finalizeNewVersionAction(
  documentId: string,
  raw: unknown
): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    const ctx = await assertActionProfile();
    const data = FileMetaSchema.extend({
      version: z.coerce.number().int().min(2),
      path: z.string().min(3).max(400),
      note: z.string().trim().max(500).optional().nullable(),
    }).parse(raw);
    if (!data.path.startsWith(`${id}/v${data.version}-`)) throw new AuthorizationError("Chemin de version invalide.");
    const mime = resolveMimeType(data.file_name, data.mime_type);
    const supabase = await createClient();
    if (!(await objectExists(supabase, data.path))) throw new AuthorizationError("Le fichier n'a pas été reçu.");

    const { error: vErr } = await supabase.from("document_versions").insert({
      document_id: id,
      version: data.version,
      storage_path: data.path,
      file_name: data.file_name,
      mime_type: mime,
      file_size: data.file_size,
      note: data.note || null,
      uploaded_by: ctx.user.id,
    });
    if (vErr) throw vErr;
    const { data: doc, error } = await supabase
      .from("documents")
      .update({
        current_version: data.version,
        storage_path: data.path,
        file_name: data.file_name,
        mime_type: mime,
        file_size: data.file_size,
      })
      .eq("id", id)
      .select("task_id, meeting_id")
      .single();
    if (error) throw error;
    revalidateDocs(doc);
    return ok(`Version ${data.version} enregistrée.`);
  } catch (err) {
    return fail(err, "Enregistrement de la version impossible.");
  }
}

/** Short-lived signed URL for preview or download (RLS-checked by Storage). */
export async function getDocumentUrlAction(
  documentId: string,
  options: { download?: boolean; version?: number } = {}
): Promise<ActionResponse<{ url: string; fileName: string; mimeType: string | null }>> {
  try {
    const id = uuid.parse(documentId);
    await assertActionProfile();
    const supabase = await createClient();
    const { data: doc } = await supabase
      .from("documents")
      .select("storage_path, file_name, mime_type, source, external_url")
      .eq("id", id)
      .maybeSingle();
    if (!doc) throw new AuthorizationError("Document introuvable ou accès refusé.");

    let path = doc.storage_path;
    let fileName = doc.file_name;
    let mime = doc.mime_type;
    if (options.version) {
      const { data: v } = await supabase
        .from("document_versions")
        .select("storage_path, file_name, mime_type")
        .eq("document_id", id)
        .eq("version", options.version)
        .maybeSingle();
      if (!v) throw new AuthorizationError("Version introuvable.");
      path = v.storage_path;
      fileName = v.file_name;
      mime = v.mime_type;
    }

    const { data, error } = await supabase.storage
      .from(DOCUMENTS_BUCKET)
      .createSignedUrl(path, 600, options.download ? { download: fileName } : undefined);
    if (error || !data) throw error ?? new Error("URL indisponible");
    return ok("", { url: data.signedUrl, fileName, mimeType: mime });
  } catch (err) {
    return fail(err, "Fichier indisponible.");
  }
}

const UpdateSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).optional().nullable(),
  folder_id: optionalUuid.optional(),
  department_id: optionalUuid.optional(),
  project_id: optionalUuid.optional(),
  visibility: z.enum(["TEAM", "DEPARTMENT", "RESTRICTED"]).optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});

export async function updateDocumentAction(documentId: string, raw: unknown): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    await assertActionProfile();
    const parsed = UpdateSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors);
    const supabase = await createClient();
    const patch = Object.fromEntries(
      Object.entries(parsed.data).filter(([, v]) => v !== undefined)
    ) as TablesUpdate<"documents">;
    const { data, error } = await supabase.from("documents").update(patch).eq("id", id).select("id, task_id, meeting_id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Modification non autorisée.");
    revalidateDocs(data[0]);
    return ok("Document mis à jour.");
  } catch (err) {
    return fail(err);
  }
}

export async function deleteDocumentAction(documentId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    await assertActionProfile();
    const supabase = await createClient();
    const { data: doc } = await supabase.from("documents").select("id, task_id, meeting_id").eq("id", id).maybeSingle();
    if (!doc) throw new AuthorizationError("Document introuvable.");
    const { data: versions } = await supabase.from("document_versions").select("storage_path").eq("document_id", id);
    const { data: deleted, error } = await supabase.from("documents").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!deleted?.length) throw new AuthorizationError("Suppression non autorisée.");
    const paths = (versions || []).map((v) => v.storage_path);
    if (paths.length) await supabase.storage.from(DOCUMENTS_BUCKET).remove(paths);
    revalidateDocs(doc);
    return ok("Document supprimé.");
  } catch (err) {
    return fail(err, "Suppression impossible.");
  }
}

/** Share with specific members (VIEW / EDIT). */
export async function shareDocumentAction(
  documentId: string,
  userIds: string[],
  permission: "VIEW" | "EDIT" = "VIEW"
): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    const ids = z.array(uuid).min(1).max(50).parse(userIds);
    const perm = z.enum(["VIEW", "EDIT"]).parse(permission);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const { error } = await supabase
      .from("document_permissions")
      .upsert(
        ids.map((user_id) => ({ document_id: id, user_id, permission: perm, granted_by: ctx.user.id })),
        { onConflict: "document_id,user_id" }
      );
    if (error) throw error;
    revalidateDocs();
    return ok(`Document partagé avec ${ids.length} membre(s).`);
  } catch (err) {
    return fail(err, "Partage impossible.");
  }
}

export async function revokeDocumentPermissionAction(documentId: string, userId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(documentId);
    const uid = uuid.parse(userId);
    await assertActionProfile();
    const supabase = await createClient();
    const { error } = await supabase.from("document_permissions").delete().eq("document_id", id).eq("user_id", uid);
    if (error) throw error;
    revalidateDocs();
    return ok("Accès retiré.");
  } catch (err) {
    return fail(err);
  }
}

/** Secure public link (token, optional expiry and download quota). */
export async function createShareLinkAction(
  documentId: string,
  options: { expiresInDays?: number | null; maxDownloads?: number | null }
): Promise<ActionResponse<{ url: string; token: string }>> {
  try {
    const id = uuid.parse(documentId);
    const opts = z
      .object({
        expiresInDays: z.coerce.number().int().min(1).max(90).nullable().optional(),
        maxDownloads: z.coerce.number().int().min(1).max(1000).nullable().optional(),
      })
      .parse(options);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const expires = opts.expiresInDays ? new Date(Date.now() + opts.expiresInDays * 86_400_000).toISOString() : null;
    const { data, error } = await supabase
      .from("document_share_links")
      .insert({ document_id: id, created_by: ctx.user.id, expires_at: expires, max_downloads: opts.maxDownloads ?? null })
      .select("token")
      .single();
    if (error || !data) throw error ?? new Error("Lien impossible");
    const base = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || "";
    revalidateDocs();
    return ok("Lien sécurisé créé.", { token: data.token, url: `${base}/s/${data.token}` });
  } catch (err) {
    return fail(err, "Création du lien impossible.");
  }
}

export async function revokeShareLinkAction(linkId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(linkId);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("document_share_links")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Lien introuvable ou non autorisé.");
    revalidateDocs();
    return ok("Lien révoqué.");
  } catch (err) {
    return fail(err);
  }
}

/* ------------------------------------------------------------- folders --- */
const FolderSchema = z.object({
  name: z.string().trim().min(1, "Nom requis").max(120),
  parent_id: optionalUuid,
  department_id: optionalUuid,
  project_id: optionalUuid,
});

export async function createFolderAction(raw: unknown): Promise<ActionResponse<{ id: string }>> {
  try {
    const ctx = await assertActionProfile();
    const parsed = FolderSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Dossier invalide");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("document_folders")
      .insert({ ...parsed.data, created_by: ctx.user.id })
      .select("id")
      .single();
    if (error || !data) throw error ?? new Error("Création impossible");
    revalidateDocs();
    return ok("Dossier créé.", data);
  } catch (err) {
    return fail(err, "Création du dossier impossible.");
  }
}

export async function renameFolderAction(folderId: string, name: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(folderId);
    const value = z.string().trim().min(1).max(120).parse(name);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.from("document_folders").update({ name: value }).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Renommage non autorisé.");
    revalidateDocs();
    return ok("Dossier renommé.");
  } catch (err) {
    return fail(err);
  }
}

export async function deleteFolderAction(folderId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(folderId);
    await assertActionProfile();
    const supabase = await createClient();
    const { count } = await supabase.from("documents").select("id", { count: "exact", head: true }).eq("folder_id", id);
    if (count && count > 0) throw new AuthorizationError("Le dossier contient des documents : déplacez-les ou supprimez-les d'abord.");
    const { data, error } = await supabase.from("document_folders").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Suppression non autorisée.");
    revalidateDocs();
    return ok("Dossier supprimé.");
  } catch (err) {
    return fail(err);
  }
}

/** Details for the document side panel (versions, permissions, secure links). */
export async function getDocumentDetailAction(documentId: string): Promise<ActionResponse<import("@/lib/data/documents").DocumentDetail>> {
  try {
    const id = uuid.parse(documentId);
    const ctx = await assertActionProfile();
    const { getDocumentDetail } = await import("@/lib/data/documents");
    const detail = await getDocumentDetail(id, ctx);
    if (!detail) throw new AuthorizationError("Document introuvable ou accès refusé.");
    return ok("", detail);
  } catch (err) {
    return fail(err);
  }
}
