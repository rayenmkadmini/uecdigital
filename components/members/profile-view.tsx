"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ChipsInput, Field, KpiTile, Progress, Section, Segmented, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { PointsAreaChart, SkillsRadar } from "@/components/charts/charts";
import { EvaluationModal } from "@/components/performance/evaluation-modal";
import { updateMemberProfileAction } from "@/app/actions/profile";
import { activityLink, activityText } from "@/lib/activity-labels";
import { LOAD_LEVEL_META, formatShortDate, isOverdue, priorityMeta, relativeTime, roleMeta, statusMeta } from "@/lib/labels";
import type { ActivityEntry, ProfileDetail } from "@/lib/data/people";
import type { EvaluationItem, MemberPerformance, TrendPoint, WorkloadItem } from "@/lib/data/performance";
import type { TaskListItem } from "@/lib/data/tasks";
import { cn } from "@/lib/utils";
import { Mail, Phone, Edit3, Star, CheckCircle2, Layers, Timer, AlertTriangle, Settings, Gauge, FileDown } from "lucide-react";

type Tab = "overview" | "tasks" | "activity" | "evaluations";

export function ProfileView({
  person,
  performance,
  teamAverage,
  trend,
  workload,
  tasks,
  activity,
  evaluations,
  isSelf,
  canSeeMetrics,
  canManage,
  canEvaluate,
  initialTab,
}: {
  person: ProfileDetail;
  performance: MemberPerformance | null;
  teamAverage: Record<string, number> | null;
  trend: TrendPoint[];
  workload: WorkloadItem | null;
  tasks: TaskListItem[];
  activity: ActivityEntry[];
  evaluations: EvaluationItem[];
  isSelf: boolean;
  canSeeMetrics: boolean;
  canManage: boolean;
  canEvaluate: boolean;
  initialTab: Tab;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [editOpen, setEditOpen] = useState(false);
  const [evalOpen, setEvalOpen] = useState(false);
  const meta = roleMeta(person.role);
  const p = performance;

  const radar = p
    ? [
        { axis: "Production", value: p.productivity_score ?? 0, team: teamAverage?.productivity },
        { axis: "Délais", value: p.on_time_rate ?? 0, team: teamAverage?.on_time },
        { axis: "Qualité", value: p.first_pass_rate ?? 0, team: teamAverage?.quality },
        { axis: "Réalisation", value: p.completion_rate ?? 0, team: teamAverage?.completion },
        { axis: "Réunions", value: p.attendance_rate ?? 0, team: teamAverage?.attendance },
      ]
    : [];

  const activeTasks = tasks.filter((t) => ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(t.status));

  return (
    <div className="space-y-6">
      <div className="bg-uec-surface border border-uec-border rounded-2xl p-6 flex flex-col md:flex-row gap-6 items-start">
        <Avatar src={person.avatar_url} name={person.full_name} size="xl" />
        <div className="flex-1 min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-white">{person.full_name}</h1>
            <Badge variant={meta.variant} size="md">
              {meta.label}
            </Badge>
            {!person.is_active && <Badge variant="danger">Compte suspendu</Badge>}
          </div>
          <p className="text-sm text-slate-300">{person.job_title ?? "Fonction non renseignée"}</p>
          <div className="flex flex-wrap gap-2">
            {person.departments.map((d) => (
              <Link key={d.id} href={`/dashboard/departments/${d.id}`} className="inline-flex items-center gap-1.5 text-xs text-slate-300 bg-uec-elevated border border-uec-border rounded-md px-2 py-1 hover:text-white">
                <span className="h-2 w-2 rounded-full" style={{ background: d.color }} />
                {d.name}
                {d.is_head && <span className="text-[10px] text-uec-cyan">· chef</span>}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap gap-4 text-xs text-slate-400">
            <a href={`mailto:${person.email}`} className="inline-flex items-center gap-1 hover:text-white">
              <Mail size={12} /> {person.email}
            </a>
            {person.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone size={12} /> {person.phone}
              </span>
            )}
            <span>Membre depuis {formatShortDate(person.created_at)}</span>
            <span>Capacité {person.weekly_capacity_hours} h/sem.</span>
          </div>
          {person.bio && <p className="text-sm text-slate-400 max-w-3xl">{person.bio}</p>}
          {person.skills.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {person.skills.map((s) => (
                <span key={s} className="text-[11px] text-slate-200 bg-uec-elevated border border-uec-borderLight rounded-md px-2 py-0.5">
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2 shrink-0">
          {isSelf && (
            <Link href="/dashboard/settings">
              <Button variant="outline" size="sm" className="w-full">
                <Settings size={14} /> Modifier mon profil
              </Button>
            </Link>
          )}
          {canManage && !isSelf && (
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={14} /> Fonction & capacité
            </Button>
          )}
          {canEvaluate && (
            <Button size="sm" onClick={() => setEvalOpen(true)}>
              <Star size={14} /> Évaluer
            </Button>
          )}
          {canSeeMetrics && (
            <a href={`/api/reports?scope=user&id=${person.id}&format=pdf`}>
              <Button variant="ghost" size="sm" className="w-full">
                <FileDown size={14} /> Bilan PDF
              </Button>
            </a>
          )}
        </div>
      </div>

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "overview", label: "Aperçu & statistiques" },
          { value: "tasks", label: `Tâches (${tasks.length})` },
          { value: "activity", label: "Historique" },
          { value: "evaluations", label: `Évaluations (${evaluations.length})` },
        ]}
      />

      {tab === "overview" &&
        (canSeeMetrics && p ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiTile icon={<CheckCircle2 size={18} />} tone="green" label="Terminées (90 j)" value={p.tasks_completed} sub={`${p.tasks_assigned} attribuées`} />
              <KpiTile icon={<Layers size={18} />} tone="violet" label="Points" value={p.completed_points} sub="pondérés par la complexité" />
              <KpiTile icon={<Timer size={18} />} tone="blue" label="Délais respectés" value={p.on_time_rate === null ? "—" : `${Math.round(p.on_time_rate)} %`} />
              <KpiTile icon={<AlertTriangle size={18} />} tone="red" label="En retard" value={p.overdue_open} />
              <KpiTile icon={<Gauge size={18} />} tone="amber" label="Score" value={p.score === null ? "—" : `${Math.round(p.score)}/100`} />
            </div>
            <div className="grid xl:grid-cols-2 gap-6">
              <Section title="Profil de performance" description={teamAverage ? "Comparé à la moyenne de l'équipe visible." : undefined}>
                <SkillsRadar data={radar} />
              </Section>
              <Section title="Production hebdomadaire" description="Points et tâches terminées sur 10 semaines.">
                <PointsAreaChart data={trend} height={260} />
              </Section>
            </div>
            {workload && (
              <Section title="Charge actuelle">
                <div className="flex items-center gap-4">
                  <div className="flex-1">
                    <Progress value={Math.min(100, workload.load_ratio * 100)} size="md" barClassName={LOAD_LEVEL_META[workload.load_level].bar} />
                  </div>
                  <Badge variant={LOAD_LEVEL_META[workload.load_level].variant}>{LOAD_LEVEL_META[workload.load_level].label}</Badge>
                </div>
                <p className="text-xs text-slate-400 mt-2">
                  {workload.remaining_hours} h restantes sur 7 jours pour {workload.capacity_hours} h de capacité · {workload.active_tasks} tâche(s) active(s) · {workload.due_next_7d} échéance(s) cette semaine
                </p>
              </Section>
            )}
          </div>
        ) : (
          <Section title="Statistiques">
            <p className="text-sm text-slate-400">
              Les statistiques individuelles sont visibles par le collaborateur, son chef de département et la direction.
            </p>
            {activeTasks.length > 0 && <p className="text-sm text-slate-300 mt-2">{activeTasks.length} tâche(s) partagée(s) avec vous en cours.</p>}
          </Section>
        ))}

      {tab === "tasks" && (
        <Section title="Tâches attribuées" bodyClassName="p-0">
          <div className="divide-y divide-uec-border">
            {tasks.map((t) => (
              <Link key={t.id} href={`/dashboard/tasks/${t.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-white/[0.02]">
                <span className="w-1 h-8 rounded-full" style={{ background: t.department_color }} />
                <span className="flex-1 min-w-[200px] text-sm text-white">{t.title}</span>
                <Badge variant={statusMeta(t.status).variant}>{statusMeta(t.status).label}</Badge>
                <Badge variant={priorityMeta(t.priority).variant}>{priorityMeta(t.priority).label}</Badge>
                <span className={cn("text-xs w-32 text-right", isOverdue(t.deadline, t.status) ? "text-rose-400 font-semibold" : "text-slate-400")}>
                  {formatShortDate(t.deadline, true)}
                </span>
              </Link>
            ))}
            {tasks.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">Aucune tâche visible.</p>}
          </div>
        </Section>
      )}

      {tab === "activity" && (
        <Section title="Historique des activités" bodyClassName="p-0">
          <ol className="divide-y divide-uec-border">
            {activity.map((a) => {
              const txt = activityText(a.action, a.details);
              const href = activityLink(a.entity_type, a.entity_id);
              return (
                <li key={a.id} className="px-5 py-3 text-sm flex items-start gap-3">
                  <span className="text-[11px] text-slate-500 w-28 shrink-0">{relativeTime(a.created_at)}</span>
                  <span className="text-slate-300">
                    {txt.verb}{" "}
                    {txt.target &&
                      (href ? (
                        <Link href={href} className="text-white hover:text-uec-red font-medium">
                          {txt.target}
                        </Link>
                      ) : (
                        <span className="text-white font-medium">{txt.target}</span>
                      ))}
                    {txt.extra && <span className="text-slate-500"> · {txt.extra}</span>}
                  </span>
                </li>
              );
            })}
            {activity.length === 0 && <li className="px-5 py-6 text-sm text-slate-500">Aucune activité visible.</li>}
          </ol>
        </Section>
      )}

      {tab === "evaluations" && (
        <div className="space-y-3">
          {evaluations.map((e) => (
            <Section
              key={e.id}
              title={
                <span className="flex items-center gap-2">
                  <Badge variant={e.period_type === "WEEKLY" ? "blue" : "gold"}>{e.period_type === "WEEKLY" ? "Hebdomadaire" : "Mensuelle"}</Badge>
                  {formatShortDate(e.period_start)} → {formatShortDate(e.period_end)}
                </span>
              }
              description={`Par ${e.evaluator_name ?? "—"} · ${relativeTime(e.created_at)}`}
              actions={<span className="text-xl font-bold text-white">{e.final_score === null ? "—" : Math.round(e.final_score)}<span className="text-xs text-slate-500">/100</span></span>}
            >
              <div className="grid md:grid-cols-3 gap-4 text-sm">
                <div className="space-y-1">
                  <p className="text-xs text-slate-400">Qualité <span className="text-amber-400">{"★".repeat(e.quality_score)}</span></p>
                  {e.collaboration_score && <p className="text-xs text-slate-400">Collaboration <span className="text-amber-400">{"★".repeat(e.collaboration_score)}</span></p>}
                  {e.autonomy_score && <p className="text-xs text-slate-400">Autonomie <span className="text-amber-400">{"★".repeat(e.autonomy_score)}</span></p>}
                  <p className="text-xs text-slate-400">Score objectif : {e.objective_score === null ? "—" : Math.round(e.objective_score)}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-emerald-400">Points forts</p>
                  <p className="text-slate-300">{e.strengths || "—"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-amber-400">Axes d&apos;amélioration</p>
                  <p className="text-slate-300">{e.improvements || "—"}</p>
                </div>
              </div>
              {e.comment && <p className="text-sm text-slate-400 mt-3 border-t border-uec-border pt-3">{e.comment}</p>}
            </Section>
          ))}
          {evaluations.length === 0 && <p className="text-sm text-slate-500">Aucune évaluation visible.</p>}
        </div>
      )}

      {canManage && !isSelf && <MemberEditModal open={editOpen} onClose={() => setEditOpen(false)} person={person} />}
      {canEvaluate && (
        <EvaluationModal
          isOpen={evalOpen}
          onClose={() => setEvalOpen(false)}
          people={[{ id: person.id, full_name: person.full_name, department_name: person.departments[0]?.name }]}
          defaultUserId={person.id}
        />
      )}
    </div>
  );
}

function MemberEditModal({ open, onClose, person }: { open: boolean; onClose: () => void; person: ProfileDetail }) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState({ job_title: person.job_title ?? "", skills: person.skills, weekly_capacity_hours: person.weekly_capacity_hours });
  return (
    <Modal isOpen={open} onClose={onClose} title={`Profil professionnel — ${person.full_name}`} maxWidth="lg">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const res = await updateMemberProfileAction(person.id, form);
            showToast(res.message, res.success ? "success" : "error");
            if (res.success) {
              onClose();
              router.refresh();
            }
          });
        }}
      >
        <Field label="Fonction">
          <input className={inputClass} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} />
        </Field>
        <Field label="Compétences">
          <ChipsInput value={form.skills} onChange={(v) => setForm({ ...form, skills: v })} />
        </Field>
        <Field label="Capacité hebdomadaire (heures)" hint="Utilisée pour détecter les surcharges.">
          <input type="number" min={1} max={80} className={inputClass} value={form.weekly_capacity_hours} onChange={(e) => setForm({ ...form, weekly_capacity_hours: Number(e.target.value) })} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" isLoading={isPending}>
            Enregistrer
          </Button>
        </div>
      </form>
    </Modal>
  );
}
