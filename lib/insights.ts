/**
 * Performance Insights — deterministic, explainable rules turning metrics into
 * strengths, difficulties and improvement suggestions (per department / team).
 * Pure functions: unit-tested in scripts/test-insights.mjs.
 */

export interface InsightMemberInput {
  full_name: string;
  department_name: string | null;
  tasks_assigned: number;
  tasks_completed: number;
  completed_points: number;
  overdue_open: number;
  on_time_rate: number | null;
  first_pass_rate: number | null;
  attendance_rate: number | null;
  score: number | null;
}

export interface InsightWorkloadInput {
  full_name: string;
  department_name: string | null;
  load_level: string;
  load_ratio: number;
}

export interface Insight {
  kind: "strength" | "difficulty" | "suggestion";
  scope: string;
  text: string;
}

export interface PeriodTotals {
  completed: number;
  points: number;
  onTimeRate: number | null;
  overdue: number;
  avgScore: number | null;
}

function avg(values: (number | null | undefined)[]): number | null {
  const v = values.filter((x): x is number => typeof x === "number" && !Number.isNaN(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

export function totals(members: InsightMemberInput[]): PeriodTotals {
  const done = members.reduce((s, m) => s + m.tasks_completed, 0);
  const onTimeWeighted = members
    .filter((m) => m.on_time_rate !== null && m.tasks_completed > 0)
    .reduce(
      (acc, m) => ({ sum: acc.sum + (m.on_time_rate as number) * m.tasks_completed, w: acc.w + m.tasks_completed }),
      { sum: 0, w: 0 }
    );
  return {
    completed: done,
    points: Math.round(members.reduce((s, m) => s + m.completed_points, 0) * 10) / 10,
    onTimeRate: onTimeWeighted.w ? Math.round((onTimeWeighted.sum / onTimeWeighted.w) * 10) / 10 : null,
    overdue: members.reduce((s, m) => s + m.overdue_open, 0),
    avgScore: (() => {
      const a = avg(members.map((m) => m.score));
      return a === null ? null : Math.round(a * 10) / 10;
    })(),
  };
}

/** Relative change in %, or null when there is no baseline. */
export function delta(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10;
}

export function buildInsights(
  members: InsightMemberInput[],
  workload: InsightWorkloadInput[],
  previous?: InsightMemberInput[]
): Insight[] {
  const out: Insight[] = [];
  const byDept = new Map<string, InsightMemberInput[]>();
  for (const m of members) {
    const k = m.department_name ?? "Sans département";
    byDept.set(k, [...(byDept.get(k) || []), m]);
  }

  for (const [dept, list] of byDept) {
    const active = list.filter((m) => m.tasks_assigned > 0);
    if (!active.length) continue;
    const t = totals(active);
    const firstPass = avg(active.map((m) => m.first_pass_rate));
    const attendance = avg(active.map((m) => m.attendance_rate));

    if (t.onTimeRate !== null && t.onTimeRate >= 80) {
      out.push({ kind: "strength", scope: dept, text: `Excellent respect des délais (${t.onTimeRate} % des livrables à l'heure).` });
    } else if (t.onTimeRate !== null && t.onTimeRate < 60) {
      out.push({ kind: "difficulty", scope: dept, text: `Délais souvent dépassés : seulement ${t.onTimeRate} % des livrables à l'heure.` });
      out.push({
        kind: "suggestion",
        scope: dept,
        text: "Découper les tâches complexes en jalons intermédiaires et fixer une revue à mi-parcours.",
      });
    }

    if (firstPass !== null && firstPass >= 85) {
      out.push({ kind: "strength", scope: dept, text: `Qualité élevée : ${Math.round(firstPass)} % des livrables validés du premier coup.` });
    } else if (firstPass !== null && firstPass < 60) {
      out.push({ kind: "difficulty", scope: dept, text: `Beaucoup d'allers-retours : ${Math.round(firstPass)} % de validation au premier passage.` });
      out.push({
        kind: "suggestion",
        scope: dept,
        text: "Préciser les critères de validation dès la création des tâches et partager des exemples de référence.",
      });
    }

    if (t.overdue >= 2) {
      out.push({ kind: "difficulty", scope: dept, text: `${t.overdue} tâches en retard actuellement.` });
    }

    if (attendance !== null && attendance < 70) {
      out.push({
        kind: "suggestion",
        scope: dept,
        text: `Participation aux réunions faible (${Math.round(attendance)} %) : raccourcir les réunions et partager l'ordre du jour à l'avance.`,
      });
    }

    const prevList = previous?.filter((m) => (m.department_name ?? "Sans département") === dept && m.tasks_assigned > 0);
    if (prevList && prevList.length) {
      const p = totals(prevList);
      const d = delta(t.points, p.points);
      if (d !== null && d >= 20) out.push({ kind: "strength", scope: dept, text: `Production en hausse de ${d} % par rapport à la période précédente.` });
      if (d !== null && d <= -20) out.push({ kind: "difficulty", scope: dept, text: `Production en baisse de ${Math.abs(d)} % par rapport à la période précédente.` });
    }
  }

  const overloaded = workload.filter((w) => w.load_level === "OVERLOADED");
  const available = workload.filter((w) => w.load_level === "AVAILABLE");
  for (const w of overloaded) {
    const helper = available.find((a) => a.department_name === w.department_name) ?? available[0];
    out.push({
      kind: "suggestion",
      scope: w.department_name ?? "Équipe",
      text: `${w.full_name} est en surcharge (${Math.round(w.load_ratio * 100)} % de sa capacité sur 7 jours)${
        helper ? ` : réattribuer une partie du travail, par exemple à ${helper.full_name}.` : " : revoir les priorités."
      }`,
    });
  }

  const ranked = members.filter((m) => m.score !== null && m.tasks_assigned > 0).sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  if (ranked.length >= 3) {
    out.push({
      kind: "strength",
      scope: "Équipe",
      text: `Meilleure contribution de la période : ${ranked[0].full_name} (score ${Math.round(ranked[0].score ?? 0)}).`,
    });
  }

  const order = { difficulty: 0, suggestion: 1, strength: 2 } as const;
  return out.sort((a, b) => order[a.kind] - order[b.kind]);
}

/**
 * Blend of the objective score (metrics) and the manager rating for an evaluation.
 * quality/collaboration/autonomy are 1..5 ratings.
 */
export function blendEvaluationScore(
  objective: number | null,
  quality: number,
  collaboration?: number | null,
  autonomy?: number | null
): number {
  const ratings = [quality, collaboration, autonomy].filter((x): x is number => typeof x === "number");
  const manager = ratings.length ? ((ratings.reduce((s, x) => s + x, 0) / ratings.length - 1) / 4) * 100 : 50;
  const final = objective === null ? manager : 0.6 * objective + 0.4 * manager;
  return Math.round(Math.max(0, Math.min(100, final)) * 10) / 10;
}
