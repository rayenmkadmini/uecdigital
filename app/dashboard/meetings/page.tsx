import { Suspense } from "react";
import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import { getMeetings, getPendingDecisions } from "@/lib/data/meetings";
import { getActiveDepartments, getPeople } from "@/lib/data/people";
import { MeetingsWorkspace } from "@/components/meetings/meetings-workspace";

export const dynamic = "force-dynamic";

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const ctx = await requireProfile();
  const { month: monthParam } = await searchParams;
  const now = new Date();
  const month = /^\d{4}-\d{2}$/.test(monthParam || "")
    ? (monthParam as string)
    : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = month.split("-").map(Number);
  const from = new Date(y, m - 1, 1);
  from.setDate(from.getDate() - 7);
  const to = new Date(y, m, 1);
  to.setDate(to.getDate() + 14);
  const upcomingTo = new Date(now);
  upcomingTo.setDate(upcomingTo.getDate() + 30);
  const historyFrom = new Date(now);
  historyFrom.setDate(historyFrom.getDate() - 90);

  const [meetings, upcomingRaw, historyRaw, pendingDecisions, departments, people] = await Promise.all([
    getMeetings({ from: from.toISOString(), to: to.toISOString(), userId: ctx.profile.id }),
    getMeetings({ from: now.toISOString(), to: upcomingTo.toISOString(), userId: ctx.profile.id }),
    getMeetings({ from: historyFrom.toISOString(), to: now.toISOString(), userId: ctx.profile.id }),
    getPendingDecisions(30),
    getActiveDepartments(),
    getPeople(),
  ]);

  const executive = isExecutiveRole(ctx.profile.role);
  const allowed = executive ? departments.map((d) => d.id) : ctx.managedDepartmentIds;

  return (
    <Suspense>
      <MeetingsWorkspace
        month={month}
        meetings={meetings}
        upcoming={upcomingRaw.filter((mt) => mt.status !== "CANCELLED")}
        history={historyRaw.slice().reverse()}
        pendingDecisions={pendingDecisions}
        departments={departments}
        people={people}
        canCreate={allowed.length > 0}
        allowedDepartmentIds={allowed}
        isExecutive={executive}
      />
    </Suspense>
  );
}
