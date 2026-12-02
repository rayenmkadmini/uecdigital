import { statusMeta } from "@/lib/labels";

export const ACTION_LABELS: Record<string, string> = {
  TASK_CREATED: "a créé la tâche",
  TASK_ASSIGNED: "a attribué la tâche",
  TASK_STATUS_CHANGED: "a changé le statut de",
  TASK_UPDATED: "a modifié la tâche",
  TASK_VALIDATED: "a validé la tâche",
  TASK_REJECTED: "a refusé la tâche",
  TASK_DELETED: "a supprimé la tâche",
  DELIVERABLE_SUBMITTED: "a déposé un livrable pour",
  COMMENT_CREATED: "a commenté",
  MEETING_CREATED: "a planifié la réunion",
  MEETING_UPDATED: "a mis à jour la réunion",
  MEETING_DELETED: "a supprimé la réunion",
  DECISION_CREATED: "a enregistré une décision",
  DECISION_DELETED: "a supprimé une décision",
  DOCUMENT_CREATED: "a ajouté le document",
  DOCUMENT_DELETED: "a supprimé le document",
  EVALUATION_CREATED: "a enregistré une évaluation",
  UPDATE_MEMBER_ROLE: "a modifié le rôle de",
  UPDATE_PROFILE_SETTINGS: "a mis à jour son profil",
  CREATE_ANNOUNCEMENT: "a publié une annonce",
};

export const ENTITY_LABELS: Record<string, string> = {
  task: "Tâche",
  meeting: "Réunion",
  decision: "Décision",
  document: "Document",
  evaluation: "Évaluation",
  comment: "Commentaire",
  profiles: "Profil",
  announcements: "Annonce",
  projects: "Projet",
  departments: "Département",
};

export function activityText(action: string, details: Record<string, unknown>): { verb: string; target: string | null; extra: string | null } {
  const label = (details.title ?? details.label ?? details.memberName ?? null) as string | null;
  const verb = ACTION_LABELS[action] ?? action.toLowerCase().replace(/_/g, " ");
  let extra: string | null = null;
  if (action === "TASK_STATUS_CHANGED" || action === "TASK_VALIDATED" || action === "TASK_REJECTED") {
    if (details.from && details.to) extra = `${statusMeta(String(details.from)).label} → ${statusMeta(String(details.to)).label}`;
  }
  if (action === "TASK_UPDATED" && Array.isArray(details.fields)) extra = `champs : ${(details.fields as string[]).join(", ")}`;
  if (action === "DELIVERABLE_SUBMITTED" && details.version) extra = `v${details.version}`;
  return { verb, target: label, extra };
}

export function activityLink(entityType: string, entityId: string | null): string | null {
  if (!entityId) return null;
  switch (entityType) {
    case "task":
      return `/dashboard/tasks/${entityId}`;
    case "meeting":
      return `/dashboard/meetings/${entityId}`;
    case "document":
      return `/dashboard/documents?doc=${entityId}`;
    case "profiles":
      return `/dashboard/users/${entityId}`;
    default:
      return null;
  }
}
