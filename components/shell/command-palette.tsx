"use client";

import React, { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslation } from "@/lib/i18n/context";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";
import { globalSearchAction, type SearchResult } from "@/app/actions/search";
import {
  Search,
  X,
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
  CornerDownLeft,
  TrendingUp,
  Award,
  FileStack,
  History,
  CheckSquare,
  FileText,
  UserCircle2,
  Loader2,
  type LucideIcon,
} from "lucide-react";

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
}

interface Entry {
  id: string;
  title: string;
  subtitle?: string | null;
  href: string;
  icon: LucideIcon;
  group: string;
}

const KIND_META: Record<SearchResult["kind"], { label: string; icon: LucideIcon }> = {
  task: { label: "Tâches", icon: CheckSquare },
  project: { label: "Projets", icon: FolderKanban },
  meeting: { label: "Réunions", icon: CalendarClock },
  document: { label: "Documents", icon: FileText },
  member: { label: "Membres", icon: UserCircle2 },
  announcement: { label: "Annonces", icon: Megaphone },
};

export function CommandPalette({ isOpen, onClose }: CommandPaletteProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const { role } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [selected, setSelected] = useState(0);
  const [isSearching, startSearch] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const isExecutive = role === "SUPER_ADMIN" || role === "MANAGER";
  const isLeader = isExecutive || role === "COORDINATOR";

  const pages: Entry[] = useMemo(() => {
    const all: (Entry & { visible?: boolean; keywords: string })[] = [
      { id: "p-dash", title: t("nav.dashboard"), href: "/dashboard", icon: LayoutDashboard, group: "Navigation", keywords: "accueil kpi tableau bord" },
      { id: "p-tasks", title: t("nav.tasks"), href: "/dashboard/tasks", icon: KanbanSquare, group: "Navigation", keywords: "taches kanban missions" },
      { id: "p-new", title: "Créer une tâche", href: "/dashboard/tasks?new=1", icon: CheckSquare, group: "Actions rapides", keywords: "nouvelle tache creer", visible: isLeader },
      { id: "p-projects", title: t("nav.projects"), href: "/dashboard/projects", icon: FolderKanban, group: "Navigation", keywords: "projets" },
      { id: "p-meetings", title: t("nav.meetings"), href: "/dashboard/meetings", icon: CalendarClock, group: "Navigation", keywords: "reunions calendrier pv decisions" },
      { id: "p-new-meeting", title: "Planifier une réunion", href: "/dashboard/meetings?new=1", icon: CalendarClock, group: "Actions rapides", keywords: "nouvelle reunion", visible: isLeader },
      { id: "p-approvals", title: t("nav.approvals"), href: "/dashboard/approvals", icon: ShieldCheck, group: "Navigation", keywords: "validation approbation", visible: isExecutive },
      { id: "p-requests", title: t("nav.requests"), href: "/dashboard/requests", icon: Inbox, group: "Navigation", keywords: "demandes" },
      { id: "p-depts", title: t("nav.departments"), href: "/dashboard/departments", icon: Building2, group: "Navigation", keywords: "departements poles redaction design media" },
      { id: "p-users", title: t("nav.users"), href: "/dashboard/users", icon: Users, group: "Navigation", keywords: "equipe membres profils" },
      { id: "p-perf", title: t("nav.performance"), href: "/dashboard/performance", icon: TrendingUp, group: "Navigation", keywords: "performances evaluations statistiques", visible: role !== "STAFF" },
      { id: "p-eval", title: t("nav.evaluation"), href: "/dashboard/evaluation", icon: Award, group: "Navigation", keywords: "mon evaluation score note avis responsable", visible: Boolean(role) && !isExecutive },
      { id: "p-ann", title: t("nav.announcements"), href: "/dashboard/announcements", icon: Megaphone, group: "Navigation", keywords: "annonces" },
      { id: "p-docs", title: t("nav.documents"), href: "/dashboard/documents", icon: FileStack, group: "Navigation", keywords: "documents fichiers drive partage" },
      { id: "p-media", title: t("nav.media"), href: "/dashboard/media", icon: FolderArchive, group: "Navigation", keywords: "media photos videos" },
      { id: "p-cal", title: t("nav.calendar"), href: "/dashboard/calendar", icon: Calendar, group: "Navigation", keywords: "calendrier editorial publications" },
      { id: "p-equip", title: t("nav.equipment"), href: "/dashboard/equipment", icon: Package, group: "Navigation", keywords: "materiel prets" },
      { id: "p-activity", title: t("nav.activity"), href: "/dashboard/activity", icon: History, group: "Navigation", keywords: "journal historique audit", visible: isLeader },
      { id: "p-analytics", title: t("nav.analytics"), href: "/dashboard/analytics", icon: BarChart3, group: "Navigation", keywords: "rapports", visible: isExecutive },
      { id: "p-settings", title: t("nav.settings"), href: "/dashboard/settings", icon: Settings, group: "Navigation", keywords: "parametres profil theme" },
    ];
    const q = query.trim().toLowerCase();
    return all
      .filter((e) => e.visible !== false)
      .filter((e) => !q || e.title.toLowerCase().includes(q) || e.keywords.includes(q))
      .map(({ keywords: _k, visible: _v, ...e }) => e);
  }, [query, t, isExecutive, isLeader, role]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setResults([]);
    setSelected(0);
    const id = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(id);
  }, [isOpen]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const id = window.setTimeout(() => {
      startSearch(async () => {
        const res = await globalSearchAction(q);
        setResults(res.success && res.data ? res.data : []);
        setSelected(0);
      });
    }, 220);
    return () => window.clearTimeout(id);
  }, [query]);

  const entries: Entry[] = useMemo(() => {
    const found: Entry[] = results.map((r) => ({
      id: `${r.kind}-${r.id}`,
      title: r.title,
      subtitle: r.subtitle,
      href: r.url,
      icon: KIND_META[r.kind]?.icon ?? Search,
      group: KIND_META[r.kind]?.label ?? "Résultats",
    }));
    return [...found, ...pages];
  }, [results, pages]);

  const go = (e: Entry) => {
    onClose();
    router.push(e.href);
  };

  const onKeyDown = (ev: React.KeyboardEvent) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      setSelected((s) => Math.min(entries.length - 1, s + 1));
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      setSelected((s) => Math.max(0, s - 1));
    } else if (ev.key === "Enter" && entries[selected]) {
      ev.preventDefault();
      go(entries[selected]);
    } else if (ev.key === "Escape") {
      onClose();
    }
  };

  if (!isOpen) return null;

  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center pt-[10vh] px-4" role="dialog" aria-modal="true" aria-label="Recherche globale">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-2xl bg-uec-surface border border-uec-border rounded-2xl shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 border-b border-uec-border">
          {isSearching ? <Loader2 size={18} className="text-uec-red animate-spin" /> : <Search size={18} className="text-uec-red" />}
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Rechercher une tâche, une réunion, un document, un membre…"
            className="flex-1 bg-transparent py-4 text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-white" aria-label="Fermer">
            <X size={16} />
          </button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-2">
          {entries.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-400">Aucun résultat pour « {query} »</p>
          ) : (
            entries.map((e, i) => {
              const header = e.group !== lastGroup ? e.group : null;
              lastGroup = e.group;
              const Icon = e.icon;
              return (
                <React.Fragment key={e.id}>
                  {header && <p className="px-3 pt-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">{header}</p>}
                  <button
                    onMouseEnter={() => setSelected(i)}
                    onClick={() => go(e)}
                    className={cn(
                      "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left rtl:text-right transition-colors",
                      i === selected ? "bg-uec-red/10 text-white" : "text-slate-300 hover:bg-white/5"
                    )}
                  >
                    <Icon size={16} className={i === selected ? "text-uec-red" : "text-slate-500"} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm truncate">{e.title}</span>
                      {e.subtitle && <span className="block text-[11px] text-slate-500 truncate">{e.subtitle}</span>}
                    </span>
                    {i === selected && <CornerDownLeft size={14} className="text-slate-500" />}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
        <div className="px-4 py-2 border-t border-uec-border text-[10px] text-slate-500 flex gap-4">
          <span>↑↓ naviguer</span>
          <span>↵ ouvrir</span>
          <span>Échap fermer</span>
        </div>
      </div>
    </div>
  );
}
