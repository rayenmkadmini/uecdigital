import { requireProfile, isExecutiveRole, isStaffRole } from "@/lib/auth/rbac";
import { getDashboardData } from "@/lib/data/dashboard";
import { getStaffHomeData } from "@/lib/data/staff";
import { DashboardOverview } from "@/components/dashboard/overview";
import { StaffHome } from "@/components/dashboard/staff-home";
import { roleMeta } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const ctx = await requireProfile();
  const roleLabel = ctx.profile.job_title || roleMeta(ctx.profile.role).label;

  // Staff: tasks handed out by the administration, progress reporting, evaluation status
  if (isStaffRole(ctx.profile.role)) {
    const data = await getStaffHomeData(ctx);
    return <StaffHome data={data} userName={ctx.profile.full_name} roleLabel={roleLabel} />;
  }

  const data = await getDashboardData(ctx);
  const leader = isExecutiveRole(ctx.profile.role) || ctx.managedDepartmentIds.length > 0;

  return (
    <DashboardOverview
      data={data}
      userName={ctx.profile.full_name}
      roleLabel={roleLabel}
      departmentName={ctx.department?.name ?? null}
      canCreateTask={leader}
      canCreateMeeting={leader}
    />
  );
}
