"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Inbox,
  Megaphone,
  RotateCcw,
  Send,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { KpiTile, Section } from "@/components/ui/extras";
import { ProgressUpdater } from "@/components/tasks/progress-updater";
import { EvaluationStatusCard } from "@/components/performance/evaluation-status-card";
import type { TaskListItem } from "@/lib/data/tasks";
import type { MyEvaluationData } from "@/lib/data/evaluation";
import { ACTIVE_STATUSES, REVIEW_STATUSES, formatShortDate, isOverdue, priorityMeta, relativeTime, statusMeta } from "@/lib/labels";
import { cn } from "@/lib/utils";

export interface StaffHomeData {
  tasks: TaskListItem[];
  evaluation: MyEvaluationData;
  announcements: { id: string; title: string; content: string; priority: string; published_at: string; is_pinned: boolean }[];
}

function deadlineInfo(t: TaskListItem) {
  if (!t.deadline) return { text: "Sans échéance", tone: "text-slate-500" };
  if (isOverdue(t.deadline, t.status)) return { text: `En retard · ${relativeTime(t.deadline)}`, tone: "text-rose-400 font-semibold" };
  const hours = (new Date(t.deadline).getTime() - Date.now()) / 3_600_000;
  return { text: `Échéance ${relativeTime(t.deadline)}`, tone: hours < 48 ? "text-amber-400 font-semibold" : "text-slate-400" };
}

function TaskCard({ task }: { task: TaskListItem }) {
  const prio = priorityMeta(task.priority);
  const st = statusMeta(task.status);
  const dl = deadlineInfo(task);
  return (
    <article
      className={cn(
        "min-w-0 rounded-2xl border bg-uec-surface p-4 space-y-3",
        isOverdue(task.deadline, task.status) ? "border-rose-500/40" : "border-uec-border"
      )}
    >
      <div className="flex items-start gap-3">
        <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: task.department_color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <Link href={`/dashboard/tasks/${task.id}`} className="block font-semibold text-white leading-snug hover:text-uec-red">
            {task.title}
          </Link>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <UserCheck size={11} /> Confiée par {task.creator_name ?? "l'administration"}
            </span>
            <span className={dl.tone}>{dl.text}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <Badge variant={prio.variant}>{prio.label}</Badge>
          {task.status !== "IN_PROGRESS" && task.status !== "TODO" && <Badge variant={st.variant}>{st.label}</Badge>}
        </div>
      </div>

      {task.status === "REVISION_REQUIRED" && (
        <p className="flex items-center gap-2 rounded-lg border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-xs text-orange-300">
          <RotateCcw size={13} className="shrink-0" />
          Corrections demandées — consultez les remarques dans la tâche.
        </p>
      )}

      <ProgressUpdater taskId={task.id} value={task.progress} compact />

      {task.progress >= 100 && (
        <Link
          href={`/dashboard/tasks/${task.id}?deliver=1`}
          className="flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 py-2 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
        >
          <Send size={13} /> Terminée ? Envoyer le livrable en validation
        </Link>
      )}
    </article>
  );
}

export function StaffHome({ data, userName, roleLabel }: { data: StaffHomeData; userName: string; roleLabel: string }) {
  const { tasks, evaluation, announcements } = data;
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { hour: "numeric", hourCycle: "h23", timeZone: "Africa/Tunis" }).format(new Date()));
  const greeting = hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir";
  const ago30 = Date.now() - 30 * 86_400_000;

  const active = tasks
    .filter((t) => ACTIVE_STATUSES.includes(t.status))
    .sort((a, b) => {
      // overdue first, then corrections requested, then by deadline
      const rank = (t: TaskListItem) => (isOverdue(t.deadline, t.status) ? 0 : t.status === "REVISION_REQUIRED" ? 1 : 2);
      const r = rank(a) - rank(b);
      if (r) return r;
      return (a.deadline ? new Date(a.deadline).getTime() : Infinity) - (b.deadline ? new Date(b.deadline).getTime() : Infinity);
    });
  const inReview = tasks.filter((t) => REVIEW_STATUSES.includes(t.status));
  const done = tasks
    .filter((t) => (t.status === "APPROVED" || t.status === "DONE") && t.completed_at)
    .sort((a, b) => new Date(b.completed_at as string).getTime() - new Date(a.completed_at as string).getTime());
  const overdue = active.filter((t) => isOverdue(t.deadline, t.status)).length;
  const avgProgress = active.length ? Math.round(active.reduce((s, t) => s + t.progress, 0) / active.length) : 0;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.15em] text-uec-red font-bold">Espace Staff</p>
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white mt-1">
          {greeting}, {userName.split(" ")[0]} 👋
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          {roleLabel} — vos tâches sont confiées directement par l&apos;administration.{" "}
          {new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Tunis" }).format(new Date())}
        </p>
      </div>

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiTile icon={<Activity size={18} />} tone="blue" label="À réaliser" value={active.length} sub={`Avancement moyen ${avgProgress} %`} href="/dashboard/tasks" />
        <KpiTile
          icon={<AlertTriangle size={18} />}
          tone="red"
          label="En retard"
          value={overdue}
          sub={overdue ? "À traiter en priorité" : "Aucun retard"}
        />
        <KpiTile icon={<ShieldCheck size={18} />} tone="amber" label="En validation" value={inReview.length} sub="Chez l'administration" />
        <KpiTile
          icon={<CheckCircle2 size={18} />}
          tone="green"
          label="Terminées"
          value={done.length}
          sub={`${done.filter((t) => new Date(t.completed_at as string).getTime() >= ago30).length} sur 30 jours`}
        />
      </div>

      <div className="xl:hidden">
        <EvaluationStatusCard
          status={evaluation.status}
          current={evaluation.current}
          previous={evaluation.previous}
          currentLabel={evaluation.currentLabel}
          compact
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Section
          title="Mes tâches à réaliser"
          description="Mettez à jour votre avancement : l'administration est informée en temps réel."
          actions={
            <Link href="/dashboard/tasks" className="text-xs text-uec-red hover:underline inline-flex items-center gap-1">
              Tout voir <ArrowRight size={12} />
            </Link>
          }
          bodyClassName="space-y-3"
        >
          {active.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-8 text-center">
              <Inbox size={28} className="text-slate-600" />
              <p className="text-sm font-semibold text-white">Aucune tâche en cours</p>
              <p className="text-xs text-slate-500">Les nouvelles tâches de l&apos;administration apparaîtront ici et vous serez notifié(e).</p>
            </div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {active.map((t) => (
                <TaskCard key={t.id} task={t} />
              ))}
            </div>
          )}
        </Section>

        <div className="space-y-6 min-w-0">
          <div className="hidden xl:block">
            <EvaluationStatusCard
              status={evaluation.status}
              current={evaluation.current}
              previous={evaluation.previous}
              currentLabel={evaluation.currentLabel}
              compact
            />
          </div>

          <Section title="En validation" description="Livrables envoyés, en attente de décision." bodyClassName="p-0">
            {inReview.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Rien en attente.</p>
            ) : (
              <ul className="divide-y divide-uec-border">
                {inReview.map((t) => (
                  <li key={t.id}>
                    <Link href={`/dashboard/tasks/${t.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-white/[0.03]">
                      <ShieldCheck size={15} className="shrink-0 text-amber-400" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-white">{t.title}</span>
                        <span className="block truncate text-[11px] text-amber-400/90">{statusMeta(t.status).label}</span>
                      </span>
                      <ArrowRight size={13} className="shrink-0 text-slate-500" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Récemment terminées" bodyClassName="p-0">
            {done.length === 0 ? (
              <p className="p-4 text-sm text-slate-500">Aucune tâche terminée pour l&apos;instant.</p>
            ) : (
              <ul className="divide-y divide-uec-border">
                {done.slice(0, 4).map((t) => (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <CheckCircle2 size={15} className="shrink-0 text-emerald-400" />
                    <Link href={`/dashboard/tasks/${t.id}`} className="min-w-0 flex-1 truncate text-sm text-white hover:text-uec-red">
                      {t.title}
                    </Link>
                    <span className="shrink-0 text-[11px] text-slate-500">{formatShortDate(t.completed_at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {announcements.length > 0 && (
            <Section title="Annonces" bodyClassName="space-y-3">
              {announcements.map((a) => (
                <Link key={a.id} href="/dashboard/announcements" className="block group">
                  <p className="flex items-center gap-2 text-sm font-semibold text-white group-hover:text-uec-red">
                    <Megaphone size={13} className="shrink-0 text-uec-red" />
                    <span className="truncate">{a.title}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{a.content}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-[10px] text-slate-500">
                    <CalendarClock size={10} /> {relativeTime(a.published_at)}
                  </p>
                </Link>
              ))}
            </Section>
          )}
        </div>
      </div>

    </div>
  );
}
