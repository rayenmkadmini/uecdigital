"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field, PersonPicker, Segmented, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { UploadButton, uploadNewVersion } from "@/components/documents/upload";
import { DocumentPreviewModal, downloadDocument, type PreviewTarget } from "@/components/documents/document-preview";
import {
  createFolderAction,
  createShareLinkAction,
  deleteDocumentAction,
  deleteFolderAction,
  getDocumentDetailAction,
  renameFolderAction,
  revokeDocumentPermissionAction,
  revokeShareLinkAction,
  shareDocumentAction,
  updateDocumentAction,
} from "@/app/actions/documents";
import { exportDocumentToDriveAction, importDriveFileAction, listDriveFilesAction } from "@/app/actions/drive";
import type { DocumentDetail, DocumentItem, FolderItem } from "@/lib/data/documents";
import type { DepartmentLite, PersonLite } from "@/lib/data/people";
import type { DriveFile } from "@/lib/google/drive";
import { fileTypeLabel } from "@/lib/documents-config";
import { formatBytes, formatShortDate, relativeTime } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  ChevronRight,
  Cloud,
  Copy,
  Download,
  Edit3,
  Eye,
  FileStack,
  Folder,
  FolderOpen,
  FolderPlus,
  Link2,
  Loader2,
  Lock,
  Search,
  Share2,
  Trash2,
  Upload,
  Users,
  Globe,
  History,
  X,
} from "lucide-react";

type Scope = "folder" | "mine" | "shared";

const VISIBILITY: Record<string, { label: string; icon: React.ReactNode; variant: "default" | "blue" | "warning" }> = {
  TEAM: { label: "Équipe", icon: <Globe size={10} />, variant: "default" },
  DEPARTMENT: { label: "Département", icon: <Users size={10} />, variant: "blue" },
  RESTRICTED: { label: "Restreint", icon: <Lock size={10} />, variant: "warning" },
};

export function DocumentsWorkspace({
  folders,
  documents,
  currentFolderId,
  scope,
  search,
  departments,
  people,
  driveConnected,
}: {
  folders: FolderItem[];
  documents: DocumentItem[];
  currentFolderId: string | null;
  scope: Scope;
  search: string;
  departments: DepartmentLite[];
  people: PersonLite[];
  driveConnected: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const { showToast } = useToast();
  const [query, setQuery] = useState(search);
  const [folderModal, setFolderModal] = useState<null | { mode: "create" | "rename"; folder?: FolderItem }>(null);
  const [folderDelete, setFolderDelete] = useState<FolderItem | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<string | null>(params.get("doc"));
  const [driveOpen, setDriveOpen] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  useEffect(() => {
    setSelectedDoc(params.get("doc"));
  }, [params]);

  const current = folders.find((f) => f.id === currentFolderId) ?? null;
  const breadcrumb = useMemo(() => {
    const chain: FolderItem[] = [];
    let f = current;
    while (f) {
      chain.unshift(f);
      f = folders.find((x) => x.id === f?.parent_id) ?? null;
    }
    return chain;
  }, [current, folders]);
  const children = folders.filter((f) => f.parent_id === currentFolderId);

  const nav = (patch: Record<string, string | null>) => {
    const url = new URL(window.location.href);
    for (const [k, v] of Object.entries(patch)) {
      if (v) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    router.push(url.pathname + url.search);
  };

  const uploadContext = {
    folder_id: currentFolderId,
    department_id: current?.department_id ?? null,
    visibility: (current?.department_id ? "DEPARTMENT" : "TEAM") as "TEAM" | "DEPARTMENT",
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <FileStack className="text-uec-red" size={24} /> Documents
          </h1>
          <p className="text-sm text-slate-400 mt-1">Stockage centralisé, versions, permissions et liens de partage sécurisés.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => setFolderModal({ mode: "create" })}>
            <FolderPlus size={14} /> Dossier
          </Button>
          <Button variant="outline" size="sm" onClick={() => (driveConnected ? setDriveOpen(true) : router.push("/dashboard/settings"))}>
            <Cloud size={14} /> {driveConnected ? "Importer depuis Drive" : "Connecter Google Drive"}
          </Button>
          <UploadButton context={uploadContext} variant="primary" onUploaded={() => router.refresh()} />
        </div>
      </div>

      <div className="grid lg:grid-cols-[260px_1fr] gap-5">
        <aside className="bg-uec-surface border border-uec-border rounded-xl p-3 h-fit space-y-1">
          {[
            { key: "folder", label: "Tous les dossiers", icon: <FolderOpen size={15} /> },
            { key: "mine", label: "Mes documents", icon: <Upload size={15} /> },
            { key: "shared", label: "Partagés avec moi", icon: <Share2 size={15} /> },
          ].map((s) => (
            <button
              key={s.key}
              onClick={() => nav({ scope: s.key === "folder" ? null : s.key, folder: null, q: null })}
              className={cn(
                "w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm",
                scope === s.key && !search ? "bg-uec-red/10 text-white font-semibold" : "text-slate-400 hover:text-white hover:bg-white/5"
              )}
            >
              {s.icon} {s.label}
            </button>
          ))}
          <div className="border-t border-uec-border my-2" />
          <FolderTree folders={folders} parentId={null} currentId={currentFolderId} onOpen={(id) => nav({ folder: id, scope: null, q: null })} depth={0} />
        </aside>

        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <nav className="flex items-center gap-1 text-sm text-slate-400 flex-wrap" aria-label="Chemin du dossier">
              <button onClick={() => nav({ folder: null, scope: null, q: null })} className="hover:text-white">
                Documents
              </button>
              {breadcrumb.map((f) => (
                <React.Fragment key={f.id}>
                  <ChevronRight size={14} />
                  <button onClick={() => nav({ folder: f.id })} className={cn(f.id === currentFolderId ? "text-white font-semibold" : "hover:text-white")}>
                    {f.name}
                  </button>
                </React.Fragment>
              ))}
              {current && (
                <span className="flex items-center gap-1 ml-2">
                  <button onClick={() => setFolderModal({ mode: "rename", folder: current })} className="p-1 hover:text-white" aria-label="Renommer le dossier">
                    <Edit3 size={13} />
                  </button>
                  <button onClick={() => setFolderDelete(current)} className="p-1 hover:text-rose-400" aria-label="Supprimer le dossier">
                    <Trash2 size={13} />
                  </button>
                </span>
              )}
            </nav>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                nav({ q: query.trim() || null });
              }}
              className="relative w-full sm:w-72"
            >
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input className={cn(inputClass, "pl-9")} placeholder="Rechercher un document…" value={query} onChange={(e) => setQuery(e.target.value)} />
            </form>
          </div>

          {scope === "folder" && !search && children.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {children.map((f) => (
                <button
                  key={f.id}
                  onClick={() => nav({ folder: f.id })}
                  className="flex items-center gap-3 bg-uec-surface border border-uec-border rounded-xl p-3 hover:border-uec-borderLight text-left rtl:text-right"
                >
                  <Folder size={22} className="text-amber-400 shrink-0" />
                  <span className="min-w-0">
                    <span className="block text-sm text-white truncate">{f.name}</span>
                    <span className="block text-[11px] text-slate-500">
                      {f.documents_count} doc · {folders.filter((x) => x.parent_id === f.id).length} sous-dossier(s)
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="bg-uec-surface border border-uec-border rounded-xl overflow-hidden">
            {documents.length === 0 ? (
              <div className="py-14 text-center space-y-2">
                <FileStack className="mx-auto text-slate-600" size={34} />
                <p className="text-sm text-slate-300">{search ? "Aucun résultat." : "Aucun document ici."}</p>
                <p className="text-xs text-slate-500">PDF, DOCX, XLSX, PPTX, ZIP, images, vidéos — 50 Mo max par fichier.</p>
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left rtl:text-right text-[11px] uppercase tracking-wider text-slate-500 border-b border-uec-border">
                    <th className="px-4 py-3">Nom</th>
                    <th className="px-3 py-3 hidden md:table-cell">Accès</th>
                    <th className="px-3 py-3 hidden lg:table-cell">Propriétaire</th>
                    <th className="px-3 py-3 hidden sm:table-cell">Modifié</th>
                    <th className="px-3 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-uec-border">
                  {documents.map((d) => (
                    <tr key={d.id} className={cn("hover:bg-white/[0.02] cursor-pointer", selectedDoc === d.id && "bg-uec-red/5")} onClick={() => nav({ doc: d.id })}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="h-9 w-9 rounded-lg bg-uec-elevated border border-uec-border flex items-center justify-center text-[10px] font-bold text-slate-300 shrink-0">
                            {fileTypeLabel(d.mime_type, d.file_name)}
                          </span>
                          <span className="min-w-0">
                            <span className="block text-white truncate">{d.title}</span>
                            <span className="block text-[11px] text-slate-500 truncate">
                              {formatBytes(d.file_size)} · v{d.current_version}
                              {d.source === "GOOGLE_DRIVE" && " · Google Drive"}
                              {d.department_name && ` · ${d.department_name}`}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 hidden md:table-cell">
                        <Badge variant={VISIBILITY[d.visibility].variant}>
                          {VISIBILITY[d.visibility].icon} {VISIBILITY[d.visibility].label}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-slate-400 hidden lg:table-cell">{d.owner_name ?? "—"}</td>
                      <td className="px-3 py-2.5 text-xs text-slate-400 hidden sm:table-cell">{relativeTime(d.updated_at)}</td>
                      <td className="px-3 py-2.5 text-right rtl:text-left whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" onClick={() => setPreview({ id: d.id, title: d.title, mime_type: d.mime_type })} aria-label="Aperçu">
                          <Eye size={15} />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={() => downloadDocument(d.id)} aria-label="Télécharger">
                          <Download size={15} />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      {selectedDoc && (
        <DocumentPanel
          id={selectedDoc}
          folders={folders}
          departments={departments}
          people={people}
          driveConnected={driveConnected}
          onClose={() => nav({ doc: null })}
          onPreview={setPreview}
        />
      )}

      <FolderModal state={folderModal} parentId={currentFolderId} parentDepartment={current?.department_id ?? null} departments={departments} onClose={() => setFolderModal(null)} />
      <ConfirmDialog
        isOpen={Boolean(folderDelete)}
        onClose={() => setFolderDelete(null)}
        title="Supprimer le dossier ?"
        description="Le dossier doit être vide. Ses sous-dossiers seront aussi supprimés."
        confirmLabel="Supprimer"
        onConfirm={async () => {
          if (!folderDelete) return;
          const res = await deleteFolderAction(folderDelete.id);
          showToast(res.message, res.success ? "success" : "error");
          setFolderDelete(null);
          if (res.success) nav({ folder: folderDelete.parent_id });
        }}
      />
      <DriveImportModal open={driveOpen} onClose={() => setDriveOpen(false)} target={uploadContext} />
      <DocumentPreviewModal target={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

function FolderTree({
  folders,
  parentId,
  currentId,
  onOpen,
  depth,
}: {
  folders: FolderItem[];
  parentId: string | null;
  currentId: string | null;
  onOpen: (id: string) => void;
  depth: number;
}) {
  const items = folders.filter((f) => f.parent_id === parentId);
  if (!items.length || depth > 6) return null;
  return (
    <ul className="space-y-0.5">
      {items.map((f) => (
        <li key={f.id}>
          <button
            onClick={() => onOpen(f.id)}
            className={cn(
              "w-full flex items-center gap-2 py-1.5 pr-2 rounded-md text-sm",
              currentId === f.id ? "bg-white/5 text-white font-semibold" : "text-slate-400 hover:text-white hover:bg-white/5"
            )}
            style={{ paddingLeft: 8 + depth * 14 }}
          >
            {currentId === f.id ? <FolderOpen size={14} className="text-amber-400" /> : <Folder size={14} className="text-amber-400/80" />}
            <span className="truncate flex-1 text-left rtl:text-right">{f.name}</span>
            {f.documents_count > 0 && <span className="text-[10px] text-slate-500">{f.documents_count}</span>}
          </button>
          <FolderTree folders={folders} parentId={f.id} currentId={currentId} onOpen={onOpen} depth={depth + 1} />
        </li>
      ))}
    </ul>
  );
}

function FolderModal({
  state,
  parentId,
  parentDepartment,
  departments,
  onClose,
}: {
  state: null | { mode: "create" | "rename"; folder?: FolderItem };
  parentId: string | null;
  parentDepartment: string | null;
  departments: DepartmentLite[];
  onClose: () => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [name, setName] = useState("");
  const [dept, setDept] = useState<string>("");
  const [isPending, startTransition] = useTransition();
  useEffect(() => {
    setName(state?.folder?.name ?? "");
    setDept(parentDepartment ?? "");
  }, [state, parentDepartment]);
  return (
    <Modal isOpen={Boolean(state)} onClose={onClose} title={state?.mode === "rename" ? "Renommer le dossier" : "Nouveau dossier"} maxWidth="md">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res =
              state?.mode === "rename" && state.folder
                ? await renameFolderAction(state.folder.id, name)
                : await createFolderAction({ name, parent_id: parentId, department_id: dept || null });
            showToast(res.message, res.success ? "success" : "error");
            if (res.success) {
              onClose();
              router.refresh();
            }
          });
        }}
      >
        <Field label="Nom" required>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={120} />
        </Field>
        {state?.mode === "create" && (
          <Field label="Département (classement)">
            <select className={inputClass} value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">Aucun (équipe entière)</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" isLoading={isPending} disabled={!name.trim()}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function DocumentPanel({
  id,
  folders,
  departments,
  people,
  driveConnected,
  onClose,
  onPreview,
}: {
  id: string;
  folders: FolderItem[];
  departments: DepartmentLite[];
  people: PersonLite[];
  driveConnected: boolean;
  onClose: () => void;
  onPreview: (p: PreviewTarget) => void;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [shareIds, setShareIds] = useState<string[]>([]);
  const [sharePerm, setSharePerm] = useState<"VIEW" | "EDIT">("VIEW");
  const [linkOpts, setLinkOpts] = useState({ expiresInDays: "7", maxDownloads: "" });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const versionInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await getDocumentDetailAction(id);
    if (res.success && res.data) setDetail(res.data);
    else {
      showToast(res.message, "error");
      onClose();
    }
    setLoading(false);
  }, [id, onClose, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const run = (fn: () => Promise<{ success: boolean; message: string }>) =>
    startTransition(async () => {
      const res = await fn();
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) {
        await load();
        router.refresh();
      }
    });

  const doc = detail?.document;
  const site = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label="Détails du document">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative w-full max-w-lg h-full bg-uec-surface border-l border-uec-border overflow-y-auto">
        <div className="sticky top-0 bg-uec-surface/95 backdrop-blur border-b border-uec-border px-5 py-4 flex items-start justify-between gap-3 z-10">
          <div className="min-w-0">
            <p className="text-[11px] uppercase tracking-wider text-slate-500">Document</p>
            <h2 className="text-base font-bold text-white truncate">{doc?.title ?? "Chargement…"}</h2>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white" aria-label="Fermer">
            <X size={18} />
          </button>
        </div>

        {loading || !doc || !detail ? (
          <div className="p-10 flex justify-center">
            <Loader2 className="animate-spin text-slate-400" />
          </div>
        ) : (
          <div className="p-5 space-y-6">
            <div className="flex gap-2">
              <Button size="sm" onClick={() => onPreview({ id: doc.id, title: doc.title, mime_type: doc.mime_type })}>
                <Eye size={14} /> Aperçu
              </Button>
              <Button size="sm" variant="outline" onClick={() => downloadDocument(doc.id)}>
                <Download size={14} /> Télécharger
              </Button>
              {doc.external_url && (
                <a href={doc.external_url} target="_blank" rel="noopener noreferrer">
                  <Button size="sm" variant="ghost">
                    <Cloud size={14} /> Drive
                  </Button>
                </a>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-slate-500">Fichier</dt>
                <dd className="text-slate-200 truncate">{doc.file_name}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Taille</dt>
                <dd className="text-slate-200">{formatBytes(doc.file_size)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Propriétaire</dt>
                <dd className="text-slate-200">{doc.owner_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Ajouté</dt>
                <dd className="text-slate-200">{formatShortDate(doc.created_at, true)}</dd>
              </div>
            </dl>

            {detail.canEdit && (
              <section className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Classement & accès</h3>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Dossier">
                    <select className={inputClass} value={doc.folder_id ?? ""} onChange={(e) => run(() => updateDocumentAction(doc.id, { folder_id: e.target.value || null }))}>
                      <option value="">Racine</option>
                      {folders.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Département">
                    <select className={inputClass} value={doc.department_id ?? ""} onChange={(e) => run(() => updateDocumentAction(doc.id, { department_id: e.target.value || null }))}>
                      <option value="">Aucun</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Segmented
                  value={doc.visibility}
                  onChange={(v) => run(() => updateDocumentAction(doc.id, { visibility: v }))}
                  options={[
                    { value: "TEAM", label: <><Globe size={12} /> Équipe</> },
                    { value: "DEPARTMENT", label: <><Users size={12} /> Département</> },
                    { value: "RESTRICTED", label: <><Lock size={12} /> Restreint</> },
                  ]}
                />
              </section>
            )}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <History size={13} /> Versions ({detail.versions.length})
                </h3>
                {detail.canEdit && (
                  <>
                    <input
                      ref={versionInput}
                      type="file"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const res = await uploadNewVersion(doc.id, file);
                        showToast(res.message, res.ok ? "success" : "error");
                        if (res.ok) {
                          await load();
                          router.refresh();
                        }
                        e.target.value = "";
                      }}
                    />
                    <Button size="sm" variant="ghost" onClick={() => versionInput.current?.click()}>
                      <Upload size={13} /> Nouvelle version
                    </Button>
                  </>
                )}
              </div>
              <ul className="space-y-1.5">
                {detail.versions.map((v) => (
                  <li key={v.version} className="flex items-center gap-2 text-xs rounded-lg border border-uec-border px-3 py-2">
                    <Badge variant={v.version === doc.current_version ? "success" : "default"}>v{v.version}</Badge>
                    <span className="flex-1 min-w-0">
                      <span className="block text-slate-200 truncate">{v.file_name}</span>
                      <span className="block text-[10px] text-slate-500">
                        {v.uploader_name ?? "—"} · {formatShortDate(v.created_at, true)} · {formatBytes(v.file_size)}
                      </span>
                    </span>
                    <button onClick={() => downloadDocument(doc.id, v.version)} className="text-slate-400 hover:text-white" aria-label={`Télécharger la version ${v.version}`}>
                      <Download size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            {detail.canEdit && (
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Share2 size={13} /> Partage avec des membres
                </h3>
                {detail.permissions.map((p) => (
                  <div key={p.user_id} className="flex items-center justify-between text-sm">
                    <span className="text-slate-200">{p.full_name}</span>
                    <span className="flex items-center gap-2">
                      <Badge variant={p.permission === "EDIT" ? "warning" : "default"}>{p.permission === "EDIT" ? "Modification" : "Lecture"}</Badge>
                      <button onClick={() => run(() => revokeDocumentPermissionAction(doc.id, p.user_id))} className="text-slate-500 hover:text-rose-400" aria-label="Retirer l'accès">
                        <X size={13} />
                      </button>
                    </span>
                  </div>
                ))}
                <PersonPicker people={people.filter((p) => !detail.permissions.some((x) => x.user_id === p.id))} value={shareIds} onChange={setShareIds} max={30} />
                <div className="flex items-center gap-2">
                  <Segmented
                    size="xs"
                    value={sharePerm}
                    onChange={setSharePerm}
                    options={[
                      { value: "VIEW", label: "Lecture" },
                      { value: "EDIT", label: "Modification" },
                    ]}
                  />
                  <Button
                    size="sm"
                    disabled={!shareIds.length}
                    isLoading={isPending}
                    onClick={() =>
                      run(async () => {
                        const r = await shareDocumentAction(doc.id, shareIds, sharePerm);
                        if (r.success) setShareIds([]);
                        return r;
                      })
                    }
                  >
                    Partager
                  </Button>
                </div>
              </section>
            )}

            {detail.canEdit && (
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Link2 size={13} /> Liens de partage sécurisés
                </h3>
                {detail.links.map((l) => {
                  const active = !l.revoked_at && (!l.expires_at || new Date(l.expires_at) > new Date()) && (!l.max_downloads || l.download_count < l.max_downloads);
                  const url = `${site}/s/${l.token}`;
                  return (
                    <div key={l.id} className="rounded-lg border border-uec-border p-2.5 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={active ? "success" : "default"}>{active ? "Actif" : l.revoked_at ? "Révoqué" : "Expiré"}</Badge>
                        <span className="text-slate-500">
                          {l.download_count}
                          {l.max_downloads ? `/${l.max_downloads}` : ""} téléchargement(s)
                          {l.expires_at && ` · expire ${formatShortDate(l.expires_at, true)}`}
                        </span>
                      </div>
                      {active && (
                        <div className="flex items-center gap-2">
                          <code className="flex-1 truncate text-[11px] text-uec-cyan">{url}</code>
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(url);
                              showToast("Lien copié.", "success");
                            }}
                            className="text-slate-400 hover:text-white"
                            aria-label="Copier le lien"
                          >
                            <Copy size={13} />
                          </button>
                          <button onClick={() => run(() => revokeShareLinkAction(l.id))} className="text-slate-400 hover:text-rose-400" aria-label="Révoquer">
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="flex items-end gap-2">
                  <Field label="Expire dans (jours)" className="flex-1">
                    <input type="number" min={1} max={90} className={inputClass} value={linkOpts.expiresInDays} onChange={(e) => setLinkOpts({ ...linkOpts, expiresInDays: e.target.value })} />
                  </Field>
                  <Field label="Téléchargements max" className="flex-1">
                    <input type="number" min={1} max={1000} placeholder="Illimité" className={inputClass} value={linkOpts.maxDownloads} onChange={(e) => setLinkOpts({ ...linkOpts, maxDownloads: e.target.value })} />
                  </Field>
                  <Button
                    size="sm"
                    isLoading={isPending}
                    onClick={() =>
                      run(async () => {
                        const r = await createShareLinkAction(doc.id, {
                          expiresInDays: linkOpts.expiresInDays ? Number(linkOpts.expiresInDays) : null,
                          maxDownloads: linkOpts.maxDownloads ? Number(linkOpts.maxDownloads) : null,
                        });
                        if (r.success && r.data) {
                          const full = r.data.url.startsWith("http") ? r.data.url : `${site}/s/${r.data.token}`;
                          navigator.clipboard?.writeText(full).catch(() => undefined);
                          return { success: true, message: "Lien créé et copié dans le presse-papiers." };
                        }
                        return r;
                      })
                    }
                  >
                    Créer
                  </Button>
                </div>
              </section>
            )}

            {driveConnected && (
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Cloud size={13} /> Google Drive
                </h3>
                <Button
                  size="sm"
                  variant="outline"
                  isLoading={isPending}
                  onClick={() =>
                    run(async () => {
                      const r = await exportDocumentToDriveAction(doc.id, { user_ids: shareIds });
                      if (r.success && r.data?.url) window.open(r.data.url, "_blank", "noopener");
                      return r;
                    })
                  }
                >
                  Envoyer vers mon Drive{shareIds.length ? ` et partager (${shareIds.length})` : ""}
                </Button>
              </section>
            )}

            {detail.canEdit && (
              <div className="pt-4 border-t border-uec-border">
                <Button variant="ghost" size="sm" className="text-rose-400" onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} /> Supprimer le document
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      <ConfirmDialog
        isOpen={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Supprimer le document ?"
        description="Toutes les versions et les liens de partage seront supprimés."
        confirmLabel="Supprimer"
        onConfirm={async () => {
          const res = await deleteDocumentAction(id);
          showToast(res.message, res.success ? "success" : "error");
          setConfirmDelete(false);
          if (res.success) {
            onClose();
            router.refresh();
          }
        }}
      />
    </div>
  );
}

function DriveImportModal({
  open,
  onClose,
  target,
}: {
  open: boolean;
  onClose: () => void;
  target: { folder_id: string | null; department_id: string | null; visibility: "TEAM" | "DEPARTMENT" };
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [q, setQ] = useState("");
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState<string | null>(null);

  const search = useCallback(async (query: string) => {
    setLoading(true);
    const res = await listDriveFilesAction(query || undefined);
    setLoading(false);
    if (!res.success || !res.data) {
      showToast(res.message, "error");
      return;
    }
    setFiles(res.data.files);
  }, [showToast]);

  useEffect(() => {
    if (open) search("");
  }, [open, search]);

  return (
    <Modal isOpen={open} onClose={onClose} title="Importer depuis Google Drive" description="Le fichier est copié dans le stockage sécurisé de la plateforme." maxWidth="2xl">
      <form
        className="relative mb-3"
        onSubmit={(e) => {
          e.preventDefault();
          search(q);
        }}
      >
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
        <input className={cn(inputClass, "pl-9")} placeholder="Rechercher dans mon Drive…" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      <div className="max-h-[55vh] overflow-y-auto divide-y divide-uec-border border border-uec-border rounded-lg">
        {loading ? (
          <div className="p-8 flex justify-center">
            <Loader2 className="animate-spin text-slate-400" />
          </div>
        ) : files.length === 0 ? (
          <p className="p-6 text-sm text-slate-500 text-center">Aucun fichier.</p>
        ) : (
          files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 px-3 py-2.5">
              {f.iconLink ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.iconLink} alt="" className="h-4 w-4" />
              ) : (
                <FileStack size={16} className="text-slate-400" />
              )}
              <span className="flex-1 min-w-0">
                <span className="block text-sm text-white truncate">{f.name}</span>
                <span className="block text-[11px] text-slate-500">
                  {f.size ? formatBytes(Number(f.size)) : "Document Google"} · {f.modifiedTime ? relativeTime(f.modifiedTime) : ""}
                </span>
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={Boolean(importing)}
                onClick={async () => {
                  setImporting(f.id);
                  const res = await importDriveFileAction(f.id, target);
                  setImporting(null);
                  showToast(res.message, res.success ? "success" : "error");
                  if (res.success) router.refresh();
                }}
              >
                {importing === f.id ? <Loader2 size={13} className="animate-spin" /> : "Importer"}
              </Button>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
