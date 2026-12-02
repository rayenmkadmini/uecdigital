import Link from "next/link";
import { requireRole, isExecutiveRole } from "@/lib/auth/rbac";
import { getActivity, getActiveDepartments, getPeople } from "@/lib/data/people";
import { ACTION_LABELS, ENTITY_LABELS, activityLink, activityText } from "@/lib/activity-labels";
import { formatShortDate } from "@/lib/labels";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { History } from "lucide-react";

export const dynamic = "force-dynamic";

const PAGE = 50;

export default async function ActivityPage({
  searchParams,
}: {
  searchParams: Promise<{ actor?: string; dept?: string; entity?: string; action?: string; from?: string; to?: string; page?: string }>;
}) {
  const ctx = await requireRole(["SUPER_ADMIN", "MANAGER", "COORDINATOR"]);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const uuid = /^[0-9a-f-]{36}$/i;
  const date = /^\d{4}-\d{2}-\d{2}$/;

  const [{ rows, total }, people, departments] = await Promise.all([
    getActivity({
      actorId: sp.actor && uuid.test(sp.actor) ? sp.actor : undefined,
      departmentId: sp.dept && uuid.test(sp.dept) ? sp.dept : undefined,
      entityType: sp.entity && ENTITY_LABELS[sp.entity] ? sp.entity : undefined,
      action: sp.action && ACTION_LABELS[sp.action] ? sp.action : undefined,
      from: sp.from && date.test(sp.from) ? sp.from : undefined,
      to: sp.to && date.test(sp.to) ? new Date(new Date(sp.to).getTime() + 86_400_000).toISOString().slice(0, 10) : undefined,
      limit: PAGE,
      offset: (page - 1) * PAGE,
    }),
    getPeople(),
    getActiveDepartments(),
  ]);
  const peopleById = new Map(people.map((p) => [p.id, p]));
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const qs = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/dashboard/activity?${next.toString()}`;
  };
  const select = "bg-uec-bg border border-uec-border rounded-lg px-3 py-2 text-sm text-white";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <History className="text-uec-red" size={24} /> Journal d&apos;activité
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Historique inaltérable : qui a créé, modifié, validé ou supprimé quoi, et quand.
          {!isExecutiveRole(ctx.profile.role) && " (périmètre : votre département)"}
        </p>
      </div>

      <form className="bg-uec-surface border border-uec-border rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end" method="get">
        <label className="space-y-1 text-xs text-slate-400">
          Auteur
          <select name="actor" defaultValue={sp.actor ?? ""} className={select + " w-full"}>
            <option value="">Tous</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
              </option>
            ))}
          </select>
        </label>
        {isExecutiveRole(ctx.profile.role) && (
          <label className="space-y-1 text-xs text-slate-400">
            Département
            <select name="dept" defaultValue={sp.dept ?? ""} className={select + " w-full"}>
              <option value="">Tous</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="space-y-1 text-xs text-slate-400">
          Élément
          <select name="entity" defaultValue={sp.entity ?? ""} className={select + " w-full"}>
            <option value="">Tous</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Opération
          <select name="action" defaultValue={sp.action ?? ""} className={select + " w-full"}>
            <option value="">Toutes</option>
            {Object.entries(ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Du
          <input type="date" name="from" defaultValue={sp.from ?? ""} className={select + " w-full"} />
        </label>
        <label className="space-y-1 text-xs text-slate-400">
          Au
          <input type="date" name="to" defaultValue={sp.to ?? ""} className={select + " w-full"} />
        </label>
        <div className="flex gap-2 lg:col-span-6 justify-end">
          <Link href="/dashboard/activity" className="text-sm text-slate-400 hover:text-white px-3 py-2">
            Réinitialiser
          </Link>
          <button type="submit" className="bg-uec-red text-on-accent text-sm font-semibold rounded-lg px-4 py-2">
            Filtrer
          </button>
        </div>
      </form>

      <div className="bg-uec-surface border border-uec-border rounded-xl overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left rtl:text-right text-[11px] uppercase tracking-wider text-slate-500 border-b border-uec-border">
              <th className="px-4 py-3">Date & heure</th>
              <th className="px-4 py-3">Auteur</th>
              <th className="px-4 py-3">Opération</th>
              <th className="px-4 py-3">Élément</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-uec-border">
            {rows.map((r) => {
              const txt = activityText(r.action, r.details);
              const href = activityLink(r.entity_type, r.entity_id);
              const actor = r.actor_id ? peopleById.get(r.actor_id) : null;
              return (
                <tr key={r.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-2.5 text-xs text-slate-400 whitespace-nowrap">{formatShortDate(r.created_at, true)}</td>
                  <td className="px-4 py-2.5">
                    <span className="flex items-center gap-2">
                      <Avatar name={r.actor_name ?? "Système"} src={actor?.avatar_url} size="xs" />
                      <span className="text-slate-200">{r.actor_name ?? "Système"}</span>
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-slate-300">
                    {txt.verb}
                    {txt.extra && <span className="block text-[11px] text-slate-500">{txt.extra}</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge variant="default">{ENTITY_LABELS[r.entity_type] ?? r.entity_type}</Badge>{" "}
                    {txt.target &&
                      (href ? (
                        <Link href={href} className="text-white hover:text-uec-red">
                          {txt.target}
                        </Link>
                      ) : (
                        <span className="text-white">{txt.target}</span>
                      ))}
                  </td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  Aucune opération pour ces filtres.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>
          {total} opération(s) · page {page}/{pages}
        </span>
        <div className="flex gap-2">
          {page > 1 && (
            <Link href={qs({ page: String(page - 1) })} className="px-3 py-1.5 rounded-lg border border-uec-border hover:text-white">
              ← Précédent
            </Link>
          )}
          {page < pages && (
            <Link href={qs({ page: String(page + 1) })} className="px-3 py-1.5 rounded-lg border border-uec-border hover:text-white">
              Suivant →
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
