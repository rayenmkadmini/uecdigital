"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { hasPublicEnv } from "@/lib/env";
import type { User } from "@supabase/supabase-js";
import type { UserRole } from "@/lib/auth/rbac";

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  avatar_url?: string | null;
  role: UserRole;
  phone?: string | null;
  bio?: string | null;
  is_active: boolean;
  department_id?: string | null;
  department_name?: string | null;
  department_code?: string | null;
  job_title?: string | null;
  skills?: string[];
  managed_department_ids?: string[];
}

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  role: UserRole | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // null when Supabase is not configured: the app then only shows the maintenance page.
  const [supabase] = useState(() => (hasPublicEnv() ? createClient() : null));
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [role, setRole] = useState<UserRole | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchProfile = useCallback(async (userId: string, userEmail: string): Promise<UserProfile | null> => {
    if (!supabase) return null;
    try {
      const [{ data: dbProfile, error: profileErr }, { data: memberships }, { data: led }] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, full_name, role, avatar_url, phone, bio, is_active, job_title, skills")
          .eq("id", userId)
          .maybeSingle(),
        supabase
          .from("department_members")
          .select("department_id, joined_at, departments(id, name, code, is_active)")
          .eq("user_id", userId)
          .order("joined_at", { ascending: true }),
        supabase
          .from("departments")
          .select("id, name, code, is_active")
          .eq("coordinator_id", userId)
          .eq("is_active", true),
      ]);

      if (profileErr || !dbProfile || !dbProfile.is_active) {
        return null;
      }

      type DeptLite = { id: string; name: string; code: string; is_active: boolean };
      const ledDepts = ((led as DeptLite[] | null) || []).filter((d) => d.is_active);
      const memberDepts = ((memberships as unknown as { departments: DeptLite | null }[] | null) || [])
        .map((m) => m.departments)
        .filter((d): d is DeptLite => Boolean(d && d.is_active));
      const primary = ledDepts[0] || memberDepts[0] || null;

      const loadedProfile: UserProfile = {
        id: dbProfile.id,
        email: userEmail,
        full_name: dbProfile.full_name || userEmail.split("@")[0],
        avatar_url: dbProfile.avatar_url,
        role: dbProfile.role as UserRole,
        phone: dbProfile.phone,
        bio: dbProfile.bio || null,
        is_active: dbProfile.is_active,
        job_title: dbProfile.job_title,
        skills: dbProfile.skills || [],
        department_id: primary?.id ?? null,
        department_name: primary?.name ?? null,
        department_code: primary?.code ?? null,
        managed_department_ids: ledDepts.map((d) => d.id),
      };

      return loadedProfile;
    } catch (err) {
      console.error("Error fetching trusted profile:", err);
      return null;
    }
  }, [supabase]);

  const loadSession = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const { data: { session } } = await supabase.auth.getSession();

      if (session?.user) {
        setUser(session.user);
        const userProfile = await fetchProfile(session.user.id, session.user.email || "");
        if (userProfile) {
          setProfile(userProfile);
          setRole(userProfile.role);
        } else {
          // User exists in Auth but profile not ready
          setUser(session.user);
          setProfile(null);
          setRole(null);
        }
      } else {
        // STRICT SECURITY: Unauthenticated users have NULL identity.
        // No client-side demo role or arbitrary cookie is ever trusted.
        setUser(null);
        setProfile(null);
        setRole(null);
      }
    } catch (err) {
      console.error("Error loading auth session:", err);
      setUser(null);
      setProfile(null);
      setRole(null);
    } finally {
      setLoading(false);
    }
  }, [supabase, fetchProfile]);

  useEffect(() => {
    loadSession();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, session) => {
      if (session?.user) {
        setUser(session.user);
        const p = await fetchProfile(session.user.id, session.user.email || "");
        if (p) {
          setProfile(p);
          setRole(p.role);
        } else {
          setProfile(null);
          setRole(null);
        }
      } else {
        setUser(null);
        setProfile(null);
        setRole(null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [supabase, loadSession, fetchProfile]);

  const signOut = async () => {
    try {
      await supabase?.auth.signOut();
    } finally {
      setUser(null);
      setProfile(null);
      setRole(null);
      if (typeof window !== "undefined") {
        window.location.href = "/login";
      }
    }
  };

  const refreshProfile = async () => {
    if (user) {
      const p = await fetchProfile(user.id, user.email || "");
      if (p) {
        setProfile(p);
        setRole(p.role);
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        role,
        loading,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
