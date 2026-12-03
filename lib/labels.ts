/**
 * Shared, client-safe vocabulary of the Digital Manager platform:
 * statuses, priorities, Kanban columns, roles and small formatting helpers.
 */
import type { BadgeProps } from "@/components/ui/badge";

export type TaskStatus =
  | "BACKLOG"
  | "TODO"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "COORDINATOR_REVIEW"
  | "SUPER_ADMIN_APPROVAL"
  | "APPROVED"
  | "REVISION_REQUIRED"
  | "REJECTED"
  | "DONE"
  | "CANCELLED";

export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type BoardColumn = "todo" | "in_progress" | "validation" | "done" | "refused";
type BadgeVariant = NonNullable<BadgeProps["variant"]>;

export const STATUS_META: Record<TaskStatus, { label: string; variant: BadgeVariant; column: BoardColumn }> = {
  BACKLOG: { label: "À faire", variant: "default", column: "todo" },
  TODO: { label: "À faire", variant: "default", column: "todo" },
  IN_PROGRESS: { label: "En cours", variant: "blue", column: "in_progress" },
  REVISION_REQUIRED: { label: "Révision demandée", variant: "revision", column: "in_progress" },
  SUBMITTED: { label: "En attente de validation", variant: "pending", column: "validation" },
  COORDINATOR_REVIEW: { label: "En attente de validation", variant: "pending", column: "validation" },
  SUPER_ADMIN_APPROVAL: { label: "Validation finale", variant: "review", column: "validation" },
  APPROVED: { label: "Terminé", variant: "approved", column: "done" },
  DONE: { label: "Terminé", variant: "approved", column: "done" },
  REJECTED: { label: "Refusé", variant: "rejected", column: "refused" },
  CANCELLED: { label: "Annulé", variant: "default", column: "refused" },
};

export const BOARD_COLUMNS: { id: BoardColumn; label: string; hint: string; accent: string }[] = [
  { id: "todo", label: "À faire", hint: "Tâches planifiées", accent: "bg-slate-400" },
  { id: "in_progress", label: "En cours", hint: "Travail en cours ou à corriger", accent: "bg-blue-500" },
  { id: "validation", label: "En validation", hint: "Livrables soumis", accent: "bg-amber-500" },
  { id: "done", label: "Terminé", hint: "Validées définitivement", accent: "bg-emerald-500" },
  { id: "refused", label: "Refusé / annulé", hint: "Tâches refusées", accent: "bg-rose-500" },
];

export const PRIORITY_META: Record<TaskPriority, { label: string; variant: BadgeVariant; weight: number }> = {
  LOW: { label: "Faible", variant: "default", weight: 0 },
  MEDIUM: { label: "Normal", variant: "blue", weight: 1 },
  HIGH: { label: "Urgent", variant: "warning", weight: 2 },
  CRITICAL: { label: "Critique", variant: "danger", weight: 3 },
};

export const COMPLEXITY_LABELS: Record<number, string> = {
  1: "Très simple",
  2: "Simple",
  3: "Moyenne",
  4: "Complexe",
  5: "Très complexe",
};

export const ROLE_META: Record<string, { label: string; short: string; variant: BadgeVariant }> = {
  SUPER_ADMIN: { label: "Super Admin", short: "Admin", variant: "superAdmin" },
  MANAGER: { label: "Manager général", short: "Manager", variant: "gold" },
  COORDINATOR: { label: "Chef de département", short: "Chef", variant: "coordinator" },
  MEMBER: { label: "Collaborateur", short: "Collab.", variant: "member" },
  STAFF: { label: "Staff", short: "Staff", variant: "cyan" },
};

/** Roles in display order (filters, selects). */
export const ROLE_ORDER = ["SUPER_ADMIN", "MANAGER", "COORDINATOR", "MEMBER", "STAFF"] as const;

export const MEETING_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  SCHEDULED: { label: "Planifiée", variant: "blue" },
  IN_PROGRESS: { label: "En cours", variant: "warning" },
  COMPLETED: { label: "Terminée", variant: "approved" },
  CANCELLED: { label: "Annulée", variant: "rejected" },
};

export const ATTENDEE_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  INVITED: { label: "Invité(e)", variant: "default" },
  ACCEPTED: { label: "Présence confirmée", variant: "approved" },
  TENTATIVE: { label: "Peut-être", variant: "pending" },
  DECLINED: { label: "Décliné", variant: "rejected" },
  ATTENDED: { label: "Présent(e)", variant: "success" },
  ABSENT: { label: "Absent(e)", variant: "danger" },
  EXCUSED: { label: "Excusé(e)", variant: "warning" },
};

export const DECISION_STATUS_META: Record<string, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "À exécuter", variant: "pending" },
  IN_PROGRESS: { label: "En cours", variant: "blue" },
  DONE: { label: "Exécutée", variant: "approved" },
  CANCELLED: { label: "Annulée", variant: "default" },
};

export const LOAD_LEVEL_META: Record<string, { label: string; variant: BadgeVariant; bar: string }> = {
  AVAILABLE: { label: "Disponible", variant: "success", bar: "bg-emerald-500" },
  BALANCED: { label: "Équilibrée", variant: "blue", bar: "bg-blue-500" },
  HIGH: { label: "Élevée", variant: "warning", bar: "bg-amber-500" },
  OVERLOADED: { label: "Surcharge", variant: "danger", bar: "bg-rose-500" },
};

export const FINAL_STATUSES: TaskStatus[] = ["APPROVED", "DONE"];
export const CLOSED_STATUSES: TaskStatus[] = ["APPROVED", "DONE", "REJECTED", "CANCELLED"];
export const REVIEW_STATUSES: TaskStatus[] = ["SUBMITTED", "COORDINATOR_REVIEW", "SUPER_ADMIN_APPROVAL"];
export const ACTIVE_STATUSES: TaskStatus[] = ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"];

export function statusMeta(status: string) {
  return STATUS_META[status as TaskStatus] ?? { label: status, variant: "default" as BadgeVariant, column: "todo" as BoardColumn };
}

export function priorityMeta(priority: string) {
  return PRIORITY_META[priority as TaskPriority] ?? PRIORITY_META.MEDIUM;
}

export function roleMeta(role: string | null | undefined) {
  return ROLE_META[role || "MEMBER"] ?? ROLE_META.MEMBER;
}

export function isOverdue(deadline: string | null | undefined, status: string): boolean {
  if (!deadline) return false;
  if (CLOSED_STATUSES.includes(status as TaskStatus) || REVIEW_STATUSES.includes(status as TaskStatus)) return false;
  return new Date(deadline).getTime() < Date.now();
}

/** "dans 3 j", "il y a 2 h", "aujourd'hui" */
export function relativeTime(date: string | Date | null | undefined): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  const diffMs = d.getTime() - Date.now();
  const abs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat("fr", { numeric: "auto" });
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (abs < hour) return rtf.format(Math.round(diffMs / minute), "minute");
  if (abs < day) return rtf.format(Math.round(diffMs / hour), "hour");
  if (abs < 30 * day) return rtf.format(Math.round(diffMs / day), "day");
  return rtf.format(Math.round(diffMs / (30 * day)), "month");
}

export function formatShortDate(date: string | Date | null | undefined, withTime = false): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("fr-FR", {
    day: "2-digit",
    month: "short",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Africa/Tunis",
  }).format(d);
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return "0 o";
  const units = ["o", "Ko", "Mo", "Go"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value.toFixed(value < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** Points weighting used by evaluations (mirrors private.task_points in SQL). */
export function taskPoints(complexity: number, priority: string, estimatedHours: number | null): number {
  const pf = priority === "LOW" ? 0.8 : priority === "HIGH" ? 1.25 : priority === "CRITICAL" ? 1.5 : 1;
  const ef = estimatedHours == null ? 1 : Math.min(3, Math.max(0.5, Math.sqrt(estimatedHours / 4)));
  return Math.round(complexity * pf * ef * 100) / 100;
}

export function initials(name: string | null | undefined): string {
  const parts = (name || "?").trim().split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "?";
}

/** ISO helpers for period pickers (local dates, Monday-based weeks). */
export function startOfWeek(d = new Date()): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - day);
  return x;
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export type PeriodKey = "week" | "last_week" | "month" | "last_month" | "quarter";

export function periodRange(key: PeriodKey, now = new Date()): { start: string; end: string; label: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  switch (key) {
    case "week": {
      const s = startOfWeek(today);
      return { start: toISODate(s), end: toISODate(today), label: "Cette semaine" };
    }
    case "last_week": {
      const s = startOfWeek(today);
      s.setDate(s.getDate() - 7);
      const e = new Date(s);
      e.setDate(e.getDate() + 6);
      return { start: toISODate(s), end: toISODate(e), label: "Semaine dernière" };
    }
    case "last_month": {
      const s = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const e = new Date(today.getFullYear(), today.getMonth(), 0);
      return { start: toISODate(s), end: toISODate(e), label: "Mois dernier" };
    }
    case "quarter": {
      const s = new Date(today);
      s.setDate(s.getDate() - 89);
      return { start: toISODate(s), end: toISODate(today), label: "90 derniers jours" };
    }
    case "month":
    default: {
      const s = new Date(today.getFullYear(), today.getMonth(), 1);
      return { start: toISODate(s), end: toISODate(today), label: "Ce mois-ci" };
    }
  }
}

/** Previous period of identical length (for period-over-period comparison). */
export function previousRange(start: string, end: string): { start: string; end: string } {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  const days = Math.round((e.getTime() - s.getTime()) / 86_400_000) + 1;
  const ps = new Date(s);
  ps.setDate(ps.getDate() - days);
  const pe = new Date(s);
  pe.setDate(pe.getDate() - 1);
  return { start: toISODate(ps), end: toISODate(pe) };
}
