import { periodRange } from "@/lib/labels";
import {
  getEvaluations,
  getPerformanceTrend,
  getTeamPerformance,
  type EvaluationItem,
  type MemberPerformance,
  type TrendPoint,
} from "@/lib/data/performance";

export type EvaluationState = "EVALUATED" | "PENDING";

export interface EvaluationStatus {
  state: EvaluationState;
  /** Month being evaluated (the previous calendar month), e.g. "novembre 2026". */
  periodLabel: string;
  periodStart: string;
  periodEnd: string;
  /** Monthly evaluation covering that month, when it exists. */
  evaluation: EvaluationItem | null;
}

export interface MyEvaluationData {
  status: EvaluationStatus;
  latest: EvaluationItem | null;
  history: EvaluationItem[];
  /** Live, automatic indicators of the current month. */
  current: MemberPerformance | null;
  /** Same indicators for the previous month (comparison). */
  previous: MemberPerformance | null;
  currentLabel: string;
  trend: TrendPoint[];
}

const monthLabel = (isoDate: string) =>
  new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "Africa/Tunis" }).format(
    new Date(`${isoDate}T12:00:00Z`)
  );

/** Status of last month's evaluation, derived from the visible evaluations. */
export function evaluationStatus(history: EvaluationItem[], now = new Date()): EvaluationStatus {
  const last = periodRange("last_month", now);
  const evaluation =
    history.find((e) => e.period_type === "MONTHLY" && e.period_start <= last.end && e.period_end >= last.start) ?? null;
  return {
    state: evaluation ? "EVALUATED" : "PENDING",
    periodLabel: monthLabel(last.start),
    periodStart: last.start,
    periodEnd: last.end,
    evaluation,
  };
}

/** Everything the "Mon évaluation" page and the staff home need about one person. */
export async function getMyEvaluation(userId: string, options: { withTrend?: boolean } = {}): Promise<MyEvaluationData> {
  const month = periodRange("month");
  const last = periodRange("last_month");
  const [history, current, previous, trend] = await Promise.all([
    getEvaluations({ userId, limit: 24 }),
    getTeamPerformance(month.start, month.end),
    getTeamPerformance(last.start, last.end),
    options.withTrend === false ? Promise.resolve([] as TrendPoint[]) : getPerformanceTrend(10, null, userId),
  ]);

  return {
    status: evaluationStatus(history),
    latest: history[0] ?? null,
    history,
    current: current.find((m) => m.user_id === userId) ?? null,
    previous: previous.find((m) => m.user_id === userId) ?? null,
    currentLabel: monthLabel(month.start),
    trend,
  };
}
