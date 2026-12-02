"use client";

import React, { useState } from "react";
import { AppSidebar } from "./app-sidebar";
import { AppHeader } from "./app-header";
import { MobileNav } from "./mobile-nav";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const { dir } = useTranslation();

  return (
    <div className="min-h-screen bg-uec-bg text-uec-text flex">
      {/* Sidebar */}
      <AppSidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
      />

      {/* Main Content Area */}
      <div
        className={cn(
          "flex-1 flex flex-col min-w-0 min-h-screen transition-all duration-300",
          dir === "rtl"
            ? collapsed
              ? "lg:mr-20"
              : "lg:mr-64"
            : collapsed
            ? "lg:ml-20"
            : "lg:ml-64"
        )}
      >
        {/* Header */}
        <AppHeader
          collapsed={collapsed}
          onOpenMobileMenu={() => setIsMobileOpen(true)}
        />

        {/* Page View Container */}
        <main className="flex-1 px-3.5 pt-4 sm:px-6 sm:pt-6 lg:p-8 pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8 overflow-x-hidden">
          <div className="max-w-7xl mx-auto space-y-6 lg:space-y-8 animate-fade-up">
            {children}
          </div>
        </main>

        <MobileNav onOpenMenu={() => setIsMobileOpen(true)} />

        <footer className="hidden lg:flex py-4 px-6 border-t border-uec-border text-xs text-uec-muted flex-row items-center justify-between gap-2 bg-uec-bg no-print">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-uec-red">UEC — Digital Manager</span>
            <span>•</span>
            <span className="text-slate-400">Union des Étudiants Clubistes</span>
          </div>
          <span className="text-[11px] text-slate-500">Planification · Coordination · Évaluation</span>
        </footer>
      </div>
    </div>
  );
}
