import { redirect } from "next/navigation";
import { requireProfile, isExecutiveRole } from "@/lib/auth/rbac";
import { getMyEvaluation } from "@/lib/data/evaluation";
import { roleMeta } from "@/lib/labels";
import { MyEvaluationView } from "@/components/performance/my-evaluation-view";

export const dynamic = "force-dynamic";

export const metadata = { title: "Mon évaluation" };

/** Personal evaluation status — every evaluated role (staff, collaborators, heads). */
export default async function MyEvaluationPage() {
  const ctx = await requireProfile();
  // The executives are not evaluated: their place is the team performance board
  if (isExecutiveRole(ctx.profile.role)) redirect("/dashboard/performance");

  const data = await getMyEvaluation(ctx.profile.id);
  return <MyEvaluationView data={data} roleLabel={ctx.profile.job_title || roleMeta(ctx.profile.role).label} />;
}
