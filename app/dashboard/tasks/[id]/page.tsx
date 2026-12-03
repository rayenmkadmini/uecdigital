import { notFound } from "next/navigation";
import { z } from "zod";
import { requireProfile, canManageDepartment, isExecutiveRole } from "@/lib/auth/rbac";
import { getTaskDetail } from "@/lib/data/tasks";
import { getActiveDepartments, getPeople, getProjectsLite } from "@/lib/data/people";
import { TaskDetail } from "@/components/tasks/task-detail";

export const dynamic = "force-dynamic";

export default async function TaskDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ deliver?: string }>;
}) {
  const { id } = await params;
  const { deliver } = await searchParams;
  if (!z.string().uuid().safeParse(id).success) notFound();

  const ctx = await requireProfile();
  const [detail, people, departments, projects] = await Promise.all([
    getTaskDetail(id),
    getPeople(),
    getActiveDepartments(),
    getProjectsLite(),
  ]);
  if (!detail) notFound();

  const executive = isExecutiveRole(ctx.profile.role);
  return (
    <TaskDetail
      detail={detail}
      people={people}
      departments={departments}
      projects={projects}
      currentUserId={ctx.profile.id}
      canManage={canManageDepartment(ctx, detail.task.department_id)}
      isExecutive={executive}
      manageableDepartmentIds={executive ? departments.map((d) => d.id) : ctx.managedDepartmentIds}
      openDeliverable={deliver === "1"}
    />
  );
}
