import { Suspense } from "react";
import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import { getTasks } from "@/lib/data/tasks";
import { getActiveDepartments, getPeople, getProjectsLite } from "@/lib/data/people";
import { TasksWorkspace } from "@/components/tasks/tasks-workspace";

export const dynamic = "force-dynamic";

export default async function TasksPage() {
  const ctx = await requireProfile();
  const [tasks, departments, projects, people] = await Promise.all([
    getTasks(),
    getActiveDepartments(),
    getProjectsLite(),
    getPeople(),
  ]);

  const manageable = isExecutiveRole(ctx.profile.role) ? departments.map((d) => d.id) : ctx.managedDepartmentIds;

  return (
    <Suspense>
      <TasksWorkspace
        tasks={tasks}
        departments={departments}
        projects={projects}
        people={people}
        currentUserId={ctx.profile.id}
        canCreate={manageable.length > 0}
        manageableDepartmentIds={manageable}
      />
    </Suspense>
  );
}
