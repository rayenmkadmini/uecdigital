import { notFound } from "next/navigation";
import { z } from "zod";
import { requireProfile, canManageDepartment, isExecutiveRole } from "@/lib/auth/rbac";
import { getMeetingDetail } from "@/lib/data/meetings";
import { getActiveDepartments, getPeople } from "@/lib/data/people";
import { MeetingDetail } from "@/components/meetings/meeting-detail";

export const dynamic = "force-dynamic";

export default async function MeetingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const ctx = await requireProfile();
  const [detail, people, departments] = await Promise.all([
    getMeetingDetail(id, ctx.profile.id),
    getPeople(),
    getActiveDepartments(),
  ]);
  if (!detail) notFound();

  const executive = isExecutiveRole(ctx.profile.role);
  const canManage = executive || Boolean(detail.meeting.department_id && canManageDepartment(ctx, detail.meeting.department_id));
  return (
    <MeetingDetail
      detail={detail}
      people={people}
      departments={departments}
      currentUserId={ctx.profile.id}
      canManage={canManage}
      allowedDepartmentIds={executive ? departments.map((d) => d.id) : ctx.managedDepartmentIds}
      isExecutive={executive}
    />
  );
}
