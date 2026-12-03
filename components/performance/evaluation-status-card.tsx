"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Hourglass, Sparkles } from "lucide-react";
import type { EvaluationStatus } from "@/lib/data/evaluation";
import type { MemberPerformance } from "@/lib/data/performance";
import { formatShortDate } from "@/lib/labels";
import { cn } from "@/lib/utils";

/** Human reading of a 0-100 score. */
export function scoreLevel(score: number | null | undefined): { label: string; tone: string; stroke: string } {
  if (score === null || score === undefined) return { label: "Pas encore de données", tone: "text-slate-400", stroke: "#64748B" };
  if (score >= 85) return { label: "Excellent", tone: "text-emerald-400", stroke: "#10B981" };
  if (score >= 70) return { label: "Très bien", tone: "text-sky-400", stroke: "#0EA5E9" };
  if (score >= 55) return { label: "Satisfaisant", tone: "text-amber-400", stroke: "#F59E0B" };
  return { label: "À améliorer", tone: "text-rose-400", stroke: "#F43F5E" };
}

export function ScoreRing({ score, size = 96, label = "/100" }: { score: number | null; size?: number; label?: string }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const v = score === null ? 0 : Math.max(0, Math.min(100, score));
  const lvl = scoreLevel(score);
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(var(--uec-border))" strokeWidth="9" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={lvl.stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v / 100)}
          className="transition-[stroke-dashoffset] duration-700"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold text-white leading-none tabular-nums">{score === null ? "—" : Math.round(score)}</span>
        <span className="text-[10px] font-semibold text-slate-500">{label}</span>
      </div>
    </div>
  );
}

/**
 * "Where do I stand?" — state of last month's evaluation (done / waiting for the
 * manager) plus the provisional, automatic score of the current month.
 */
export function EvaluationStatusCard({
  status,
  current,
  previous,
  currentLabel,
  compact = false,
}: {
  status: EvaluationStatus;
  current: MemberPerformance | null;
  previous: MemberPerformance | null;
  currentLabel: string;
  compact?: boolean;
}) {
  const evaluated = status.state === "EVALUATED";
  const shown = evaluated ? status.evaluation?.final_score ?? null : previous?.score ?? null;
  const lvl = scoreLevel(shown);

  return (
    <section
      className={cn(
        "relative min-w-0 overflow-hidden rounded-2xl border bg-uec-surface",
        evaluated ? "border-emerald-500/30" : "border-amber-500/30"
      )}
    >
      <span
        className={cn(
          "pointer-events-none absolute -top-16 -right-16 h-40 w-40 rounded-full blur-3xl",
          evaluated ? "bg-emerald-500/15" : "bg-amber-500/15"
        )}
        aria-hidden
      />
      <div className={cn("relative flex gap-4 p-4 sm:p-5", compact ? "items-center" : "items-start sm:items-center")}>
        <ScoreRing score={shown} size={compact ? 84 : 104} label={evaluated ? "/100" : "provisoire"} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <p
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide",
              evaluated ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"
            )}
          >
            {evaluated ? <CheckCircle2 size={12} /> : <Hourglass size={12} />}
            {evaluated ? "Évaluation reçue" : "En attente"}
          </p>
          <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
            Évaluation de {status.periodLabel}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400">
            {evaluated ? (
              <>
                <span className={cn("font-semibold", lvl.tone)}>{lvl.label}</span>
                {status.evaluation?.evaluator_name ? ` · par ${status.evaluation.evaluator_name}` : ""}
                {status.evaluation ? ` · le ${formatShortDate(status.evaluation.created_at)}` : ""}
              </>
            ) : (
              <>
                Votre responsable n&apos;a pas encore saisi cette évaluation.
                {previous?.score !== null && previous?.score !== undefined && (
                  <> Score provisoire calculé automatiquement : <span className={cn("font-semibold", lvl.tone)}>{lvl.label}</span>.</>
                )}
              </>
            )}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-500">
            <Sparkles size={12} className="me-1 inline -mt-0.5 text-uec-red" />
            Score provisoire de {currentLabel} :{" "}
            <span className="font-bold text-slate-300 tabular-nums">{current?.score === null || !current ? "—" : `${Math.round(current.score)}/100`}</span>
          </p>
          {compact && (
            <Link href="/dashboard/evaluation" className="inline-flex items-center gap-1 pt-0.5 text-xs font-semibold text-uec-red hover:underline">
              Voir le détail <ArrowRight size={12} />
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
