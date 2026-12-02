import Link from "next/link";
import { DatabaseZap, RotateCcw } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mise à jour en cours — UEC Digital Manager" };

/** Shown when the database schema is older than the deployed application. */
export default function MaintenancePage() {
  return (
    <main className="min-h-screen bg-uec-bg flex items-center justify-center p-4">
      <div className="w-full max-w-lg rounded-2xl border border-uec-border bg-uec-surface p-8 space-y-5 text-center shadow-2xl">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
          <DatabaseZap size={26} />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-bold text-slate-100">Mise à jour de la plateforme en cours</h1>
          <p className="text-sm text-slate-400">
            La nouvelle version de Digital Manager est déployée, mais la base de données n&apos;a pas encore été mise à jour.
            Réessayez dans quelques minutes.
          </p>
        </div>
        <div className="rounded-xl bg-slate-900/60 border border-slate-800 p-4 text-left text-xs text-slate-400 space-y-1.5">
          <p className="font-semibold text-slate-300">Pour l&apos;administrateur</p>
          <p>
            Appliquez la migration <code className="text-slate-200">supabase/migrations/20261202090000_digital_manager_platform.sql</code>{" "}
            (<code className="text-slate-200">supabase db push</code> ou éditeur SQL du dashboard Supabase), puis rechargez cette page.
          </p>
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
