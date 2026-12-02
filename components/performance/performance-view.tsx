"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { KpiTile, Progress, Section, Segmented } from "@/components/ui/extras";
import { TrendChart, DepartmentBars, ComparisonBars } from "@/components/charts/charts";
import { EvaluationModal, type EvaluablePerson } from "@/components/performance/evaluation-modal";
import { LOAD_LEVEL_META, formatShortDate, type PeriodKey } from "@/lib/labels";
import type { DepartmentOverview, EvaluationItem, MemberPerformance, TrendPoint, WorkloadItem } from "@/lib/data/performance";
import type { Insight, PeriodTotals } from "@/lib/insights";
import { cn } from "@/lib/utils";
import {
  TrendingUp,
  CheckCircle2,
  Layers,
  Timer,
  Gauge,
  AlertTriangle,
  Lightbulb,
  ThumbsUp,
  ThumbsDown,
  Star,
  FileDown,
  Archive,
} from "lucide-react";

export interface PerformanceViewProps {
  period: PeriodKey;
  periodLabel: string;
  range: { start: string; end: string };
  departmentId: string | null;
  departments: { id: string; name: string }[];
  members: MemberPerformance[];
  totals: PeriodTotals;
  previousTotals: PeriodTotals;
  deltas: { completed: number | null; points: number | null; onTime: number | null; score: number | null };
  trend: TrendPoint[];
  overview: DepartmentOverview[];
  comparison: { label: string; current: number; previous: number }[];
  workload: WorkloadItem[];
  insights: Insight[];
  evaluations: EvaluationItem[];
  evaluable: EvaluablePerson[];
  canSeeDepartments: boolean;
}

function DeltaText({ value, inverse }: { value: number | null; inverse?: boolean }) {
  if (value === null) return <span className="text-slate-500">vs période précédente : —</span>;
  const good = inverse ? value < 0 : value > 0;
  return (
    <span className={cn(value === 0 ? "text-slate-400" : good ? "text-emerald-400" : "text-rose-400")}>
      {value > 0 ? "▲" : value < 0 ? "▼" : "="} {Math.abs(value)} % vs période précédente
    </span>
  );
}

export function PerformanceView(props: PerformanceViewProps) {
  const router = useRouter();
  const [evalOpen, setEvalOpen] = useState(false);
  const [evalUser, setEvalUser] = useState<string | null>(null);
  const { totals: t } = props;

  const setParam = (key: string, value: string | null) => {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
    router.push(url.pathname + url.search);
  };

  const reportQuery = `period_start=${props.range.start}&period_end=${props.range.end}${props.departmentId ? `&id=${props.departmentId}` : ""}`;
  const reportScope = props.departmentId ? "department" : "team";

  return (
    <div className="space-y-6">
      <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <TrendingUp className="text-uec-red" size={24} /> Performances
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {props.periodLabel} · du {formatShortDate(props.range.start)} au {formatShortDate(props.range.end)} — indicateurs pondérés par la
            complexité et la charge des tâches.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <Segmented
            value={props.period}
            onChange={(v) => setParam("period", v)}
            options={[
              { value: "week", label: "Semaine" },
              { value: "last_week", label: "Sem. -1" },
              { value: "month", label: "Mois" },
              { value: "last_month", label: "Mois -1" },
              { value: "quarter", label: "90 j" },
            ]}
          />
          {props.canSeeDepartments && props.departments.length > 1 && (
            <select
              className="bg-uec-surface border border-uec-border rounded-lg px-3 text-sm text-white h-10"
              value={props.departmentId ?? ""}
              onChange={(e) => setParam("dept", e.target.value || null)}
              aria-label="Département"
            >
              <option value="">Tous les départements</option>
              {props.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          )}
          <a href={`/api/reports?scope=${reportScope}&format=pdf&${reportQuery}`}>
            <Button variant="outline" size="sm">
              <FileDown size={14} /> PDF
            </Button>
          </a>
          <a href={`/api/reports?scope=${reportScope}&format=zip&${reportQuery}`}>
            <Button variant="outline" size="sm">
              <Archive size={14} /> ZIP
            </Button>
          </a>
          {props.evaluable.length > 0 && (
            <Button
              size="sm"
              onClick={() => {
                setEvalUser(null);
                setEvalOpen(true);
              }}
            >
              <Star size={14} /> Évaluer
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <KpiTile icon={<CheckCircle2 size={18} />} tone="green" label="Tâches terminées" value={t.completed} sub={<DeltaText value={props.deltas.completed} />} />
        <KpiTile icon={<Layers size={18} />} tone="violet" label="Points produits" value={t.points} sub={<DeltaText value={props.deltas.points} />} />
        <KpiTile icon={<Timer size={18} />} tone="blue" label="Respect des délais" value={t.onTimeRate === null ? "—" : `${t.onTimeRate} %`} sub={<DeltaText value={props.deltas.onTime} />} />
        <KpiTile icon={<Gauge size={18} />} tone="amber" label="Score moyen" value={t.avgScore === null ? "—" : t.avgScore} sub={<DeltaText value={props.deltas.score} />} />
        <KpiTile icon={<AlertTriangle size={18} />} tone="red" label="Tâches en retard" value={t.overdue} sub={`Période préc. : ${props.previousTotals.overdue}`} />
      </div>

      <div className="grid xl:grid-cols-2 gap-6">
        <Section title="Évolution hebdomadaire" description="Tâches terminées (à l'heure / en retard), points produits et nouvelles tâches.">
          <TrendChart data={props.trend} />
        </Section>
        {props.canSeeDepartments && props.overview.length > 1 ? (
          <Section title="Comparaison des départements" description="Production et retards sur 30 jours.">
            <DepartmentBars
              data={props.overview.map((d) => ({ name: d.name, color: d.color, points: d.points_30d, completed: d.completed_30d, overdue: d.overdue_tasks }))}
            />
          </Section>
        ) : (
          <Section title="Comparaison des périodes" description="Période actuelle vs période précédente de même durée.">
            <ComparisonBars data={props.comparison} />
          </Section>
        )}
      </div>

      <div className="grid xl:grid-cols-[1fr_380px] gap-6">
        <Section title="Classement & indicateurs individuels" description="Score /100 : production pondérée 35 %, délais 25 %, qualité 20 %, réalisation 10 %, participation 10 %." bodyClassName="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left rtl:text-right text-[11px] uppercase tracking-wider text-slate-500 border-b border-uec-border">
                  <th className="px-4 py-3">Collaborateur</th>
                  <th className="px-3 py-3 text-center">Terminées</th>
                  <th className="px-3 py-3 text-center">Points</th>
                  <th className="px-3 py-3 text-center">Délais</th>
                  <th className="px-3 py-3 text-center">Qualité</th>
                  <th className="px-3 py-3 text-center">Retards</th>
                  <th className="px-3 py-3 text-center">Réunions</th>
                  <th className="px-4 py-3 w-44">Score</th>
                  {props.evaluable.length > 0 && <th className="px-3 py-3" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-uec-border">
                {props.members.map((m, i) => (
                  <tr key={m.user_id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-2.5">
                      <Link href={`/dashboard/users/${m.user_id}`} className="flex items-center gap-2.5 group">
                        <span className="text-xs text-slate-500 w-4">{m.score !== null ? i + 1 : "–"}</span>
                        <Avatar name={m.full_name} src={m.avatar_url} size="sm" />
                        <span className="min-w-0">
                          <span className="block text-white group-hover:text-uec-red truncate">{m.full_name}</span>
                          <span className="block text-[11px] text-slate-500 truncate">{m.department_name ?? "—"}</span>
                        </span>
                      </Link>
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-200">
                      {m.tasks_completed}
                      <span className="text-slate-500">/{m.tasks_assigned}</span>
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-200">{m.completed_points}</td>
                    <td className="px-3 py-2.5 text-center text-slate-200">{m.on_time_rate === null ? "—" : `${Math.round(m.on_time_rate)} %`}</td>
                    <td className="px-3 py-2.5 text-center text-slate-200">{m.first_pass_rate === null ? "—" : `${Math.round(m.first_pass_rate)} %`}</td>
                    <td className={cn("px-3 py-2.5 text-center", m.overdue_open ? "text-rose-400 font-semibold" : "text-slate-400")}>{m.overdue_open}</td>
                    <td className="px-3 py-2.5 text-center text-slate-200">{m.attendance_rate === null ? "—" : `${Math.round(m.attendance_rate)} %`}</td>
                    <td className="px-4 py-2.5">
                      {m.score === null ? (
                        <span className="text-xs text-slate-500">Pas de données</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Progress value={m.score} barClassName={m.score >= 70 ? "bg-emerald-500" : m.score >= 45 ? "bg-amber-500" : "bg-rose-500"} />
                          <span className="text-xs font-bold text-white w-8">{Math.round(m.score)}</span>
                        </div>
                      )}
                    </td>
                    {props.evaluable.length > 0 && (
                      <td className="px-3 py-2.5">
                        {props.evaluable.some((e) => e.id === m.user_id) && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEvalUser(m.user_id);
                              setEvalOpen(true);
                            }}
                          >
                            Évaluer
                          </Button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
                {props.members.length === 0 && (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-sm text-slate-500">
                      Aucune donnée pour cette période.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </Section>

        <div className="space-y-6">
          <Section title={<span className="flex items-center gap-2"><Lightbulb size={15} className="text-amber-400" /> Performance Insights</span>} bodyClassName="space-y-2.5 max-h-[420px] overflow-y-auto">
            {props.insights.length === 0 ? (
              <p className="text-sm text-slate-500">Pas assez de données pour générer des recommandations.</p>
            ) : (
              props.insights.map((ins, i) => (
                <div
                  key={i}
                  className={cn(
                    "rounded-lg border p-2.5 text-xs flex gap-2",
                    ins.kind === "strength" && "border-emerald-500/30 bg-emerald-500/5 text-emerald-100",
                    ins.kind === "difficulty" && "border-rose-500/30 bg-rose-500/5 text-rose-100",
                    ins.kind === "suggestion" && "border-sky-500/30 bg-sky-500/5 text-sky-100"
                  )}
                >
                  {ins.kind === "strength" ? (
                    <ThumbsUp size={13} className="shrink-0 mt-0.5 text-emerald-400" />
                  ) : ins.kind === "difficulty" ? (
                    <ThumbsDown size={13} className="shrink-0 mt-0.5 text-rose-400" />
                  ) : (
                    <Lightbulb size={13} className="shrink-0 mt-0.5 text-sky-400" />
                  )}
                  <span>
                    <span className="font-semibold">{ins.scope} · </span>
                    <span className="text-slate-200">{ins.text}</span>
                  </span>
                </div>
              ))
            )}
          </Section>

          <Section title="Charge de travail (7 jours)" description="Heures restantes / capacité hebdomadaire." bodyClassName="space-y-3 max-h-[380px] overflow-y-auto">
            {props.workload.map((w) => {
              const meta = LOAD_LEVEL_META[w.load_level];
              return (
                <div key={w.user_id}>
                  <div className="flex items-center justify-between text-xs mb-1">
                    <Link href={`/dashboard/users/${w.user_id}`} className="text-slate-200 hover:text-white truncate">
                      {w.full_name}
                    </Link>
                    <Badge variant={meta.variant}>{meta.label}</Badge>
                  </div>
                  <Progress value={Math.min(100, w.load_ratio * 100)} barClassName={meta.bar} />
                  <p className="text-[10px] text-slate-500 mt-0.5">
                    {w.remaining_hours} h / {w.capacity_hours} h · {w.active_tasks} tâche(s) · {w.overdue} en retard
                  </p>
                </div>
              );
            })}
            {props.workload.length === 0 && <p className="text-sm text-slate-500">Aucune donnée.</p>}
          </Section>
        </div>
      </div>

      <Section title={`Évaluations récentes (${props.evaluations.length})`} bodyClassName="p-0">
        <div className="divide-y divide-uec-border">
          {props.evaluations.slice(0, 12).map((e) => (
            <div key={e.id} className="px-5 py-3 flex flex-wrap items-center gap-3">
              <Link href={`/dashboard/users/${e.user_id}?tab=evaluations`} className="text-sm text-white hover:text-uec-red font-semibold">
                {e.user_name}
              </Link>
              <Badge variant={e.period_type === "WEEKLY" ? "blue" : "gold"}>{e.period_type === "WEEKLY" ? "Hebdo" : "Mensuelle"}</Badge>
              <span className="text-xs text-slate-400">
                {formatShortDate(e.period_start)} → {formatShortDate(e.period_end)}
              </span>
              <span className="text-xs text-slate-400">par {e.evaluator_name ?? "—"}</span>
              <span className="ml-auto rtl:ml-0 rtl:mr-auto flex items-center gap-3 text-xs">
                <span className="text-amber-400">{"★".repeat(e.quality_score)}<span className="text-slate-700">{"★".repeat(5 - e.quality_score)}</span></span>
                <span className="font-bold text-white">{e.final_score === null ? "—" : Math.round(e.final_score)}/100</span>
              </span>
            </div>
          ))}
          {props.evaluations.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">Aucune évaluation.</p>}
        </div>
      </Section>

      {props.evaluable.length > 0 && (
        <EvaluationModal isOpen={evalOpen} onClose={() => setEvalOpen(false)} people={props.evaluable} defaultUserId={evalUser} />
      )}
    </div>
  );
}
