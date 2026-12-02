import type { Metadata } from "next";
import { createAnonClient } from "@/lib/supabase/anon";
import { formatBytes, formatShortDate } from "@/lib/labels";
import { fileTypeLabel } from "@/lib/documents-config";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Document partagé — UEC Digital Manager", robots: { index: false, follow: false } };

export default async function SharedDocumentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = /^[a-f0-9]{32,128}$/i.test(token);
  const supabase = createAnonClient();
  const { data } = valid ? await supabase.rpc("open_share_link", { p_token: token, p_consume: false }) : { data: null };
  const doc = data?.[0];

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-uec-bg">
      <div className="w-full max-w-md bg-uec-surface border border-uec-border rounded-2xl p-8 text-center space-y-5 shadow-xl">
        <p className="text-xs uppercase tracking-[0.2em] text-uec-red font-bold">UEC · Digital Manager</p>
        {doc ? (
          <>
            <div className="mx-auto h-16 w-16 rounded-2xl bg-uec-elevated border border-uec-border flex items-center justify-center text-sm font-bold text-slate-200">
              {fileTypeLabel(doc.mime_type, doc.file_name ?? undefined)}
            </div>
            <div>
              <h1 className="text-lg font-bold text-white break-words">{doc.title}</h1>
              <p className="text-sm text-slate-400 mt-1">
                {doc.file_name} · {formatBytes(doc.file_size)}
              </p>
            </div>
            <div className="text-xs text-slate-500 space-y-1">
              {doc.expires_at && <p>Lien valable jusqu&apos;au {formatShortDate(doc.expires_at, true)}</p>}
              {doc.remaining_downloads !== null && <p>{doc.remaining_downloads} téléchargement(s) restant(s)</p>}
            </div>
            <a
              href={`/s/${token}/download`}
              className="inline-flex items-center justify-center w-full rounded-lg bg-uec-red text-on-accent font-semibold py-2.5 hover:bg-uec-redHover"
              rel="nofollow"
            >
              Télécharger
            </a>
          </>
        ) : (
          <>
            <h1 className="text-lg font-bold text-white">Lien invalide ou expiré</h1>
            <p className="text-sm text-slate-400">Ce lien de partage a été révoqué, a expiré ou a atteint son nombre maximal de téléchargements.</p>
          </>
        )}
      </div>
    </main>
  );
}
