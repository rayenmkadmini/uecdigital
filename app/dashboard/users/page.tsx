import { requireProfile } from "@/lib/auth/rbac";
import { getMembers } from "@/lib/data/members";
import { getDepartments } from "@/lib/data/departments";
import { MembersView } from "@/components/members/members-view";

export const dynamic = "force-dynamic";

export default async function UsersPage() {
  // Team directory is visible to everyone; role / status management stays Super Admin only
  // (enforced again in the server actions and by the database trigger).
  const { profile } = await requireProfile();
  const [members, departments] = await Promise.all([getMembers(), getDepartments()]);
  const activeDepartments = departments.filter((d) => d.is_active);

  return (
    <MembersView
      members={profile.role === "SUPER_ADMIN" ? members : members.filter((m) => m.is_active)}
      departments={activeDepartments}
      currentUserRole={profile.role}
    />
  );
}
