"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Sparkles, Target, CalendarClock, Hourglass, ShieldCheck, ArrowRight, PartyPopper } from "lucide-react";
import type { DashboardData } from "@/lib/data/dashboard";
import { priorityMeta, relativeTime } from "@/lib/labels";
import { cn } from "@/lib/utils";

interface Tip {
  icon: React.ReactNode;
  text: string;
  href?: string;
}

const DAY = 24 * 60 * 60 * 1000;
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Local (Tunis) calendar day key, identical on server and client. */
function dayKey(d: Date) {
  return new Intl.DateTimeFormat("fr-CA", { timeZone: "Africa/Tunis" }).format(d);
}

/**
 * "Ma journée" — a smart daily brief computed from the dashboard data:
 * the single task to focus on (overdue first, then priority × deadline proximity),
 * the next meeting, what is due today, and contextual recommendations.
 */
export function SmartBrief({ data, isLeader }: { data: DashboardData; isLeader: boolean }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const brief = useMemo(() => {
    if (now === null) return null;
    const today = dayKey(new Date(now));
    const tasks = data.upcomingDeadlines;
    const overdue = tasks.filter((t) => t.deadline && new Date(t.deadline).getTime() < now);
    const dueToday = tasks.filter((t) => t.deadline && dayKey(new Date(t.deadline)) === today && new Date(t.deadline).getTime() >= now);

    // Focus score: overdue dominates, then priority weight and closeness of the deadline
    const scored = tasks
      .map((t) => {
        const ms = t.deadline ? new Date(t.deadline).getTime() - now : 7 * DAY;
        const urgency = ms < 0 ? 10 + Math.min(5, -ms / DAY) : Math.max(0, 7 - ms / DAY);
        return { t, score: urgency * 2 + priorityMeta(t.priority).weight * 3 + (t.complexity ?? 3) * 0.3 };
      })
      .sort((a, b) => b.score - a.score);
    const focus = scored[0]?.t ?? null;

    const nextMeeting = data.upcomingMeetings
      .filter((m) => new Date(m.scheduled_at).getTime() + m.duration_min * 60_000 > now)
      .sort((a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime())[0] ?? null;
    const meetingSoon = nextMeeting ? new Date(nextMeeting.scheduled_at).getTime() - now < 2 * 60 * 60 * 1000 : false;

    const tips: Tip[] = [];
    if (overdue.length) tips.push({ icon: <Hourglass size={14} />, text: `${plural(overdue.length, "tâche en retard", "tâches en retard")} : à traiter avant d'en commencer une nouvelle.`, href: "/dashboard/tasks" });
    if (nextMeeting && meetingSoon) tips.push({ icon: <CalendarClock size={14} />, text: `« ${nextMeeting.title} » commence ${relativeTime(nextMeeting.scheduled_at)} — relisez l'ordre du jour.`, href: `/dashboard/meetings/${nextMeeting.id}` });
    if (isLeader && data.kpis.pendingValidation) tips.push({ icon: <ShieldCheck size={14} />, text: `${plural(data.kpis.pendingValidation, "livrable attend", "livrables attendent")} une validation : un retour rapide débloque l'équipe.`, href: "/dashboard/approvals" });
    if (isLeader && data.overloaded.length) tips.push({ icon: <Target size={14} />, text: `${data.overloaded[0].full_name} est en surcharge : pensez à réassigner une tâche (suggestion intelligente dans le formulaire).`, href: "/dashboard/performance" });
    if (isLeader && data.pendingDecisions.length) tips.push({ icon: <Sparkles size={14} />, text: `${plural(data.pendingDecisions.length, "décision de réunion", "décisions de réunion")} sans suivi : transformez-les en tâches.`, href: "/dashboard/meetings" });
    if (!tips.length) tips.push({ icon: <PartyPopper size={14} />, text: "Aucune urgence : bon moment pour avancer sur une tâche complexe ou préparer la semaine." });

    return { overdue, dueToday, focus, nextMeeting, tips: tips.slice(0, 3) };
  }, [now, data, isLeader]);

  return (
    <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-uec-red via-uec-red to-uec-redHover text-on-accent shadow-brand">
      <span className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[#ffffff]/10" aria-hidden />
      <span className="pointer-events-none absolute right-24 -bottom-24 h-48 w-48 rounded-full bg-[#000000]/10" aria-hidden />
      <div className="relative p-5 sm:p-6 grid lg:grid-cols-[1.1fr_1fr] gap-5">
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.18em] opacity-90">
            <Sparkles size={14} /> Ma journée
          </p>
          {!brief ? (
            <div className="space-y-2">
              <div className="h-5 w-3/4 rounded bg-[#ffffff]/20" />
              <div className="h-4 w-1/2 rounded bg-[#ffffff]/15" />
            </div>
          ) : (
            <>
              <p className="text-lg sm:text-xl font-bold leading-snug">
                {brief.overdue.length
                  ? `${plural(brief.overdue.length, "retard", "retards")} à rattraper`
                  : brief.dueToday.length
                    ? `${plural(brief.dueToday.length, "échéance", "échéances")} aujourd'hui`
                    : "Journée sous contrôle"}
                {brief.nextMeeting ? ` · prochaine réunion ${relativeTime(brief.nextMeeting.scheduled_at)}` : ""}
              </p>
              <ul className="space-y-1.5">
                {brief.tips.map((tip, i) => {
                  const body = (
                    <span className="flex items-start gap-2 text-[13px] leading-snug opacity-95">
                      <span className="mt-0.5 shrink-0">{tip.icon}</span>
                      <span>{tip.text}</span>
                    </span>
                  );
                  return (
                    <li key={i}>
                      {tip.href ? (
                        <Link href={tip.href} className="block rounded-lg -mx-2 px-2 py-1 hover:bg-[#ffffff]/10 transition-colors">
                          {body}
                        </Link>
                      ) : (
                        <div className="px-0 py-1">{body}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 content-start">
          <BriefCard
            className="col-span-2"
            label="Priorité du moment"
            icon={<Target size={14} />}
            href={brief?.focus ? `/dashboard/tasks/${brief.focus.id}` : "/dashboard/tasks"}
            title={brief?.focus?.title ?? (brief ? "Rien d'urgent" : "…")}
            meta={
              brief?.focus
                ? `${priorityMeta(brief.focus.priority).label} · ${brief.focus.deadline ? `échéance ${relativeTime(brief.focus.deadline)}` : "sans échéance"}`
                : "Aucune tâche active avec échéance"
            }
          />
          <BriefCard
            label="Prochaine réunion"
            icon={<CalendarClock size={14} />}
            href={brief?.nextMeeting ? `/dashboard/meetings/${brief.nextMeeting.id}` : "/dashboard/meetings"}
            title={brief?.nextMeeting?.title ?? (brief ? "Aucune cette semaine" : "…")}
            meta={brief?.nextMeeting ? relativeTime(brief.nextMeeting.scheduled_at) : "Calendrier libre"}
          />
          <BriefCard
            label="Aujourd'hui"
            icon={<Hourglass size={14} />}
            href="/dashboard/tasks"
            title={brief ? plural(brief.dueToday.length, "échéance", "échéances") : "…"}
            meta={brief ? `${brief.overdue.length} en retard` : ""}
          />
        </div>
      </div>
    </section>
  );
}

function BriefCard({
  label,
  icon,
  title,
  meta,
  href,
  className,
}: {
  label: string;
  icon: React.ReactNode;
  title: string;
  meta: string;
  href: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group rounded-2xl bg-[#ffffff]/10 hover:bg-[#ffffff]/20 border border-[#ffffff]/15 p-3.5 backdrop-blur-sm transition-colors",
        className
      )}
    >
      <span className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em] opacity-80">
        <span className="flex items-center gap-1.5">
          {icon} {label}
        </span>
        <ArrowRight size={13} className="opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all" />
      </span>
      <span className="mt-1.5 block font-semibold text-sm leading-snug line-clamp-2">{title}</span>
      <span className="mt-0.5 block text-[11px] opacity-80">{meta}</span>
    </Link>
  );
}
