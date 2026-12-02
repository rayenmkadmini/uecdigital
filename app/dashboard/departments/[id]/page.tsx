import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireProfile, canManageDepartment, isExecutiveRole } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { getTasks } from "@/lib/data/tasks";
import {
  getDepartmentOverview,
  getEvaluations,
  getPerformanceTrend,
  getTeamPerformance,
  getWorkload,
} from "@/lib/data/performance";
import { getActiveDepartments, getPeople, getProjectsLite } from "@/lib/data/people";
import { buildInsights } from "@/lib/insights";
import { periodRange } from "@/lib/labels";
import { DepartmentSpace } from "@/components/departments/department-space";

export const dynamic = "force-dynamic";

export default async function DepartmentSpacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const ctx = await requireProfile();
  const executive = isExecutiveRole(ctx.profile.role);
  const isMember = ctx.departments.some((d) => d.id === id);
  if (!executive && !isMember) redirect("/dashboard/departments?error=access_denied");

  const month = periodRange("month");
  const supabase = await createClient();
  const [overviewList, members, workload, tasks, trend, evaluations, departments, projects, people, dept] = await Promise.all([
    getDepartmentOverview(),
    getTeamPerformance(month.start, month.end, id),
    getWorkload(id),
    getTasks({ departmentId: id }),
    getPerformanceTrend(10, id),
    getEvaluations({ departmentId: id, limit: 20 }),
    getActiveDepartments(),
    getProjectsLite(),
    getPeople(),
    supabase.from("departments").select("description").eq("id", id).maybeSingle(),
  ]);
  const overview = overviewList.find((d) => d.department_id === id);
  if (!overview) notFound();

  const canManage = canManageDepartment(ctx, id);
  return (
    <DepartmentSpace
      overview={overview}
      description={dept.data?.description ?? null}
      members={members}
      workload={workload}
      tasks={tasks}
      trend={trend}
      evaluations={evaluations}
      insights={buildInsights(members, workload).filter((i) => i.scope === overview.name || i.scope === "Équipe")}
      canManage={canManage}
      departments={departments}
      projects={projects}
      people={people}
      manageableDepartmentIds={executive ? departments.map((d) => d.id) : ctx.managedDepartmentIds}
    />
  );
}
