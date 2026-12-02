import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import {
  getDepartmentOverview,
  getEvaluations,
  getPerformanceTrend,
  getTeamPerformance,
  getWorkload,
} from "@/lib/data/performance";
import { getPeople } from "@/lib/data/people";
import { buildInsights, delta, totals } from "@/lib/insights";
import { periodRange, previousRange, type PeriodKey } from "@/lib/labels";
import { PerformanceView } from "@/components/performance/performance-view";

export const dynamic = "force-dynamic";

const PERIODS: PeriodKey[] = ["week", "last_week", "month", "last_month", "quarter"];

export default async function PerformancePage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string; dept?: string }>;
}) {
  const ctx = await requireProfile();
  const sp = await searchParams;
  const period = (PERIODS.includes(sp.period as PeriodKey) ? sp.period : "month") as PeriodKey;
  const range = periodRange(period);
  const prev = previousRange(range.start, range.end);
  const executive = isExecutiveRole(ctx.profile.role);
  const departmentId = sp.dept && /^[0-9a-f-]{36}$/i.test(sp.dept) ? sp.dept : null;

  const [members, previousMembers, trend, overview, workload, evaluations, people] = await Promise.all([
    getTeamPerformance(range.start, range.end, departmentId),
    getTeamPerformance(prev.start, prev.end, departmentId),
    getPerformanceTrend(10, departmentId),
    getDepartmentOverview(),
    getWorkload(departmentId),
    getEvaluations({ departmentId: departmentId ?? undefined, limit: 30 }),
    getPeople(),
  ]);

  const cur = totals(members);
  const old = totals(previousMembers);

  // Period comparison per department (current vs previous)
  const deptNames = Array.from(new Set(members.map((m) => m.department_name ?? "—")));
  const comparison = deptNames.flatMap((name) => {
    const c = totals(members.filter((m) => (m.department_name ?? "—") === name));
    const p = totals(previousMembers.filter((m) => (m.department_name ?? "—") === name));
    return [{ label: `${name} · points`, current: c.points, previous: p.points }];
  });

  // Who can the current user evaluate? (executives: everybody; heads: their department members)
  const evaluable = people
    .filter((p) => p.id !== ctx.profile.id && p.role !== "SUPER_ADMIN")
    .filter((p) => executive || p.department_ids.some((d) => ctx.managedDepartmentIds.includes(d)))
    .filter(() => executive || ctx.managedDepartmentIds.length > 0)
    .map((p) => ({ id: p.id, full_name: p.full_name, department_name: p.department_name }));

  return (
    <PerformanceView
      period={period}
      periodLabel={range.label}
      range={{ start: range.start, end: range.end }}
      departmentId={departmentId}
      departments={overview.map((d) => ({ id: d.department_id, name: d.name }))}
      members={members}
      totals={cur}
      previousTotals={old}
      deltas={{
        completed: delta(cur.completed, old.completed),
        points: delta(cur.points, old.points),
        onTime: delta(cur.onTimeRate, old.onTimeRate),
        score: delta(cur.avgScore, old.avgScore),
      }}
      trend={trend}
      overview={overview}
      comparison={comparison}
      workload={workload}
      insights={buildInsights(members, workload, previousMembers)}
      evaluations={evaluations}
      evaluable={evaluable}
      canSeeDepartments={executive || ctx.managedDepartmentIds.length > 1}
    />
  );
}
