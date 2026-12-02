import { createClient } from "@/lib/supabase/server";
import { isExecutiveRole, type AuthenticatedUserContext } from "@/lib/auth/rbac";

export interface FolderItem {
  id: string;
  name: string;
  parent_id: string | null;
  department_id: string | null;
  created_by: string | null;
  documents_count: number;
}

export interface DocumentItem {
  id: string;
  title: string;
  description: string | null;
  file_name: string;
  mime_type: string | null;
  file_size: number;
  folder_id: string | null;
  department_id: string | null;
  department_name: string | null;
  project_id: string | null;
  task_id: string | null;
  meeting_id: string | null;
  visibility: "TEAM" | "DEPARTMENT" | "RESTRICTED";
  source: "UPLOAD" | "GOOGLE_DRIVE";
  external_url: string | null;
  current_version: number;
  tags: string[];
  created_by: string | null;
  owner_name: string | null;
  created_at: string;
  updated_at: string;
  upload_status: string;
}

const DOC_SELECT =
  "id, title, description, file_name, mime_type, file_size, folder_id, department_id, project_id, task_id, meeting_id, visibility, source, external_url, current_version, tags, created_by, created_at, updated_at, upload_status, departments(name), owner:profiles!documents_created_by_fkey(full_name)";

type RawDoc = Omit<DocumentItem, "department_name" | "owner_name"> & {
  departments: { name: string } | null;
  owner: { full_name: string } | null;
};

function mapDoc(d: RawDoc): DocumentItem {
  const { departments, owner, ...rest } = d;
  return { ...rest, file_size: Number(rest.file_size), department_name: departments?.name ?? null, owner_name: owner?.full_name ?? null, tags: rest.tags || [] };
}

export async function getFolders(): Promise<FolderItem[]> {
  const supabase = await createClient();
  const [{ data: folders }, { data: docs }] = await Promise.all([
    supabase.from("document_folders").select("id, name, parent_id, department_id, created_by").order("name"),
    supabase.from("documents").select("folder_id").eq("upload_status", "READY").not("folder_id", "is", null),
  ]);
  const counts = new Map<string, number>();
  for (const d of docs || []) if (d.folder_id) counts.set(d.folder_id, (counts.get(d.folder_id) || 0) + 1);
  return (folders || []).map((f) => ({ ...f, documents_count: counts.get(f.id) || 0 }));
}

export async function getDocuments(options: { folderId?: string | null; search?: string; scope?: "folder" | "all" | "shared" | "mine"; userId?: string }): Promise<DocumentItem[]> {
  const supabase = await createClient();
  let q = supabase.from("documents").select(DOC_SELECT).eq("upload_status", "READY").order("updated_at", { ascending: false }).limit(300);
  const scope = options.scope ?? "folder";
  if (options.search) {
    const s = options.search.replace(/[%_,()]/g, " ").trim();
    if (s) q = q.or(`title.ilike.%${s}%,file_name.ilike.%${s}%`);
  } else if (scope === "folder") {
    q = options.folderId ? q.eq("folder_id", options.folderId) : q.is("folder_id", null).is("task_id", null).is("meeting_id", null);
  }
  if (scope === "mine" && options.userId) q = q.eq("created_by", options.userId);
  const { data } = await q;
  let docs = ((data as unknown as RawDoc[]) || []).map(mapDoc);
  if (scope === "shared" && options.userId) {
    const { data: perms } = await supabase.from("document_permissions").select("document_id").eq("user_id", options.userId);
    const ids = new Set((perms || []).map((p) => p.document_id));
    docs = docs.filter((d) => ids.has(d.id));
  }
  return docs;
}

export interface DocumentDetail {
  document: DocumentItem;
  canEdit: boolean;
  versions: { version: number; file_name: string; file_size: number; note: string | null; created_at: string; uploader_name: string | null }[];
  permissions: { user_id: string; full_name: string; permission: "VIEW" | "EDIT" }[];
  links: { id: string; token: string; expires_at: string | null; max_downloads: number | null; download_count: number; revoked_at: string | null; created_at: string }[];
}

export async function getDocumentDetail(id: string, ctx: AuthenticatedUserContext): Promise<DocumentDetail | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("documents").select(DOC_SELECT).eq("id", id).maybeSingle();
  if (!data) return null;
  const document = mapDoc(data as unknown as RawDoc);
  const [versions, perms, links] = await Promise.all([
    supabase
      .from("document_versions")
      .select("version, file_name, file_size, note, created_at, uploader:profiles!document_versions_uploaded_by_fkey(full_name)")
      .eq("document_id", id)
      .order("version", { ascending: false }),
    supabase
      .from("document_permissions")
      .select("user_id, permission, person:profiles!document_permissions_user_id_fkey(full_name)")
      .eq("document_id", id),
    supabase
      .from("document_share_links")
      .select("id, token, expires_at, max_downloads, download_count, revoked_at, created_at")
      .eq("document_id", id)
      .order("created_at", { ascending: false }),
  ]);
  type RawV = { version: number; file_name: string; file_size: number; note: string | null; created_at: string; uploader: { full_name: string } | null };
  type RawP = { user_id: string; permission: string; person: { full_name: string } | null };
  const permissions = ((perms.data as unknown as RawP[]) || []).map((p) => ({
    user_id: p.user_id,
    full_name: p.person?.full_name ?? "Membre",
    permission: p.permission as "VIEW" | "EDIT",
  }));
  const canEdit =
    isExecutiveRole(ctx.profile.role) ||
    document.created_by === ctx.profile.id ||
    permissions.some((p) => p.user_id === ctx.profile.id && p.permission === "EDIT") ||
    Boolean(document.department_id && ctx.managedDepartmentIds.includes(document.department_id));
  return {
    document,
    canEdit,
    versions: ((versions.data as unknown as RawV[]) || []).map((v) => ({
      version: v.version,
      file_name: v.file_name,
      file_size: Number(v.file_size),
      note: v.note,
      created_at: v.created_at,
      uploader_name: v.uploader?.full_name ?? null,
    })),
    permissions,
    links: links.data || [],
  };
}
