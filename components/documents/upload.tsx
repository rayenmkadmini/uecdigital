"use client";

import React, { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  cancelPendingUploadAction,
  finalizeDocumentUploadAction,
  finalizeNewVersionAction,
  prepareDocumentUploadAction,
  prepareNewVersionAction,
} from "@/app/actions/documents";
import { DOCUMENTS_BUCKET, MAX_DOCUMENT_BYTES, resolveMimeType } from "@/lib/documents-config";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Loader2, Upload } from "lucide-react";

export interface UploadContext {
  folder_id?: string | null;
  department_id?: string | null;
  project_id?: string | null;
  task_id?: string | null;
  meeting_id?: string | null;
  visibility?: "TEAM" | "DEPARTMENT" | "RESTRICTED";
  description?: string | null;
}

export async function uploadDocument(file: File, context: UploadContext): Promise<{ ok: boolean; message: string; id?: string }> {
  if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, message: `${file.name} : 50 Mo maximum.` };
  if (!resolveMimeType(file.name, file.type)) return { ok: false, message: `${file.name} : type de fichier non autorisé.` };

  const prep = await prepareDocumentUploadAction({
    ...context,
    file_name: file.name,
    mime_type: file.type,
    file_size: file.size,
  });
  if (!prep.success || !prep.data) return { ok: false, message: prep.message };

  const supabase = createClient();
  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(prep.data.path, file, { contentType: prep.data.mimeType, upsert: false });
  if (error) {
    await cancelPendingUploadAction(prep.data.documentId);
    return { ok: false, message: `${file.name} : ${error.message}` };
  }
  const fin = await finalizeDocumentUploadAction(prep.data.documentId);
  return { ok: fin.success, message: fin.success ? `${file.name} ajouté.` : fin.message, id: prep.data.documentId };
}

export async function uploadNewVersion(documentId: string, file: File, note?: string): Promise<{ ok: boolean; message: string }> {
  if (file.size > MAX_DOCUMENT_BYTES) return { ok: false, message: "50 Mo maximum." };
  const prep = await prepareNewVersionAction(documentId, { file_name: file.name, mime_type: file.type, file_size: file.size });
  if (!prep.success || !prep.data) return { ok: false, message: prep.message };
  const supabase = createClient();
  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(prep.data.path, file, { contentType: prep.data.mimeType, upsert: false });
  if (error) return { ok: false, message: error.message };
  const fin = await finalizeNewVersionAction(documentId, {
    version: prep.data.version,
    path: prep.data.path,
    file_name: file.name,
    mime_type: file.type,
    file_size: file.size,
    note: note || null,
  });
  return { ok: fin.success, message: fin.message };
}

export function UploadButton({
  context,
  label = "Ajouter des fichiers",
  multiple = true,
  onUploaded,
  variant = "outline",
  size = "sm",
}: {
  context: UploadContext;
  label?: string;
  multiple?: boolean;
  onUploaded?: () => void;
  variant?: "outline" | "primary" | "secondary";
  size?: "sm" | "md";
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { showToast } = useToast();

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    let okCount = 0;
    for (const file of Array.from(files)) {
      setBusy(file.name);
      const res = await uploadDocument(file, context);
      if (res.ok) okCount++;
      else showToast(res.message, "error");
    }
    setBusy(null);
    if (inputRef.current) inputRef.current.value = "";
    if (okCount) {
      showToast(`${okCount} fichier(s) téléversé(s).`, "success");
      onUploaded?.();
    }
  };

  return (
    <>
      <input ref={inputRef} type="file" multiple={multiple} className="hidden" onChange={(e) => handleFiles(e.target.files)} />
      <Button type="button" variant={variant} size={size} onClick={() => inputRef.current?.click()} disabled={Boolean(busy)}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
        <span className="truncate max-w-[180px]">{busy ? `Envoi de ${busy}…` : label}</span>
      </Button>
    </>
  );
}
