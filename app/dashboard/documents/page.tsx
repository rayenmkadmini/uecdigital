import { Suspense } from "react";
import { requireProfile } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { getDocuments, getFolders } from "@/lib/data/documents";
import { getActiveDepartments, getPeople } from "@/lib/data/people";
import { DocumentsWorkspace } from "@/components/documents/documents-workspace";

export const dynamic = "force-dynamic";

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ folder?: string; q?: string; scope?: string }>;
}) {
  const ctx = await requireProfile();
  const sp = await searchParams;
  const folderId = sp.folder && /^[0-9a-f-]{36}$/i.test(sp.folder) ? sp.folder : null;
  const scope = sp.scope === "mine" || sp.scope === "shared" ? sp.scope : "folder";
  const search = (sp.q || "").slice(0, 80);
  const supabase = await createClient();

  const [folders, documents, departments, people, drive] = await Promise.all([
    getFolders(),
    getDocuments({ folderId, search, scope, userId: ctx.profile.id }),
    getActiveDepartments(),
    getPeople(),
    supabase.from("google_drive_connections").select("user_id").eq("user_id", ctx.user.id).maybeSingle(),
  ]);

  return (
    <Suspense>
      <DocumentsWorkspace
        folders={folders}
        documents={documents}
        currentFolderId={folderId}
        scope={scope}
        search={search}
        departments={departments}
        people={people.filter((p) => p.id !== ctx.profile.id)}
        driveConnected={Boolean(drive.data)}
      />
    </Suspense>
  );
}
