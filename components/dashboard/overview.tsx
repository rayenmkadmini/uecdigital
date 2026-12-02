"use client";

import React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AvatarStack } from "@/components/ui/avatar";
import { KpiTile, Progress, Section } from "@/components/ui/extras";
import { TrendChart } from "@/components/charts/charts";
import { LOAD_LEVEL_META, formatShortDate, priorityMeta, relativeTime } from "@/lib/labels";
import type { DashboardData } from "@/lib/data/dashboard";
import { cn } from "@/lib/utils";
import { SmartBrief } from "./smart-brief";
import {
  Users,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  CalendarClock,
  Clock,
  Flame,
  Gauge,
  ListChecks,
  Megaphone,
  Plus,
  ArrowRight,
} from "lucide-react";

export function DashboardOverview({
  data,
  userName,
  roleLabel,
  departmentName,
  canCreateTask,
  canCreateMeeting,
}: {
  data: DashboardData;
  userName: string;
  roleLabel: string;
  departmentName: string | null;
  canCreateTask: boolean;
  canCreateMeeting: boolean;
}) {
  const { kpis } = data;
  // Same result on server and client (fixed time zone) — avoids hydration mismatches
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Tunis" }).format(new Date()));
  const greeting = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const scopeLabel =
    data.scope === "global" ? "Vue globale — tous les départements" : data.scope === "department" ? `Département ${departmentName ?? ""}` : "Mon espace de travail";

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.15em] text-uec-red font-bold">{scopeLabel}</p>
          <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white mt-1">
            {greeting}, {userName.split(" ")[0]} 👋
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {roleLabel}
            {departmentName ? ` · ${departmentName}` : ""} — {new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Tunis" }).format(new Date())}
          </p>
        </div>
        <div className="hidden sm:flex gap-2">
          {canCreateMeeting && (
            <Link href="/dashboard/meetings?new=1">
              <Button variant="outline" size="sm">
                <CalendarClock size={14} /> Réunion
              </Button>
            </Link>
          )}
          {canCreateTask && (
            <Link href="/dashboard/tasks?new=1">
              <Button size="sm">
                <Plus size={14} /> Nouvelle tâche
              </Button>
            </Link>
          )}
        </div>
      </div>

      <SmartBrief data={data} isLeader={canCreateTask} />

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiTile icon={<Users size={18} />} tone="violet" label={data.scope === "personal" ? "Mon équipe" : "Collaborateurs"} value={kpis.collaborators} href="/dashboard/users" />
        <KpiTile icon={<Activity size={18} />} tone="blue" label="Tâches actives" value={kpis.activeTasks} sub={`${kpis.upcomingDeadlines} deadline(s) sous 7 j`} href="/dashboard/tasks" />
        <KpiTile icon={<CheckCircle2 size={18} />} tone="green" label="Terminées" value={kpis.completedTasks} sub={`${kpis.completed30d} sur 30 jours`} />
        <KpiTile icon={<AlertTriangle size={18} />} tone="red" label="En retard" value={kpis.overdueTasks} sub={kpis.overdueTasks ? "À traiter en priorité" : "Aucun retard"} />
        <KpiTile icon={<ShieldCheck size={18} />} tone="amber" label="En validation" value={kpis.pendingValidation} href="/dashboard/approvals" />
        <KpiTile icon={<CalendarClock size={18} />} tone="default" label="Réunions (7 j)" value={kpis.upcomingMeetings} href="/dashboard/meetings" />
      </div>

      <div className="grid xl:grid-cols-[1fr_380px] gap-6">
        <Section
          title="Évolution des performances"
          description="8 dernières semaines — tâches terminées et points pondérés par la complexité."
          actions={
            <Link href="/dashboard/performance" className="text-xs text-uec-red hover:underline inline-flex items-center gap-1">
              Détails <ArrowRight size={12} />
            </Link>
          }
        >
          <TrendChart data={data.trend} height={250} />
        </Section>

        <Section title="Progression des départements" bodyClassName="space-y-4">
          {data.departments.length === 0 && <p className="text-sm text-slate-500">Aucun département.</p>}
          {data.departments.map((d) => (
            <Link key={d.department_id} href={`/dashboard/departments/${d.department_id}`} className="block group">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="flex items-center gap-2 text-white group-hover:text-uec-red">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                  {d.name}
                </span>
                <span className="text-xs font-bold text-white">{Math.round(d.progress)} %</span>
              </div>
              <Progress value={d.progress} size="md" color={d.color} />
              <p className="text-[11px] text-slate-500 mt-1">
                {d.active_tasks} active(s) · {d.pending_validation} en validation ·{" "}
                <span className={cn(d.overdue_tasks && "text-rose-400 font-semibold")}>{d.overdue_tasks} en retard</span>
                {d.on_time_rate_30d !== null && ` · ${Math.round(d.on_time_rate_30d)} % à l'heure`}
              </p>
            </Link>
          ))}
        </Section>
      </div>

      <div className="grid lg:grid-cols-2 xl:grid-cols-3 gap-6">
        <Section
          title={<span className="flex items-center gap-2"><Clock size={15} className="text-amber-400" /> Deadlines à venir</span>}
          bodyClassName="space-y-2"
        >
          {data.upcomingDeadlines.length === 0 && <p className="text-sm text-slate-500">Rien d&apos;urgent dans les 7 prochains jours.</p>}
          {data.upcomingDeadlines.map((t) => {
            const late = t.deadline && new Date(t.deadline) < new Date();
            return (
              <Link key={t.id} href={`/dashboard/tasks/${t.id}`} className="flex items-center gap-3 rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
                <span className="w-1 self-stretch rounded-full" style={{ background: t.department_color }} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-white truncate">{t.title}</p>
                  <p className={cn("text-[11px]", late ? "text-rose-400 font-semibold" : "text-slate-400")}>
                    {late ? "En retard · " : ""}
                    {formatShortDate(t.deadline, true)} · {relativeTime(t.deadline)}
                  </p>
                </div>
                <Badge variant={priorityMeta(t.priority).variant} className="shrink-0">{priorityMeta(t.priority).label}</Badge>
                <span className="hidden sm:flex shrink-0">
                  <AvatarStack people={t.assignees.map((a) => ({ name: a.full_name, src: a.avatar_url }))} max={2} />
                </span>
              </Link>
            );
          })}
        </Section>

        <Section
          title={<span className="flex items-center gap-2"><CalendarClock size={15} className="text-violet-400" /> Prochaines réunions</span>}
          bodyClassName="space-y-2"
        >
          {data.upcomingMeetings.length === 0 && <p className="text-sm text-slate-500">Aucune réunion planifiée cette semaine.</p>}
          {data.upcomingMeetings.map((m) => (
            <Link key={m.id} href={`/dashboard/meetings/${m.id}`} className="flex items-center gap-3 rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
              <div className="text-center w-11 shrink-0">
                <p className="text-[10px] uppercase text-slate-500">
                  {new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "Africa/Tunis" }).format(new Date(m.scheduled_at))}
                </p>
                <p className="text-lg font-bold text-white leading-none">
                  {new Intl.DateTimeFormat("fr-FR", { day: "2-digit", timeZone: "Africa/Tunis" }).format(new Date(m.scheduled_at))}
                </p>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-white truncate">{m.title}</p>
                <p className="text-[11px] text-slate-400">
                  {new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" }).format(new Date(m.scheduled_at))} · {m.duration_min} min ·{" "}
                  {m.department_name ?? "Générale"}
                </p>
              </div>
            </Link>
          ))}
        </Section>

        <Section
          title={<span className="flex items-center gap-2"><Flame size={15} className="text-rose-400" /> Smart Deadline — tâches à risque</span>}
          description="Retards, échéances < 48 h non démarrées, avancement insuffisant."
          bodyClassName="space-y-2"
        >
          {data.atRisk.length === 0 && <p className="text-sm text-slate-500">Aucune tâche à risque détectée. ✅</p>}
          {data.atRisk.map((r) => (
            <Link key={r.task_id} href={`/dashboard/tasks/${r.task_id}`} className="block rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
              <div className="flex items-center gap-2 min-w-0">
                <Badge className="shrink-0" variant={r.risk_level === "CRITICAL" ? "danger" : r.risk_level === "HIGH" ? "warning" : "pending"}>
                  {r.risk_level === "CRITICAL" ? "Critique" : r.risk_level === "HIGH" ? "Élevé" : "Modéré"}
                </Badge>
                <p className="text-sm text-white truncate">{r.title}</p>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">{r.reason}</p>
            </Link>
          ))}
        </Section>

        {data.overloaded.length > 0 && (
          <Section
            title={<span className="flex items-center gap-2"><Gauge size={15} className="text-amber-400" /> Collaborateurs surchargés</span>}
            bodyClassName="space-y-3"
          >
            {data.overloaded.map((w) => (
              <div key={w.user_id}>
                <div className="flex items-center justify-between text-xs mb-1">
                  <Link href={`/dashboard/users/${w.user_id}`} className="text-slate-200 hover:text-white">
                    {w.full_name} <span className="text-slate-500">· {w.department_name}</span>
                  </Link>
                  <Badge variant={LOAD_LEVEL_META[w.load_level].variant}>{Math.round(w.load_ratio * 100)} %</Badge>
                </div>
                <Progress value={Math.min(100, w.load_ratio * 100)} barClassName={LOAD_LEVEL_META[w.load_level].bar} />
              </div>
            ))}
          </Section>
        )}

        <Section
          title={<span className="flex items-center gap-2"><ListChecks size={15} className="text-cyan-400" /> Décisions à exécuter</span>}
          bodyClassName="space-y-2"
        >
          {data.pendingDecisions.length === 0 && <p className="text-sm text-slate-500">Aucune décision en attente.</p>}
          {data.pendingDecisions.map((d) => (
            <Link key={d.id} href={`/dashboard/meetings/${d.meeting_id}`} className="block rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
              <p className="text-xs text-white line-clamp-2">{d.content}</p>
              <p className={cn("text-[10px] mt-1", d.overdue ? "text-rose-400 font-semibold" : "text-slate-500")}>
                {d.responsible_name ?? "Sans responsable"} · {d.due_date ? formatShortDate(d.due_date) : "sans échéance"} · {d.meeting_title}
              </p>
            </Link>
          ))}
        </Section>

        <Section
          title={<span className="flex items-center gap-2"><Megaphone size={15} className="text-uec-red" /> Annonces</span>}
          bodyClassName="space-y-3"
          actions={
            <Link href="/dashboard/announcements" className="text-xs text-uec-red hover:underline">
              Toutes
            </Link>
          }
        >
          {data.announcements.length === 0 && <p className="text-sm text-slate-500">Aucune annonce.</p>}
          {data.announcements.map((a) => (
            <div key={a.id} className="border-l-2 pl-3" style={{ borderColor: a.priority === "URGENT" ? "#CC0F18" : a.priority === "IMPORTANT" ? "#F59E0B" : "#64748B" }}>
              <p className="text-sm font-semibold text-white">{a.title}</p>
              <p className="text-xs text-slate-400 line-clamp-2">{a.content}</p>
              <p className="text-[10px] text-slate-500 mt-0.5">{relativeTime(a.published_at)}</p>
            </div>
          ))}
        </Section>
      </div>
    </div>
  );
}
