"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useTranslation, type Locale } from "@/lib/i18n/context";
import { useTheme } from "@/lib/theme/theme-context";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { CommandPalette } from "@/components/shell/command-palette";
import { createClient } from "@/lib/supabase/client";
import { roleMeta, relativeTime } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { InstallAppButton } from "@/components/pwa/install-button";
import {
  markNotificationAsReadAction,
  markAllNotificationsAsReadAction,
  deleteNotificationAction,
  clearAllNotificationsAction,
  runDeadlineScanAction,
} from "@/app/actions/notifications";
import {
  Menu,
  Bell,
  Search,
  Globe,
  LogOut,
  User as UserIcon,
  ChevronDown,
  Shield,
  Command,
  Check,
  Trash2,
  Sun,
  Moon,
  Settings,
  AlarmClock,
  AtSign,
  MessageSquare,
  CheckCircle2,
  XCircle,
  CalendarClock,
  Megaphone,
  FileText,
  Star,
  Inbox,
} from "lucide-react";

interface AppHeaderProps {
  onOpenMobileMenu: () => void;
  collapsed?: boolean;
}

interface NotificationRow {
  id: string;
  title: string;
  message: string;
  type: string;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: "dashboard",
  tasks: "tasks",
  projects: "projects",
  meetings: "meetings",
  approvals: "approvals",
  requests: "requests",
  departments: "departments",
  users: "users",
  performance: "performance",
  announcements: "announcements",
  documents: "documents",
  media: "media",
  calendar: "calendar",
  equipment: "equipment",
  activity: "activity",
  analytics: "analytics",
  settings: "settings",
};

function notificationIcon(type: string) {
  switch (type) {
    case "DEADLINE_SOON":
    case "OVERDUE":
      return { Icon: AlarmClock, cls: "text-amber-400 bg-amber-500/10" };
    case "MENTION":
      return { Icon: AtSign, cls: "text-sky-400 bg-sky-500/10" };
    case "COMMENT":
      return { Icon: MessageSquare, cls: "text-indigo-400 bg-indigo-500/10" };
    case "TASK_VALIDATED":
      return { Icon: CheckCircle2, cls: "text-emerald-400 bg-emerald-500/10" };
    case "TASK_REJECTED":
    case "TASK_REVISION":
      return { Icon: XCircle, cls: "text-rose-400 bg-rose-500/10" };
    case "MEETING":
    case "DECISION":
    case "DECISION_LATE":
      return { Icon: CalendarClock, cls: "text-violet-400 bg-violet-500/10" };
    case "ANNOUNCEMENT":
      return { Icon: Megaphone, cls: "text-uec-red bg-uec-red/10" };
    case "DOCUMENT":
      return { Icon: FileText, cls: "text-cyan-400 bg-cyan-500/10" };
    case "EVALUATION":
      return { Icon: Star, cls: "text-amber-400 bg-amber-500/10" };
    case "VALIDATION_REQUEST":
      return { Icon: Shield, cls: "text-orange-400 bg-orange-500/10" };
    default:
      return { Icon: Bell, cls: "text-slate-400 bg-slate-500/10" };
  }
}

export function AppHeader({ onOpenMobileMenu }: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { profile, role, signOut } = useAuth();
  const { locale, setLocale, t, dir } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [openMenu, setOpenMenu] = useState<null | "lang" | "user" | "notif">(null);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((p) => !p);
      }
      if (e.key === "Escape") setOpenMenu(null);
    };
    const onClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) setOpenMenu(null);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, []);

  const fetchNotifications = useCallback(async () => {
    const supabase = createClient();
    const [{ data }, { count }] = await Promise.all([
      supabase
        .from("notifications")
        .select("id, title, message, type, link, is_read, created_at")
        .order("created_at", { ascending: false })
        .limit(20),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false),
    ]);
    if (data) setNotifications(data);
    setUnreadCount(count ?? 0);
  }, []);

  // Initial load + deadline scan (throttled server-side) + realtime + polling fallback
  useEffect(() => {
    if (!profile?.id) return;
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      try {
        if (!sessionStorage.getItem("uec_deadline_scan")) {
          sessionStorage.setItem("uec_deadline_scan", "1");
          await runDeadlineScanAction();
        }
      } catch {
        /* ignore */
      }
      if (!cancelled) await fetchNotifications();
    })();

    const channel = supabase
      .channel(`notifications-${profile.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${profile.id}` },
        () => fetchNotifications()
      )
      .subscribe();
    const interval = window.setInterval(fetchNotifications, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [profile?.id, fetchNotifications]);

  const openNotification = async (n: NotificationRow) => {
    if (!n.is_read) {
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
      markNotificationAsReadAction(n.id);
    }
    setOpenMenu(null);
    if (n.link) router.push(n.link);
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsAsReadAction();
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    setUnreadCount(0);
  };

  const handleDelete = async (id: string) => {
    const target = notifications.find((n) => n.id === id);
    await deleteNotificationAction(id);
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    if (target && !target.is_read) setUnreadCount((c) => Math.max(0, c - 1));
  };

  const handleClearAll = async () => {
    await clearAllNotificationsAction();
    setNotifications([]);
    setUnreadCount(0);
  };

  const segments = pathname.split("/").filter(Boolean);
  const crumbs = segments.slice(1).map((seg, i) => {
    const key = SEGMENT_LABELS[seg];
    const isId = /^[0-9a-f-]{20,}$/i.test(seg);
    return {
      label: key ? t(`nav.${key}`) : isId ? "Détail" : seg,
      href: "/" + segments.slice(0, i + 2).join("/"),
    };
  });

  const languages: { code: Locale; label: string; flag: string }[] = [
    { code: "fr", label: "Français", flag: "🇫🇷" },
    { code: "ar", label: "العربية", flag: "🇹🇳" },
    { code: "en", label: "English", flag: "🇬🇧" },
  ];
  const meta = roleMeta(role);
  const iconBtn =
    "relative h-9 w-9 flex items-center justify-center text-slate-400 hover:text-uec-red hover:bg-uec-red/5 rounded-lg border border-uec-border transition-all";
  const panel = cn(
    "absolute top-full mt-2 bg-uec-surface border border-uec-border rounded-2xl shadow-2xl shadow-black/40 z-50",
    dir === "rtl" ? "left-0" : "right-0"
  );

  return (
    <>
      <header
        ref={headerRef}
        className="h-16 box-content pt-safe bg-uec-surface/90 backdrop-blur-md border-b border-uec-border px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sticky top-0 z-30"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/dashboard" className="lg:hidden relative h-9 w-9 shrink-0" aria-label="Accueil">
            <Image src="/brand/uec-logo.webp" alt="UEC" fill sizes="36px" className="object-contain" />
          </Link>
          <button onClick={onOpenMobileMenu} className={cn(iconBtn, "hidden md:flex lg:hidden")} aria-label="Ouvrir le menu">
            <Menu size={18} />
          </button>
          <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-xs lg:text-sm min-w-0">
            <Link href="/dashboard" className={cn("text-slate-400 hover:text-white font-semibold shrink-0", crumbs.length > 0 && "hidden sm:inline")}>
              {t("nav.dashboard")}
            </Link>
            {crumbs.map((c, i) => (
              <React.Fragment key={c.href}>
                <span className={cn("text-slate-600", i === 0 && "hidden sm:inline", i < crumbs.length - 1 && "hidden sm:inline")}>/</span>
                {i === crumbs.length - 1 ? (
                  <span className="font-bold text-white truncate">{c.label}</span>
                ) : (
                  <Link href={c.href} className="hidden sm:inline text-slate-400 hover:text-white truncate">
                    {c.label}
                  </Link>
                )}
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsCommandPaletteOpen(true)}
            className="hidden md:flex items-center justify-between gap-3 bg-uec-surface hover:bg-uec-elevated text-xs text-slate-400 hover:text-white rounded-lg px-3 py-2 border border-uec-border hover:border-uec-red/40 transition-all w-48 lg:w-64 group"
            aria-label="Recherche globale"
          >
            <span className="flex items-center gap-2 truncate">
              <Search size={14} className="text-uec-red group-hover:text-uec-red shrink-0" />
              <span className="truncate">Rechercher tâches, réunions, docs…</span>
            </span>
            <kbd className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-mono text-slate-400 bg-white/5 border border-white/10 px-1.5 py-0.5 rounded">
              <Command size={10} />K
            </kbd>
          </button>
          <button type="button" onClick={() => setIsCommandPaletteOpen(true)} className={cn(iconBtn, "md:hidden")} aria-label="Rechercher">
            <Search size={16} />
          </button>

          <InstallAppButton variant="header" />

          <button
            type="button"
            onClick={toggleTheme}
            className={iconBtn}
            aria-label={resolvedTheme === "dark" ? t("theme.light") : t("theme.dark")}
            title={resolvedTheme === "dark" ? t("theme.light") : t("theme.dark")}
          >
            {resolvedTheme === "dark" ? <Sun size={16} className="text-amber-300" /> : <Moon size={16} />}
          </button>

          <div className="relative hidden sm:block">
            <button
              onClick={() => setOpenMenu(openMenu === "lang" ? null : "lang")}
              className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 border border-white/10"
              aria-label="Langue"
            >
              <Globe size={14} className="text-uec-red" />
              <span className="uppercase">{locale}</span>
            </button>
            {openMenu === "lang" && (
              <div className={cn(panel, "w-40 py-1.5")}>
                {languages.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setLocale(lang.code);
                      setOpenMenu(null);
                    }}
                    className={cn(
                      "w-full text-left rtl:text-right px-3.5 py-2 text-xs flex items-center justify-between",
                      locale === lang.code ? "text-white font-bold bg-uec-red/10" : "text-slate-400 hover:text-white hover:bg-white/5"
                    )}
                  >
                    <span>
                      {lang.flag} {lang.label}
                    </span>
                    {locale === lang.code && <Check size={12} className="text-uec-red" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === "notif" ? null : "notif")}
              className={iconBtn}
              aria-label={`Notifications${unreadCount ? ` (${unreadCount} non lues)` : ""}`}
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 rtl:-right-auto rtl:-left-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-uec-red text-on-accent text-[10px] font-bold flex items-center justify-center ring-2 ring-uec-bg">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              )}
            </button>
            {openMenu === "notif" && (
              <div className={cn(panel, "max-sm:fixed max-sm:inset-x-2 max-sm:top-[calc(4.25rem+env(safe-area-inset-top))] max-sm:mt-0 max-sm:w-auto sm:w-[26rem] p-3")}>
                <div className="flex items-center justify-between pb-2.5 border-b border-uec-border">
                  <span className="text-xs font-bold text-white uppercase tracking-wider">
                    Notifications {unreadCount > 0 && <span className="text-uec-red">· {unreadCount}</span>}
                  </span>
                  <div className="flex items-center gap-3 text-[11px]">
                    {unreadCount > 0 && (
                      <button onClick={handleMarkAllRead} className="text-uec-red hover:underline flex items-center gap-1">
                        <Check size={12} /> Tout lire
                      </button>
                    )}
                    {notifications.length > 0 && (
                      <button onClick={handleClearAll} className="text-slate-400 hover:text-rose-400 flex items-center gap-1">
                        <Trash2 size={12} /> Vider
                      </button>
                    )}
                  </div>
                </div>
                <div className="max-h-[26rem] overflow-y-auto -mx-1 mt-2 space-y-1">
                  {notifications.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400 flex flex-col items-center gap-2">
                      <Inbox size={22} className="text-slate-500" />
                      Aucune notification
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const { Icon, cls } = notificationIcon(n.type);
                      return (
                        <div
                          key={n.id}
                          className={cn(
                            "group flex gap-3 rounded-xl px-2.5 py-2 cursor-pointer transition-colors",
                            n.is_read ? "hover:bg-white/5" : "bg-uec-red/5 hover:bg-uec-red/10"
                          )}
                          onClick={() => openNotification(n)}
                        >
                          <span className={cn("h-8 w-8 rounded-lg flex items-center justify-center shrink-0", cls)}>
                            <Icon size={15} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <p className={cn("text-xs truncate", n.is_read ? "text-slate-300" : "text-white font-semibold")}>
                                {n.title}
                              </p>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDelete(n.id);
                                }}
                                className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400"
                                aria-label="Supprimer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                            <p className="text-[11px] text-slate-400 line-clamp-2">{n.message}</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">{relativeTime(n.created_at)}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <button
              onClick={() => setOpenMenu(openMenu === "user" ? null : "user")}
              className="flex items-center gap-2 p-1 pl-1.5 rtl:pl-1 rtl:pr-1.5 rounded-xl border border-white/10 hover:border-white/20 bg-uec-surface hover:bg-uec-elevated transition-all"
            >
              <Avatar src={profile?.avatar_url} name={profile?.full_name || "UEC"} size="sm" />
              <div className="hidden sm:flex flex-col text-left rtl:text-right">
                <span className="text-xs font-bold text-white truncate max-w-[120px]">
                  {profile?.full_name?.split(" ")[0] || "Membre"}
                </span>
                <span className="text-[10px] text-slate-400 uppercase font-semibold">{meta.short}</span>
              </div>
              <ChevronDown size={14} className="text-slate-400 hidden sm:block" />
            </button>

            {openMenu === "user" && (
              <div className={cn(panel, "w-64 py-2.5")}>
                <div className="px-4 py-2 border-b border-uec-border">
                  <p className="text-xs font-bold text-white truncate">{profile?.full_name}</p>
                  <p className="text-[11px] text-slate-400 truncate">{profile?.email}</p>
                  {role && (
                    <Badge variant={meta.variant} size="sm" dot className="mt-2">
                      {t(`roles.${role}`)}
                    </Badge>
                  )}
                </div>
                <div className="py-1">
                  {profile?.id && (
                    <Link
                      href={`/dashboard/users/${profile.id}`}
                      onClick={() => setOpenMenu(null)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5"
                    >
                      <UserIcon size={14} className="text-slate-400" /> Mon profil & performances
                    </Link>
                  )}
                  <Link
                    href="/dashboard/settings"
                    onClick={() => setOpenMenu(null)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5"
                  >
                    <Settings size={14} className="text-slate-400" /> {t("nav.settings")}
                  </Link>
                  {(role === "SUPER_ADMIN" || role === "MANAGER") && (
                    <Link
                      href="/dashboard/approvals"
                      onClick={() => setOpenMenu(null)}
                      className="flex items-center gap-2.5 px-4 py-2 text-xs text-uec-red font-semibold hover:bg-red-950/20"
                    >
                      <Shield size={14} /> {t("nav.approvals")}
                    </Link>
                  )}
                </div>
                <div className="pt-1.5 border-t border-uec-border">
                  <button
                    onClick={() => {
                      setOpenMenu(null);
                      signOut();
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs text-red-400 hover:text-red-300 hover:bg-red-950/30"
                  >
                    <LogOut size={14} /> {t("nav.logout")}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <CommandPalette isOpen={isCommandPaletteOpen} onClose={() => setIsCommandPaletteOpen(false)} />
    </>
  );
}
