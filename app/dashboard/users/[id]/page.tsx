import { notFound } from "next/navigation";
import { z } from "zod";
import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import { getActivity, getProfileDetail } from "@/lib/data/people";
import { getEvaluations, getPerformanceTrend, getTeamPerformance, getWorkload } from "@/lib/data/performance";
import { getTasks } from "@/lib/data/tasks";
import { periodRange } from "@/lib/labels";
import { ProfileView } from "@/components/members/profile-view";

export const dynamic = "force-dynamic";

const avg = (vals: (number | null)[]) => {
  const v = vals.filter((x): x is number => x !== null);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : 0;
};

export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab } = await searchParams;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const ctx = await requireProfile();
  const person = await getProfileDetail(id);
  if (!person) notFound();

  const range = periodRange("quarter");
  const [team, trend, workload, tasks, activity, evaluations] = await Promise.all([
    getTeamPerformance(range.start, range.end),
    getPerformanceTrend(10, null, id),
    getWorkload(),
    getTasks({ assigneeId: id }),
    getActivity({ actorId: id, limit: 60 }),
    getEvaluations({ userId: id, limit: 24 }),
  ]);

  const performance = team.find((m) => m.user_id === id) ?? null;
  const peers = team.filter((m) => m.user_id !== id && m.score !== null);
  const executive = isExecutiveRole(ctx.profile.role);
  const isHeadOf = person.departments.some((d) => ctx.managedDepartmentIds.includes(d.id));
  const isSelf = ctx.profile.id === id;

  return (
    <ProfileView
      person={person}
      performance={performance}
      teamAverage={
        peers.length >= 2
          ? {
              productivity: avg(peers.map((m) => m.productivity_score)),
              on_time: avg(peers.map((m) => m.on_time_rate)),
              quality: avg(peers.map((m) => m.first_pass_rate)),
              completion: avg(peers.map((m) => m.completion_rate)),
              attendance: avg(peers.map((m) => m.attendance_rate)),
            }
          : null
      }
      trend={trend}
      workload={workload.find((w) => w.user_id === id) ?? null}
      tasks={tasks}
      activity={activity.rows}
      evaluations={evaluations}
      isSelf={isSelf}
      canSeeMetrics={Boolean(performance)}
      canManage={executive || isHeadOf}
      canEvaluate={!isSelf && (executive || isHeadOf) && person.role !== "SUPER_ADMIN"}
      initialTab={(["overview", "tasks", "activity", "evaluations"].includes(tab || "") ? tab : "overview") as "overview" | "tasks" | "activity" | "evaluations"}
    />
  );
}
