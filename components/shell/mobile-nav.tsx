"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, KanbanSquare, CalendarClock, ShieldCheck, FileStack, Menu, Plus, Award } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

/**
 * Bottom tab bar for phones (hidden from lg): the 4 most used sections + the full
 * menu, and a floating "+" for leaders to create a task in one tap.
 */
export function MobileNav({ onOpenMenu }: { onOpenMenu: () => void }) {
  const pathname = usePathname();
  const { role } = useAuth();
  const { t } = useTranslation();
  const leader = role === "SUPER_ADMIN" || role === "MANAGER" || role === "COORDINATOR";

  const items = [
    { href: "/dashboard", label: t("mobileNav.home"), icon: LayoutDashboard },
    { href: "/dashboard/tasks", label: t("mobileNav.tasks"), icon: KanbanSquare },
    { href: "/dashboard/meetings", label: t("mobileNav.meetings"), icon: CalendarClock },
    leader
      ? { href: "/dashboard/approvals", label: t("mobileNav.approvals"), icon: ShieldCheck }
      : role === "STAFF"
      ? { href: "/dashboard/evaluation", label: t("mobileNav.evaluation"), icon: Award }
      : { href: "/dashboard/documents", label: t("mobileNav.documents"), icon: FileStack },
  ];

  return (
    <>
      {leader && pathname !== "/dashboard/tasks" && (
        <Link
          href="/dashboard/tasks?new=1"
          aria-label="Nouvelle tâche"
          className="lg:hidden fixed z-30 right-4 rtl:right-auto rtl:left-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] h-14 w-14 rounded-full bg-uec-red text-on-accent shadow-brand flex items-center justify-center active:scale-95 transition-transform no-print"
        >
          <Plus size={24} />
        </Link>
      )}
      <nav
        aria-label="Navigation mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-uec-surface/95 backdrop-blur-lg border-t border-uec-border pb-safe no-print"
      >
        <div className="grid grid-cols-5 h-16">
          {items.map((item) => {
            const active = item.href === "/dashboard" ? pathname === "/dashboard" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors",
                  active ? "text-uec-red" : "text-slate-500 active:text-uec-red"
                )}
              >
                {active && <span className="absolute top-0 h-[3px] w-8 rounded-b-full bg-uec-red" />}
                <span className={cn("flex h-8 w-12 items-center justify-center rounded-full transition-colors", active && "bg-uec-red/10")}>
                  <Icon size={20} />
                </span>
                <span className="truncate max-w-[4.5rem]">{item.label}</span>
              </Link>
            );
          })}
          <button
            type="button"
            onClick={onOpenMenu}
            className="flex flex-col items-center justify-center gap-1 text-[10px] font-semibold text-slate-500 active:text-uec-red"
          >
            <span className="flex h-8 w-12 items-center justify-center rounded-full">
              <Menu size={20} />
            </span>
            {t("mobileNav.menu")}
          </button>
        </div>
      </nav>
    </>
  );
}
