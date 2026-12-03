"use client";

import React from "react";
import Link from "next/link";
import { Award, CheckCircle2, Clock, Gauge, Info, ListChecks, Target, TrendingDown, TrendingUp } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { KpiTile, Progress, Section } from "@/components/ui/extras";
import { TrendChart } from "@/components/charts/charts";
import { EvaluationStatusCard, scoreLevel } from "@/components/performance/evaluation-status-card";
import type { MyEvaluationData } from "@/lib/data/evaluation";
import type { EvaluationItem } from "@/lib/data/performance";
import { formatShortDate } from "@/lib/labels";
import { cn } from "@/lib/utils";

const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v)} %`);

function Delta({ now, before, unit = "" }: { now: number | null | undefined; before: number | null | undefined; unit?: string }) {
  if (now === null || now === undefined || before === null || before === undefined) return <span>vs mois dernier : —</span>;
  const d = Math.round(now - before);
  if (d === 0) return <span>= mois dernier</span>;
  const Icon = d > 0 ? TrendingUp : TrendingDown;
  return (
    <span className={cn("inline-flex items-center gap-1", d > 0 ? "text-emerald-400" : "text-rose-400")}>
      <Icon size={11} />
      {d > 0 ? "+" : ""}
      {d}
      {unit} vs mois dernier
    </span>
  );
}

function Stars({ value, label }: { value: number | null; label: string }) {
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="text-slate-400">{label}</span>
      <span className="text-amber-400 tracking-wider" aria-label={`${value} sur 5`}>
        {"★".repeat(value)}
        <span className="text-slate-700">{"★".repeat(5 - value)}</span>
      </span>
    </div>
  );
}

function EvaluationDetail({ e }: { e: EvaluationItem }) {
  const lvl = scoreLevel(e.final_score);
  return (
    <div className="grid gap-5 md:grid-cols-[minmax(0,15rem)_1fr]">
      <div className="space-y-2.5">
        <div className="flex items-baseline gap-2">
          <span className="text-3xl font-extrabold text-white tabular-nums">{e.final_score === null ? "—" : Math.round(e.final_score)}</span>
          <span className="text-xs text-slate-500">/100</span>
          <span className={cn("ms-auto text-xs font-bold", lvl.tone)}>{lvl.label}</span>
        </div>
        <Stars value={e.quality_score} label="Qualité du travail" />
        <Stars value={e.collaboration_score} label="Collaboration" />
        <Stars value={e.autonomy_score} label="Autonomie" />
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="text-slate-400">Indicateurs automatiques</span>
          <span className="font-bold text-white tabular-nums">{e.objective_score === null ? "—" : `${Math.round(e.objective_score)}/100`}</span>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
          <p className="text-xs font-bold text-emerald-400">Points forts</p>
          <p className="mt-1 text-sm text-slate-300">{e.strengths || "—"}</p>
        </div>
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5">
          <p className="text-xs font-bold text-amber-400">Axes d&apos;amélioration</p>
          <p className="mt-1 text-sm text-slate-300">{e.improvements || "—"}</p>
        </div>
        {e.comment && (
          <div className="sm:col-span-2 rounded-xl border border-uec-border bg-uec-bg p-3.5">
            <p className="text-xs font-bold text-slate-400">Commentaire du responsable</p>
            <p className="mt-1 text-sm text-slate-300">{e.comment}</p>
          </div>
        )}
      </div>
    </div>
  );
}

export function MyEvaluationView({ data, roleLabel }: { data: MyEvaluationData; roleLabel: string }) {
  const { status, latest, history, current, previous, currentLabel, trend } = data;
  const detail = status.evaluation ?? latest;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.15em] text-uec-red font-bold">Mon évaluation</p>
        <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-white mt-1">Où en est mon évaluation ?</h1>
        <p className="text-sm text-slate-400 mt-1">
          {roleLabel} — résultats de vos évaluations et indicateurs mis à jour en temps réel.
        </p>
      </div>

      <EvaluationStatusCard status={status} current={current} previous={previous} currentLabel={currentLabel} />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiTile
          icon={<Gauge size={18} />}
          tone="violet"
          label="Score du mois"
          value={current?.score === null || !current ? "—" : Math.round(current.score)}
          sub={<Delta now={current?.score} before={previous?.score} />}
        />
        <KpiTile
          icon={<ListChecks size={18} />}
          tone="green"
          label="Tâches terminées"
          value={current?.tasks_completed ?? 0}
          sub={`${Math.round(current?.completed_points ?? 0)} pts pondérés`}
        />
        <KpiTile
          icon={<Clock size={18} />}
          tone="blue"
          label="Ponctualité"
          value={pct(current?.on_time_rate)}
          sub={<Delta now={current?.on_time_rate} before={previous?.on_time_rate} unit=" pts" />}
        />
        <KpiTile
          icon={<Target size={18} />}
          tone="amber"
          label="Validées du 1er coup"
          value={pct(current?.first_pass_rate)}
          sub={`${current?.revisions ?? 0} correction(s) demandée(s)`}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Section
          title={detail ? "Dernière évaluation" : "Aucune évaluation pour le moment"}
          description={
            detail
              ? `${detail.period_type === "WEEKLY" ? "Hebdomadaire" : "Mensuelle"} · ${formatShortDate(detail.period_start)} → ${formatShortDate(detail.period_end)}${detail.evaluator_name ? ` · par ${detail.evaluator_name}` : ""}`
              : "Votre première évaluation apparaîtra ici dès que votre responsable l'aura saisie."
          }
        >
          {detail ? (
            <EvaluationDetail e={detail} />
          ) : (
            <div className="flex items-center gap-3 text-sm text-slate-400">
              <Award size={18} className="text-uec-red shrink-0" />
              Continuez à mettre à jour l&apos;avancement de vos tâches : vos indicateurs se calculent automatiquement.
            </div>
          )}
        </Section>

        <Section title="Comment est calculée votre note ?" bodyClassName="space-y-3 text-sm">
          <p className="text-slate-400 text-xs flex gap-2">
            <Info size={14} className="shrink-0 mt-0.5 text-uec-red" />
            Note finale = 60 % indicateurs automatiques + 40 % appréciation du responsable (qualité, collaboration, autonomie).
          </p>
          {[
            { label: "Productivité (points pondérés)", w: 35, v: current?.productivity_score },
            { label: "Ponctualité", w: 25, v: current?.on_time_rate },
            { label: "Qualité (validé du 1er coup)", w: 20, v: current?.first_pass_rate },
            { label: "Taux de réalisation", w: 10, v: current?.completion_rate },
            { label: "Participation (réunions, projets)", w: 10, v: current?.attendance_rate },
          ].map((c) => (
            <div key={c.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300">
                  {c.label} <span className="text-slate-500">· {c.w} %</span>
                </span>
                <span className="font-bold text-white tabular-nums">{pct(c.v)}</span>
              </div>
              <Progress value={c.v ?? 0} />
            </div>
          ))}
        </Section>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Section title="Mon activité" description="10 dernières semaines — tâches terminées et points pondérés par la complexité.">
          <TrendChart data={trend} height={230} />
        </Section>

        <Section title="Historique" description={`${history.length} évaluation(s)`} bodyClassName="p-0">
          {history.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Aucune évaluation pour le moment.</p>
          ) : (
            <ul className="divide-y divide-uec-border">
              {history.map((e) => {
                const lvl = scoreLevel(e.final_score);
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                    <CheckCircle2 size={16} className={cn("shrink-0", lvl.tone)} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-white truncate">
                        {formatShortDate(e.period_start)} → {formatShortDate(e.period_end)}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">
                        <Badge variant={e.period_type === "WEEKLY" ? "blue" : "gold"} className="me-1.5 align-middle">
                          {e.period_type === "WEEKLY" ? "Hebdo" : "Mensuelle"}
                        </Badge>
                        {e.evaluator_name ?? "—"}
                      </p>
                    </div>
                    <span className={cn("text-lg font-bold tabular-nums", lvl.tone)}>
                      {e.final_score === null ? "—" : Math.round(e.final_score)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      </div>

      <p className="text-center text-xs text-slate-500">
        Une question sur votre évaluation ? Échangez-en avec votre responsable ou consultez{" "}
        <Link href="/dashboard/tasks" className="text-uec-red hover:underline">
          vos tâches
        </Link>
        .
      </p>
    </div>
  );
}
