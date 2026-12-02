import { requireProfile } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { isDriveConfigured } from "@/lib/google/drive";
import { SettingsView } from "@/components/settings/settings-view";

export const dynamic = "force-dynamic";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ drive?: string }> }) {
  const ctx = await requireProfile();
  const { drive } = await searchParams;
  const supabase = await createClient();
  const [{ data: prefs }, { data: conn }] = await Promise.all([
    supabase.from("user_preferences").select("email_notifications, push_notifications, theme, language").eq("user_id", ctx.user.id).maybeSingle(),
    supabase.from("google_drive_connections").select("google_email").eq("user_id", ctx.user.id).maybeSingle(),
  ]);

  return (
    <SettingsView
      initial={{
        id: ctx.profile.id,
        full_name: ctx.profile.full_name,
        email: ctx.profile.email,
        role: ctx.profile.role,
        job_title: ctx.profile.job_title,
        phone: ctx.profile.phone,
        bio: ctx.profile.bio,
        skills: ctx.profile.skills,
        avatar_url: ctx.profile.avatar_url,
        department: ctx.department?.name ?? null,
        capacity: ctx.profile.weekly_capacity_hours,
      }}
      preferences={{
        email_notifications: prefs?.email_notifications ?? true,
        push_notifications: prefs?.push_notifications ?? true,
        theme: prefs?.theme ?? "dark",
        language: prefs?.language ?? "fr",
      }}
      drive={{ configured: isDriveConfigured(), connected: Boolean(conn), email: conn?.google_email ?? null }}
      driveFlash={drive ?? null}
    />
  );
}
