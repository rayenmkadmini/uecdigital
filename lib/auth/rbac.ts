import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isSchemaError } from "@/lib/supabase/errors";
import type { User } from "@supabase/supabase-js";

/**
 * Role model (Digital Manager specification)
 * - SUPER_ADMIN : full access (users, roles, departments, final approvals)
 * - MANAGER     : general manager — supervises every department, final approvals
 * - COORDINATOR : head of department — manages his team and assigns work
 * - MEMBER      : collaborator — consults and completes his own tasks
 * - STAFF       : staff member — receives his tasks directly from the administration,
 *                 reports progress and follows his evaluation (no department required)
 */
export type UserRole = "SUPER_ADMIN" | "MANAGER" | "COORDINATOR" | "MEMBER" | "STAFF";

export const ALL_ROLES: UserRole[] = ["SUPER_ADMIN", "MANAGER", "COORDINATOR", "MEMBER", "STAFF"];
export const EXECUTIVE_ROLES: UserRole[] = ["SUPER_ADMIN", "MANAGER"];
export const LEADERSHIP_ROLES: UserRole[] = ["SUPER_ADMIN", "MANAGER", "COORDINATOR"];

export function isExecutiveRole(role: string | null | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "MANAGER";
}

export function isLeadershipRole(role: string | null | undefined): boolean {
  return role === "SUPER_ADMIN" || role === "MANAGER" || role === "COORDINATOR";
}

export function isStaffRole(role: string | null | undefined): boolean {
  return role === "STAFF";
}

/** Roles that are evaluated (everybody except the executives). */
export function isEvaluatedRole(role: string | null | undefined): boolean {
  return Boolean(role) && !isExecutiveRole(role);
}

export interface DepartmentRef {
  id: string;
  name: string;
  code: string;
  color: string;
}

export interface AuthenticatedUserContext {
  user: User;
  profile: {
    id: string;
    full_name: string;
    email: string;
    role: UserRole;
    avatar_url: string | null;
    phone: string | null;
    bio: string | null;
    is_active: boolean;
    job_title: string | null;
    skills: string[];
    weekly_capacity_hours: number;
  };
  /** Primary department: the one he leads (heads) or his first membership. */
  department: DepartmentRef | null;
  /** Every department he belongs to or leads. */
  departments: DepartmentRef[];
  /** Departments he is head of (empty for collaborators). */
  managedDepartmentIds: string[];
}

export class AuthorizationError extends Error {
  constructor(message: string, public statusCode: number = 403) {
    super(message);
    this.name = "AuthorizationError";
  }
}

/** True when the user may manage (assign, validate, evaluate) inside a department. */
export function canManageDepartment(ctx: AuthenticatedUserContext, departmentId: string | null | undefined): boolean {
  if (isExecutiveRole(ctx.profile.role)) return true;
  if (!departmentId) return false;
  return ctx.managedDepartmentIds.includes(departmentId);
}

/**
 * Retrieves the currently authenticated Supabase user on the server.
 * Returns null if the session is absent or invalid.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;
  return user;
});

interface RawProfile {
  id: string;
  full_name: string | null;
  role: string;
  avatar_url: string | null;
  phone: string | null;
  bio: string | null;
  is_active: boolean;
  job_title: string | null;
  skills: string[] | null;
  weekly_capacity_hours: number | null;
}

interface RawDept {
  id: string;
  name: string;
  code: string;
  color: string;
  is_active: boolean;
}

/**
 * Resolves the authenticated user, his trusted database profile and departments.
 * Never trusts user_metadata or client-supplied claims. Cached per request.
 */
export const getCurrentProfile = cache(async (): Promise<AuthenticatedUserContext | null> => {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();

  const [{ data: dbProfile, error: profileErr }, { data: memberships }, { data: led }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, role, avatar_url, phone, bio, is_active, job_title, skills, weekly_capacity_hours")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("department_members")
      .select("department_id, joined_at, departments(id, name, code, color, is_active)")
      .eq("user_id", user.id)
      .order("joined_at", { ascending: true }),
    supabase
      .from("departments")
      .select("id, name, code, color, is_active")
      .eq("coordinator_id", user.id)
      .eq("is_active", true),
  ]);

  // Application deployed before its database migration: explain instead of failing.
  if (isSchemaError(profileErr)) redirect("/maintenance");
  if (profileErr || !dbProfile) return null;
  const rawProfile = dbProfile as unknown as RawProfile;
  if (!rawProfile.is_active) return null;

  const ledDepartments = ((led as unknown as RawDept[]) || []).filter((d) => d.is_active);
  const memberDepartments = (
    (memberships as unknown as { departments: RawDept | null }[]) || []
  )
    .map((m) => m.departments)
    .filter((d): d is RawDept => Boolean(d && d.is_active));

  const byId = new Map<string, DepartmentRef>();
  for (const d of [...ledDepartments, ...memberDepartments]) {
    if (!byId.has(d.id)) byId.set(d.id, { id: d.id, name: d.name, code: d.code, color: d.color });
  }
  const departments = Array.from(byId.values());

  return {
    user,
    profile: {
      id: rawProfile.id,
      full_name: rawProfile.full_name || user.email?.split("@")[0] || "Membre",
      email: user.email || "",
      role: (ALL_ROLES as string[]).includes(rawProfile.role) ? (rawProfile.role as UserRole) : "MEMBER",
      avatar_url: rawProfile.avatar_url,
      phone: rawProfile.phone,
      bio: rawProfile.bio,
      is_active: rawProfile.is_active,
      job_title: rawProfile.job_title,
      skills: rawProfile.skills || [],
      weekly_capacity_hours: rawProfile.weekly_capacity_hours || 35,
    },
    department: departments[0] || null,
    departments,
    managedDepartmentIds: ledDepartments.map((d) => d.id),
  };
});

/** Server Component Guard: requires an authenticated user. */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Server Component Guard: requires an authenticated user with an active profile. */
export async function requireProfile(): Promise<AuthenticatedUserContext> {
  const context = await getCurrentProfile();
  if (!context) {
    // Signed in but no usable profile (deactivated / missing): end the session,
    // otherwise /login would bounce back to /dashboard forever.
    const user = await getCurrentUser();
    redirect(user ? "/auth/signout?reason=account_inactive" : "/login");
  }
  return context;
}

/** Server Component Guard: requires one of the allowed roles. */
export async function requireRole(allowedRoles: UserRole[]): Promise<AuthenticatedUserContext> {
  const context = await requireProfile();
  if (!allowedRoles.includes(context.profile.role)) {
    redirect("/dashboard?error=access_denied");
  }
  return context;
}

/** Server Component Guard: Super Admin only (users, roles, departments, equipment). */
export async function requireSuperAdmin(): Promise<AuthenticatedUserContext> {
  const context = await requireProfile();
  if (context.profile.role !== "SUPER_ADMIN") {
    redirect("/dashboard?error=super_admin_required");
  }
  return context;
}

/** Server Component Guard: Super Admin or General Manager. */
export async function requireExecutive(): Promise<AuthenticatedUserContext> {
  return requireRole(EXECUTIVE_ROLES);
}

/** Server Component Guard: head of department (optionally of a given department) or executive. */
export async function requireCoordinator(departmentId?: string): Promise<AuthenticatedUserContext> {
  const context = await requireProfile();
  if (isExecutiveRole(context.profile.role)) return context;
  if (context.profile.role !== "COORDINATOR" || context.managedDepartmentIds.length === 0) {
    redirect("/dashboard?error=coordinator_required");
  }
  if (departmentId && !context.managedDepartmentIds.includes(departmentId)) {
    redirect("/dashboard?error=department_mismatch");
  }
  return context;
}

/** Server Action Guard: Super Admin only. Throws instead of redirecting. */
export async function assertActionSuperAdmin(): Promise<AuthenticatedUserContext> {
  const context = await getCurrentProfile();
  if (!context) throw new AuthorizationError("UNAUTHORIZED: Session manquante ou invalide", 401);
  if (context.profile.role !== "SUPER_ADMIN") {
    throw new AuthorizationError("FORBIDDEN: Action réservée exclusivement au Super Administrateur", 403);
  }
  return context;
}

/** Server Action Guard: role-restricted mutations. */
export async function assertActionRole(allowedRoles: UserRole[]): Promise<AuthenticatedUserContext> {
  const context = await getCurrentProfile();
  if (!context) throw new AuthorizationError("UNAUTHORIZED: Session manquante ou invalide", 401);
  if (!allowedRoles.includes(context.profile.role)) {
    throw new AuthorizationError(`FORBIDDEN: Rôle requis: ${allowedRoles.join(" ou ")}`, 403);
  }
  return context;
}

/** Server Action Guard: any authenticated active user. */
export async function assertActionProfile(): Promise<AuthenticatedUserContext> {
  const context = await getCurrentProfile();
  if (!context) throw new AuthorizationError("UNAUTHORIZED: Session manquante ou invalide", 401);
  return context;
}
