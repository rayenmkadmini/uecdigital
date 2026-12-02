import { requireRole, isExecutiveRole } from "@/lib/auth/rbac";
import { getValidationQueue } from "@/lib/data/tasks";
import { ValidationQueue } from "@/components/tasks/validation-queue";

export const dynamic = "force-dynamic";

export default async function ApprovalsPage() {
  // Leadership only: heads see their department queue, executives everything (RLS-scoped).
  const ctx = await requireRole(["SUPER_ADMIN", "MANAGER", "COORDINATOR"]);
  const items = await getValidationQueue();
  return (
    <ValidationQueue
      items={items}
      isExecutive={isExecutiveRole(ctx.profile.role)}
      managedDepartmentIds={ctx.managedDepartmentIds}
    />
  );
}
