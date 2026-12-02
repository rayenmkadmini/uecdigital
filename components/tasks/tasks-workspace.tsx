"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AvatarStack } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Progress, Segmented, inputClass } from "@/components/ui/extras";
import { KanbanBoard } from "@/components/tasks/kanban-board";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import {
  ACTIVE_STATUSES,
  REVIEW_STATUSES,
  formatShortDate,
  isOverdue,
  priorityMeta,
  statusMeta,
  type TaskPriority,
} from "@/lib/labels";
import type { TaskListItem } from "@/lib/data/tasks";
import type { DepartmentLite, PersonLite, ProjectLite } from "@/lib/data/people";
import { cn } from "@/lib/utils";
import { KanbanSquare, List, Plus, Search, CheckSquare, AlertTriangle, Clock, ShieldCheck, CheckCircle2 } from "lucide-react";

interface TasksWorkspaceProps {
  tasks: TaskListItem[];
  departments: DepartmentLite[];
  projects: ProjectLite[];
  people: PersonLite[];
  currentUserId: string;
  canCreate: boolean;
  manageableDepartmentIds: string[];
}

type View = "board" | "list";
type Scope = "all" | "mine";

export function TasksWorkspace({
  tasks,
  departments,
  projects,
  people,
  currentUserId,
  canCreate,
  manageableDepartmentIds,
}: TasksWorkspaceProps) {
  const router = useRouter();
  const params = useSearchParams();
  const [view, setView] = useState<View>("board");
  const [scope, setScope] = useState<Scope>(canCreate ? "all" : "mine");
  const [search, setSearch] = useState("");
  const [dept, setDept] = useState("ALL");
  const [project, setProject] = useState("ALL");
  const [priority, setPriority] = useState("ALL");
  const [showRefused, setShowRefused] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem("uec_tasks_view");
    if (saved === "list" || saved === "board") setView(saved);
  }, []);
  useEffect(() => {
    if (params.get("new") === "1" && canCreate) setCreateOpen(true);
  }, [params, canCreate]);

  const changeView = (v: View) => {
    setView(v);
    localStorage.setItem("uec_tasks_view", v);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tasks.filter((t) => {
      if (scope === "mine" && !t.assignees.some((a) => a.user_id === currentUserId) && t.created_by !== currentUserId) return false;
      if (dept !== "ALL" && t.department_id !== dept) return false;
      if (project !== "ALL" && t.project_id !== project) return false;
      if (priority !== "ALL" && t.priority !== priority) return false;
      if (
        q &&
        !t.title.toLowerCase().includes(q) &&
        !(t.description || "").toLowerCase().includes(q) &&
        !t.assignees.some((a) => a.full_name.toLowerCase().includes(q))
      )
        return false;
      return true;
    });
  }, [tasks, scope, dept, project, priority, search, currentUserId]);

  const stats = useMemo(
    () => ({
      active: filtered.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
      review: filtered.filter((t) => REVIEW_STATUSES.includes(t.status)).length,
      overdue: filtered.filter((t) => isOverdue(t.deadline, t.status)).length,
      done: filtered.filter((t) => t.status === "APPROVED" || t.status === "DONE").length,
    }),
    [filtered]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <KanbanSquare className="text-uec-red" size={24} /> Tâches
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Planifiez, distribuez et suivez le travail. Glissez une carte pour changer son statut.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented
            value={view}
            onChange={changeView}
            options={[
              { value: "board", label: <><KanbanSquare size={13} /> Kanban</> },
              { value: "list", label: <><List size={13} /> Liste</> },
            ]}
          />
          {canCreate && (
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Nouvelle tâche
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <MiniStat icon={<Clock size={15} />} label="Actives" value={stats.active} tone="text-sky-400 bg-sky-500/10" />
        <MiniStat icon={<ShieldCheck size={15} />} label="En validation" value={stats.review} tone="text-amber-400 bg-amber-500/10" />
        <MiniStat icon={<AlertTriangle size={15} />} label="En retard" value={stats.overdue} tone="text-rose-400 bg-rose-500/10" />
        <MiniStat icon={<CheckCircle2 size={15} />} label="Terminées" value={stats.done} tone="text-emerald-400 bg-emerald-500/10" />
      </div>

      <div className="flex flex-col xl:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            className={cn(inputClass, "pl-9")}
            placeholder="Rechercher une tâche ou un collaborateur…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex flex-wrap gap-2.5">
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { value: "all", label: "Toutes" },
              { value: "mine", label: "Mes tâches" },
            ]}
          />
          <select className={cn(inputClass, "w-auto")} value={dept} onChange={(e) => setDept(e.target.value)} aria-label="Département">
            <option value="ALL">Tous les départements</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select className={cn(inputClass, "w-auto")} value={project} onChange={(e) => setProject(e.target.value)} aria-label="Projet">
            <option value="ALL">Tous les projets</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <select className={cn(inputClass, "w-auto")} value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priorité">
            <option value="ALL">Toutes priorités</option>
            {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {priorityMeta(p).label}
              </option>
            ))}
          </select>
          {view === "board" && (
            <label className="flex items-center gap-2 text-xs text-slate-400 px-2">
              <input type="checkbox" checked={showRefused} onChange={(e) => setShowRefused(e.target.checked)} className="accent-[#CC0F18]" />
              Afficher les refusées
            </label>
          )}
        </div>
      </div>

      {filtered.length === 0 && view === "list" ? (
        <EmptyState
          icon={CheckSquare}
          title="Aucune tâche"
          description="Aucune tâche ne correspond à ces filtres."
          action={canCreate ? { label: "Créer une tâche", onClick: () => setCreateOpen(true) } : undefined}
        />
      ) : view === "board" ? (
        <KanbanBoard tasks={filtered} showRefused={showRefused} />
      ) : (
        <TaskTable tasks={filtered} />
      )}

      {canCreate && (
        <TaskFormModal
          isOpen={createOpen}
          onClose={() => {
            setCreateOpen(false);
            if (params.get("new")) router.replace("/dashboard/tasks");
          }}
          departments={departments}
          projects={projects}
          people={people}
          manageableDepartmentIds={manageableDepartmentIds}
          defaults={dept !== "ALL" ? { department_id: dept } : undefined}
        />
      )}
    </div>
  );
}

function MiniStat({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: string }) {
  return (
    <div className="bg-uec-surface border border-uec-border rounded-xl px-4 py-3 flex items-center gap-3">
      <span className={cn("h-8 w-8 rounded-lg flex items-center justify-center", tone)}>{icon}</span>
      <div>
        <p className="text-[10px] uppercase tracking-wider font-semibold text-slate-500">{label}</p>
        <p className="text-lg font-bold text-white leading-tight">{value}</p>
      </div>
    </div>
  );
}

type SortKey = "deadline" | "priority" | "title" | "progress";

function TaskTable({ tasks }: { tasks: TaskListItem[] }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "deadline", dir: 1 });
  const sorted = useMemo(() => {
    const arr = [...tasks];
    arr.sort((a, b) => {
      let r = 0;
      if (sort.key === "deadline") r = (a.deadline ? +new Date(a.deadline) : Infinity) - (b.deadline ? +new Date(b.deadline) : Infinity);
      if (sort.key === "priority") r = priorityMeta(a.priority).weight - priorityMeta(b.priority).weight;
      if (sort.key === "title") r = a.title.localeCompare(b.title, "fr");
      if (sort.key === "progress") r = a.progress - b.progress;
      return r * sort.dir;
    });
    return arr;
  }, [tasks, sort]);

  const th = (key: SortKey, label: string) => (
    <th className="px-4 py-3 font-semibold">
      <button
        className="inline-flex items-center gap-1 hover:text-white"
        onClick={() => setSort((s) => ({ key, dir: s.key === key ? ((s.dir * -1) as 1 | -1) : 1 }))}
      >
        {label} {sort.key === key ? (sort.dir === 1 ? "↑" : "↓") : ""}
      </button>
    </th>
  );

  return (
    <div className="bg-uec-surface border border-uec-border rounded-xl overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left rtl:text-right text-[11px] uppercase tracking-wider text-slate-500 border-b border-uec-border">
            {th("title", "Tâche")}
            <th className="px-4 py-3 font-semibold">Statut</th>
            {th("priority", "Priorité")}
            {th("deadline", "Deadline")}
            {th("progress", "Avancement")}
            <th className="px-4 py-3 font-semibold">Assignés</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-uec-border">
          {sorted.map((t) => {
            const s = statusMeta(t.status);
            const p = priorityMeta(t.priority);
            const late = isOverdue(t.deadline, t.status);
            return (
              <tr key={t.id} className="hover:bg-white/[0.02]">
                <td className="px-4 py-3 max-w-[340px]">
                  <Link href={`/dashboard/tasks/${t.id}`} className="font-semibold text-white hover:text-uec-red line-clamp-1">
                    {t.title}
                  </Link>
                  <p className="text-[11px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                    <span className="h-1.5 w-1.5 rounded-full" style={{ background: t.department_color }} />
                    {t.department_name}
                    {t.project_title && <> · {t.project_title}</>}
                  </p>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={s.variant}>{s.label}</Badge>
                </td>
                <td className="px-4 py-3">
                  <Badge variant={p.variant}>{p.label}</Badge>
                </td>
                <td className={cn("px-4 py-3 text-xs whitespace-nowrap", late ? "text-rose-400 font-semibold" : "text-slate-300")}>
                  {late && <AlertTriangle size={11} className="inline mr-1" />}
                  {formatShortDate(t.deadline, true)}
                </td>
                <td className="px-4 py-3 w-40">
                  <div className="flex items-center gap-2">
                    <Progress value={t.progress} />
                    <span className="text-[11px] text-slate-400 w-9">{t.progress}%</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <AvatarStack people={t.assignees.map((a) => ({ name: a.full_name, src: a.avatar_url }))} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
