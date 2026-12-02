"use client";

import React, { useEffect, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { getDocumentUrlAction } from "@/app/actions/documents";
import { previewKind } from "@/lib/documents-config";
import { Download, ExternalLink, FileQuestion, Loader2 } from "lucide-react";

export interface PreviewTarget {
  id: string;
  title: string;
  mime_type: string | null;
  version?: number;
}

export async function downloadDocument(id: string, version?: number): Promise<string | null> {
  const res = await getDocumentUrlAction(id, { download: true, version });
  if (!res.success || !res.data) return res.message;
  const a = document.createElement("a");
  a.href = res.data.url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  return null;
}

export function DocumentPreviewModal({ target, onClose }: { target: PreviewTarget | null; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const kind = previewKind(target?.mime_type);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    setText(null);
    setError(null);
    if (!target) return;
    setLoading(true);
    (async () => {
      const res = await getDocumentUrlAction(target.id, { version: target.version });
      if (cancelled) return;
      if (!res.success || !res.data) {
        setError(res.message);
        setLoading(false);
        return;
      }
      setUrl(res.data.url);
      if (kind === "text") {
        try {
          const body = await fetch(res.data.url).then((r) => r.text());
          if (!cancelled) setText(body.slice(0, 200_000));
        } catch {
          if (!cancelled) setError("Prévisualisation indisponible.");
        }
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [target, kind]);

  return (
    <Modal isOpen={Boolean(target)} onClose={onClose} title={target?.title} maxWidth="4xl">
      <div className="space-y-4">
        <div className="rounded-xl border border-uec-border bg-uec-bg min-h-[320px] flex items-center justify-center overflow-hidden">
          {loading ? (
            <Loader2 className="animate-spin text-slate-400" />
          ) : error ? (
            <p className="text-sm text-rose-400 p-6">{error}</p>
          ) : url && kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={target?.title} className="max-h-[70vh] max-w-full object-contain" />
          ) : url && kind === "pdf" ? (
            <iframe src={url} title={target?.title} className="w-full h-[70vh] bg-white" />
          ) : url && kind === "video" ? (
            <video src={url} controls className="max-h-[70vh] w-full" />
          ) : url && kind === "audio" ? (
            <audio src={url} controls className="w-full m-6" />
          ) : kind === "text" && text !== null ? (
            <pre className="w-full max-h-[70vh] overflow-auto p-4 text-xs text-slate-200 whitespace-pre-wrap">{text}</pre>
          ) : (
            <div className="text-center p-8 space-y-2">
              <FileQuestion className="mx-auto text-slate-500" size={36} />
              <p className="text-sm text-slate-300">Aperçu non disponible pour ce format.</p>
              <p className="text-xs text-slate-500">Téléchargez le fichier pour l&apos;ouvrir.</p>
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2">
          {url && (
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Button variant="ghost" size="sm">
                <ExternalLink size={14} /> Ouvrir
              </Button>
            </a>
          )}
          <Button size="sm" onClick={() => target && downloadDocument(target.id, target.version)}>
            <Download size={14} /> Télécharger
          </Button>
        </div>
      </div>
    </Modal>
  );
}
