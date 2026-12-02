"use client";

import React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useTranslation } from "@/lib/i18n/context";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { roleMeta } from "@/lib/labels";
import {
  LayoutDashboard,
  FolderKanban,
  KanbanSquare,
  ShieldCheck,
  Building2,
  Users,
  Inbox,
  FolderArchive,
  Calendar,
  CalendarClock,
  Package,
  Megaphone,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  FileStack,
  History,
  type LucideIcon,
} from "lucide-react";

interface AppSidebarProps {
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  visible?: boolean;
}

export function AppSidebar({
  collapsed = false,
  onToggleCollapse,
  isMobileOpen = false,
  onCloseMobile,
}: AppSidebarProps) {
  const pathname = usePathname();
  const { role, profile } = useAuth();
  const { t, dir } = useTranslation();

  const isExecutive = role === "SUPER_ADMIN" || role === "MANAGER";
  const isLeader = isExecutive || role === "COORDINATOR";

  const sections: { title: string; items: NavItem[] }[] = [
    {
      title: t("sections.general"),
      items: [{ title: t("nav.dashboard"), href: "/dashboard", icon: LayoutDashboard }],
    },
    {
      title: t("sections.work"),
      items: [
        { title: t("nav.tasks"), href: "/dashboard/tasks", icon: KanbanSquare },
        { title: t("nav.projects"), href: "/dashboard/projects", icon: FolderKanban },
        { title: t("nav.meetings"), href: "/dashboard/meetings", icon: CalendarClock },
        { title: t("nav.approvals"), href: "/dashboard/approvals", icon: ShieldCheck, visible: isLeader },
        { title: t("nav.requests"), href: "/dashboard/requests", icon: Inbox },
      ],
    },
    {
      title: t("sections.team"),
      items: [
        { title: t("nav.departments"), href: "/dashboard/departments", icon: Building2 },
        { title: t("nav.users"), href: "/dashboard/users", icon: Users },
        { title: t("nav.performance"), href: "/dashboard/performance", icon: TrendingUp },
        { title: t("nav.announcements"), href: "/dashboard/announcements", icon: Megaphone },
      ],
    },
    {
      title: t("sections.resources"),
      items: [
        { title: t("nav.documents"), href: "/dashboard/documents", icon: FileStack },
        { title: t("nav.media"), href: "/dashboard/media", icon: FolderArchive },
        { title: t("nav.calendar"), href: "/dashboard/calendar", icon: Calendar },
        { title: t("nav.equipment"), href: "/dashboard/equipment", icon: Package },
      ],
    },
    {
      title: t("sections.analytics_audit"),
      items: [
        { title: t("nav.activity"), href: "/dashboard/activity", icon: History, visible: isLeader },
        { title: t("nav.analytics"), href: "/dashboard/analytics", icon: BarChart3, visible: isExecutive },
        { title: t("nav.settings"), href: "/dashboard/settings", icon: Settings },
      ],
    },
  ];

  const meta = roleMeta(role);

  return (
    <>
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden transition-opacity"
        />
      )}

      <aside
        className={cn(
          "fixed top-0 bottom-0 z-50 flex flex-col bg-uec-bg border-r border-uec-border transition-all duration-300 select-none",
          dir === "rtl" ? "right-0 border-r-0 border-l" : "left-0",
          collapsed ? "w-20" : "w-64",
          isMobileOpen
            ? "translate-x-0"
            : dir === "rtl"
            ? "translate-x-full lg:translate-x-0"
            : "-translate-x-full lg:translate-x-0"
        )}
        aria-label="Navigation principale"
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-uec-border">
          <Link href="/dashboard" className="flex items-center gap-3 overflow-hidden group" onClick={onCloseMobile}>
            <div className="relative h-10 w-10 shrink-0 rounded-lg p-1 bg-uec-surface border border-uec-borderLight group-hover:border-uec-red/50 transition-colors">
              <Image src="/assets/uec-shield.webp" alt="UEC" fill className="object-contain p-1" priority />
            </div>
            {!collapsed && (
              <div className="flex flex-col truncate">
                <div className="flex items-center gap-1.5">
                  <span className="font-bold text-sm text-white tracking-wider">DIGITAL</span>
                  <span className="text-xs text-uec-red font-semibold uppercase">Manager</span>
                </div>
                <span className="text-[10px] text-uec-muted truncate tracking-tight">UEC — Espace Digital</span>
              </div>
            )}
          </Link>

          <button
            onClick={onToggleCollapse}
            className="hidden lg:flex p-1.5 rounded-md text-uec-muted hover:text-white hover:bg-slate-800 transition-colors"
            title={collapsed ? "Agrandir le menu" : "Réduire le menu"}
          >
            {collapsed ? (
              dir === "rtl" ? <ChevronLeft size={16} /> : <ChevronRight size={16} />
            ) : dir === "rtl" ? (
              <ChevronRight size={16} />
            ) : (
              <ChevronLeft size={16} />
            )}
          </button>
        </div>

        <div className="px-4 py-3 bg-uec-surface/70 border-b border-uec-border">
          {!collapsed ? (
            <Link
              href={profile?.id ? `/dashboard/users/${profile.id}` : "/dashboard/settings"}
              onClick={onCloseMobile}
              className="flex items-center justify-between gap-2 group"
            >
              <div className="flex flex-col truncate">
                <span className="text-xs font-semibold text-white truncate group-hover:text-uec-red transition-colors">
                  {profile?.full_name || "Chargement…"}
                </span>
                <span className="text-[11px] text-uec-muted truncate">
                  {profile?.job_title || profile?.department_name || "Équipe Digital"}
                </span>
              </div>
              {role && (
                <Badge variant={meta.variant} size="sm">
                  {meta.short}
                </Badge>
              )}
            </Link>
          ) : (
            <div className="flex justify-center">
              <span className="h-2 w-2 rounded-full bg-uec-red" title={meta.label} />
            </div>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
          {sections.map((section) => {
            const items = section.items.filter((i) => i.visible !== false);
            if (!items.length) return null;
            return (
              <div key={section.title} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 text-[10px] font-bold text-slate-500 uppercase tracking-[0.12em] mb-1.5">
                    {section.title}
                  </p>
                )}
                {items.map((item) => {
                  const active =
                    item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={onCloseMobile}
                      title={collapsed ? item.title : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-all duration-150 group relative",
                        collapsed && "justify-center px-0",
                        active
                          ? "bg-uec-red/10 text-white font-semibold"
                          : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                      )}
                    >
                      {active && (
                        <span
                          className={cn(
                            "absolute top-1.5 bottom-1.5 w-0.5 rounded-full bg-uec-red",
                            dir === "rtl" ? "right-0" : "left-0"
                          )}
                        />
                      )}
                      <Icon
                        size={18}
                        className={cn(
                          "shrink-0 transition-colors",
                          active ? "text-uec-red" : "text-slate-500 group-hover:text-slate-300"
                        )}
                      />
                      {!collapsed && <span className="truncate">{item.title}</span>}
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-4 border-t border-uec-border">
            <p className="text-[10px] text-slate-500 leading-relaxed">
              Planification · Exécution · Suivi · Évaluation
            </p>
          </div>
        )}
      </aside>
    </>
  );
}
