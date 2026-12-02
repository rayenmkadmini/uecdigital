import Link from "next/link";
import { DatabaseZap, RotateCcw } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mise à jour en cours — UEC Digital Manager" };

type Reason = "config" | "unreachable" | "schema";

const CONTENT: Record<Reason, { title: string; text: string; admin: React.ReactNode }> = {
  config: {
    title: "Configuration en cours",
    text: "La plateforme n'est pas encore reliée à sa base de données.",
    admin: (
      <>
        Dans Vercel → Settings → Environment Variables (Production et Preview), ajoutez{" "}
        <code className="text-slate-200">NEXT_PUBLIC_SUPABASE_URL</code> et{" "}
        <code className="text-slate-200">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> (Supabase → Project Settings → API), puis{" "}
        <strong>redéployez</strong> : ces valeurs sont intégrées au moment du build.
      </>
    ),
  },
  unreachable: {
    title: "Base de données indisponible",
    text: "Le serveur Supabase ne répond pas pour le moment.",
    admin: (
      <>
        Vérifiez dans le dashboard Supabase que le projet n&apos;est pas <strong>en pause</strong> (bouton « Restore project »)
        et que l&apos;URL configurée dans Vercel correspond bien à ce projet.
      </>
    ),
  },
  schema: {
    title: "Mise à jour de la plateforme en cours",
    text: "La nouvelle version est déployée, mais la base de données n'a pas encore été mise à jour.",
    admin: (
      <>
        Appliquez la migration <code className="text-slate-200">supabase/migrations/20261202090000_digital_manager_platform.sql</code>{" "}
        (<code className="text-slate-200">supabase db push</code> ou éditeur SQL du dashboard Supabase), puis rechargez cette page.
      </>
    ),
  },
};

/** Shown when the backend is not configured, unreachable, or older than the application. */
export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ reason?: string }> }) {
  const { reason } = await searchParams;
  const key: Reason = reason === "config" || reason === "unreachable" ? reason : "schema";
  const c = CONTENT[key];
  return (
    <main className="min-h-screen bg-uec-bg flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-uec-border bg-uec-surface p-8 space-y-5 text-center shadow-2xl">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
          <DatabaseZap size={26} />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-100">{c.title}</h1>
          <p className="text-sm text-slate-400">{c.text} Réessayez dans quelques minutes.</p>
        </div>
        <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-left text-xs text-slate-400 space-y-1.5">
          <p className="font-semibold text-slate-300">Pour l&apos;administrateur</p>
          <p>{c.admin}</p>
        </div>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 rounded-lg bg-uec-red px-4 py-2 text-sm font-semibold text-on-accent hover:opacity-90"
        >
          <RotateCcw size={15} /> Réessayer
        </Link>
      </div>
    </main>
  );
}
