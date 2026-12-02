"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { KpiTile, Progress, Section } from "@/components/ui/extras";
import { TrendChart } from "@/components/charts/charts";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import { EvaluationModal } from "@/components/performance/evaluation-modal";
import { LOAD_LEVEL_META, formatShortDate, priorityMeta, statusMeta } from "@/lib/labels";
import type { TaskListItem } from "@/lib/data/tasks";
import type { DepartmentOverview, EvaluationItem, MemberPerformance, TrendPoint, WorkloadItem } from "@/lib/data/performance";
import type { DepartmentLite, PersonLite, ProjectLite } from "@/lib/data/people";
import type { Insight } from "@/lib/insights";
import { cn } from "@/lib/utils";
import {
  Building2,
  Plus,
  CalendarClock,
  FileDown,
  Archive,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Timer,
  Star,
  Lightbulb,
  Users,
} from "lucide-react";

export function DepartmentSpace({
  overview,
  description,
  members,
  workload,
  tasks,
  trend,
  evaluations,
  insights,
  canManage,
  departments,
  projects,
  people,
  manageableDepartmentIds,
}: {
  overview: DepartmentOverview;
  description: string | null;
  members: MemberPerformance[];
  workload: WorkloadItem[];
  tasks: TaskListItem[];
  trend: TrendPoint[];
  evaluations: EvaluationItem[];
  insights: Insight[];
  canManage: boolean;
  departments: DepartmentLite[];
  projects: ProjectLite[];
  people: PersonLite[];
  manageableDepartmentIds: string[];
}) {
  const [taskOpen, setTaskOpen] = useState(false);
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalUser, setEvalUser] = useState<string | null>(null);

  const now = Date.now();
  const overdue = tasks.filter((t) => t.deadline && new Date(t.deadline).getTime() < now && ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(t.status));
  const upcoming = tasks
    .filter((t) => t.deadline && new Date(t.deadline).getTime() >= now && ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(t.status))
    .sort((a, b) => +new Date(a.deadline as string) - +new Date(b.deadline as string))
    .slice(0, 8);
  const review = tasks.filter((t) => ["SUBMITTED", "COORDINATOR_REVIEW", "SUPER_ADMIN_APPROVAL"].includes(t.status));
  const workloadById = new Map(workload.map((w) => [w.user_id, w]));
  const evaluable = members.filter((m) => m.role !== "SUPER_ADMIN").map((m) => ({ id: m.user_id, full_name: m.full_name, department_name: m.department_name }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex items-start gap-4">
          <span className="h-14 w-14 rounded-2xl flex items-center justify-center shrink-0" style={{ background: `${overview.color}22`, color: overview.color }}>
            <Building2 size={26} />
          </span>
          <div>
            <Link href="/dashboard/departments" className="text-xs text-slate-400 hover:text-white">
              Départements
            </Link>
            <h1 className="text-2xl font-bold text-white">{overview.name}</h1>
            <p className="text-sm text-slate-400 max-w-2xl">{description}</p>
            <p className="text-xs text-slate-500 mt-1">
              Chef de département : <span className="text-slate-300">{overview.coordinator_name ?? "non assigné"}</span> · {overview.members_count} membres
            </p>
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <a href={`/api/reports?scope=department&id=${overview.department_id}&format=pdf`}>
              <Button variant="outline" size="sm">
                <FileDown size={14} /> Rapport PDF
              </Button>
            </a>
            <a href={`/api/reports?scope=department&id=${overview.department_id}&format=zip`}>
              <Button variant="outline" size="sm">
                <Archive size={14} /> ZIP
              </Button>
            </a>
            <Link href="/dashboard/meetings?new=1">
              <Button variant="outline" size="sm">
                <CalendarClock size={14} /> Réunion
              </Button>
            </Link>
            <Button size="sm" onClick={() => setTaskOpen(true)}>
              <Plus size={14} /> Attribuer une mission
            </Button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiTile icon={<Activity size={18} />} tone="blue" label="Tâches actives" value={overview.active_tasks} />
        <KpiTile icon={<CheckCircle2 size={18} />} tone="green" label="Terminées (30 j)" value={overview.completed_30d} sub={`${overview.points_30d} points`} />
        <KpiTile icon={<AlertTriangle size={18} />} tone="red" label="En retard" value={overview.overdue_tasks} />
        <KpiTile icon={<ShieldCheck size={18} />} tone="amber" label="En validation" value={overview.pending_validation} />
        <KpiTile icon={<Timer size={18} />} tone="violet" label="À l'heure (30 j)" value={overview.on_time_rate_30d === null ? "—" : `${Math.round(overview.on_time_rate_30d)} %`} sub={`Progression ${Math.round(overview.progress)} %`} />
      </div>

      <div className="grid xl:grid-cols-[1fr_380px] gap-6">
        <Section title={<span className="flex items-center gap-2"><Users size={15} /> Membres, charge & performance (mois)</span>} bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left rtl:text-right text-[11px] uppercase tracking-wider text-slate-500 border-b border-uec-border">
                  <th className="px-4 py-3">Membre</th>
                  <th className="px-3 py-3">Charge (7 j)</th>
                  <th className="px-3 py-3 text-center">Actives</th>
                  <th className="px-3 py-3 text-center">Terminées</th>
                  <th className="px-3 py-3 text-center">Délais</th>
                  <th className="px-3 py-3 text-center">Score</th>
                  {canManage && <th className="px-3 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-uec-border">
                {members.map((m) => {
                  const w = workloadById.get(m.user_id);
                  return (
                    <tr key={m.user_id}>
                      <td className="px-4 py-2.5">
                        <Link href={`/dashboard/users/${m.user_id}`} className="flex items-center gap-2.5 group">
                          <Avatar name={m.full_name} src={m.avatar_url} size="sm" />
                          <span className="min-w-0">
                            <span className="block text-white group-hover:text-uec-red truncate">{m.full_name}</span>
                            <span className="block text-[11px] text-slate-500 truncate">{m.job_title ?? "—"}</span>
                          </span>
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 w-40">
                        {w ? (
                          <div className="space-y-1">
                            <Progress value={Math.min(100, w.load_ratio * 100)} barClassName={LOAD_LEVEL_META[w.load_level].bar} />
                            <span className="text-[10px] text-slate-500">
                              {LOAD_LEVEL_META[w.load_level].label} · {w.remaining_hours} h
                            </span>
                          </div>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center text-slate-200">{m.active_tasks}</td>
                      <td className="px-3 py-2.5 text-center text-slate-200">{m.tasks_completed}</td>
                      <td className="px-3 py-2.5 text-center text-slate-200">{m.on_time_rate === null ? "—" : `${Math.round(m.on_time_rate)} %`}</td>
                      <td className="px-3 py-2.5 text-center font-bold text-white">{m.score === null ? "—" : Math.round(m.score)}</td>
                      {canManage && (
                        <td className="px-3 py-2.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEvalUser(m.user_id);
                              setEvalOpen(true);
                            }}
                          >
                            <Star size={13} /> Évaluer
                          </Button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>

        <Section title={<span className="flex items-center gap-2"><Lightbulb size={15} className="text-amber-400" /> Points forts & difficultés</span>} bodyClassName="space-y-2">
          {insights.length === 0 && <p className="text-sm text-slate-500">Pas assez de données.</p>}
          {insights.map((i, k) => (
            <p
              key={k}
              className={cn(
                "text-xs rounded-lg border p-2.5",
                i.kind === "strength" && "border-emerald-500/30 bg-emerald-500/5 text-emerald-100",
                i.kind === "difficulty" && "border-rose-500/30 bg-rose-500/5 text-rose-100",
                i.kind === "suggestion" && "border-sky-500/30 bg-sky-500/5 text-sky-100"
              )}
            >
              {i.text}
            </p>
          ))}
        </Section>
      </div>

      <Section title="Évolution du département" description="10 dernières semaines.">
        <TrendChart data={trend} />
      </Section>

      <div className="grid lg:grid-cols-3 gap-6">
        <TaskList title="En retard" tone="text-rose-400" tasks={overdue} empty="Aucune tâche en retard." />
        <TaskList title="Deadlines à venir" tone="text-amber-400" tasks={upcoming} empty="Aucune échéance proche." />
        <TaskList title="En validation" tone="text-sky-400" tasks={review} empty="Aucun livrable en attente." />
      </div>

      <Section title={`Évaluations (${evaluations.length})`} bodyClassName="p-0">
        <div className="divide-y divide-uec-border">
          {evaluations.slice(0, 10).map((e) => (
            <div key={e.id} className="px-5 py-3 flex flex-wrap items-center gap-3 text-sm">
              <Link href={`/dashboard/users/${e.user_id}?tab=evaluations`} className="text-white hover:text-uec-red font-semibold">
                {e.user_name}
              </Link>
              <Badge variant={e.period_type === "WEEKLY" ? "blue" : "gold"}>{e.period_type === "WEEKLY" ? "Hebdo" : "Mensuelle"}</Badge>
              <span className="text-xs text-slate-400">
                {formatShortDate(e.period_start)} → {formatShortDate(e.period_end)}
              </span>
              <span className="ml-auto rtl:ml-0 rtl:mr-auto font-bold text-white">{e.final_score === null ? "—" : Math.round(e.final_score)}/100</span>
            </div>
          ))}
          {evaluations.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">Aucune évaluation.</p>}
        </div>
      </Section>

      {canManage && (
        <>
          <TaskFormModal
            isOpen={taskOpen}
            onClose={() => setTaskOpen(false)}
            departments={departments}
            projects={projects}
            people={people}
            manageableDepartmentIds={manageableDepartmentIds}
            defaults={{ department_id: overview.department_id }}
          />
          <EvaluationModal isOpen={evalOpen} onClose={() => setEvalOpen(false)} people={evaluable} defaultUserId={evalUser} />
        </>
      )}
    </div>
  );
}

function TaskList({ title, tone, tasks, empty }: { title: string; tone: string; tasks: TaskListItem[]; empty: string }) {
  return (
    <Section title={<span className={tone}>{title} ({tasks.length})</span>} bodyClassName="space-y-2">
      {tasks.length === 0 && <p className="text-sm text-slate-500">{empty}</p>}
      {tasks.slice(0, 8).map((t) => (
        <Link key={t.id} href={`/dashboard/tasks/${t.id}`} className="block rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
          <p className="text-sm text-white truncate">{t.title}</p>
          <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
            <Badge variant={statusMeta(t.status).variant}>{statusMeta(t.status).label}</Badge>
            <Badge variant={priorityMeta(t.priority).variant}>{priorityMeta(t.priority).label}</Badge>
            <span>{formatShortDate(t.deadline, true)}</span>
          </div>
          <p className="text-[11px] text-slate-500 mt-1 truncate">{t.assignees.map((a) => a.full_name).join(", ") || "Non attribuée"}</p>
        </Link>
      ))}
    </Section>
  );
}
