import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import { getDashboardData } from "@/lib/data/dashboard";
import { DashboardOverview } from "@/components/dashboard/overview";
import { roleMeta } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireProfile();
  const data = await getDashboardData(ctx);
  const leader = isExecutiveRole(ctx.profile.role) || ctx.managedDepartmentIds.length > 0;

  return (
    <DashboardOverview
      data={data}
      userName={ctx.profile.full_name}
      roleLabel={ctx.profile.job_title || roleMeta(ctx.profile.role).label}
      departmentName={ctx.department?.name ?? null}
      canCreateTask={leader}
      canCreateMeeting={leader}
    />
  );
}
