"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Progress, Section, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { TaskFormModal } from "@/components/tasks/task-form-modal";
import { DeliverableModal, ReasonModal } from "@/components/tasks/workflow-modals";
import { UploadButton } from "@/components/documents/upload";
import { DocumentPreviewModal, downloadDocument, type PreviewTarget } from "@/components/documents/document-preview";
import {
  addTaskCommentAction,
  deleteTaskAction,
  deleteTaskCommentAction,
  reviewTaskAction,
  updateTaskProgressAction,
  updateTaskStatusAction,
} from "@/app/actions/tasks";
import {
  COMPLEXITY_LABELS,
  formatBytes,
  formatShortDate,
  isOverdue,
  priorityMeta,
  relativeTime,
  statusMeta,
  taskPoints,
} from "@/lib/labels";
import { fileTypeLabel } from "@/lib/documents-config";
import type { TaskDetail as TaskDetailData } from "@/lib/data/tasks";
import type { DepartmentLite, PersonLite, ProjectLite } from "@/lib/data/people";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileText,
  History,
  Layers,
  Link2,
  MessageSquare,
  Play,
  Send,
  ShieldCheck,
  Trash2,
  Undo2,
  XCircle,
  RotateCcw,
  Ban,
  Paperclip,
  Users,
} from "lucide-react";

interface TaskDetailProps {
  detail: TaskDetailData;
  people: PersonLite[];
  departments: DepartmentLite[];
  projects: ProjectLite[];
  currentUserId: string;
  canManage: boolean;
  isExecutive: boolean;
  manageableDepartmentIds: string[];
}

const FIELD_LABELS: Record<string, string> = {
  title: "titre",
  description: "description",
  priority: "priorité",
  deadline: "deadline",
  start_date: "date de début",
  complexity: "complexité",
  estimated_hours: "charge estimée",
  project: "projet",
  progress: "avancement",
};

export function TaskDetail({
  detail,
  people,
  departments,
  projects,
  currentUserId,
  canManage,
  isExecutive,
  manageableDepartmentIds,
}: TaskDetailProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const { task, submissions, comments, history, attachments, decision } = detail;
  const [isPending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deliverableOpen, setDeliverableOpen] = useState(false);
  const [reason, setReason] = useState<null | "REVISION" | "REJECT">(null);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const [progress, setProgress] = useState(task.progress);

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const isAssignee = task.assignees.some((a) => a.user_id === currentUserId);
  const status = statusMeta(task.status);
  const prio = priorityMeta(task.priority);
  const overdue = isOverdue(task.deadline, task.status);
  const active = ["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(task.status);
  const pendingSubmission = submissions.find((s) => s.status === "PENDING_COORDINATOR" || s.status === "PENDING_SUPER_ADMIN");
  const finalStatus = task.status === "APPROVED" || task.status === "DONE";

  const run = (fn: () => Promise<{ success: boolean; message: string }>) =>
    startTransition(async () => {
      const res = await fn();
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) router.refresh();
    });

  const historyText = (h: TaskDetailData["history"][number]) => {
    const d = h.details as Record<string, unknown>;
    switch (h.action) {
      case "TASK_CREATED":
        return "a créé la tâche";
      case "TASK_ASSIGNED":
        return `a attribué la tâche à ${peopleById.get(String(d.assignee_id))?.full_name ?? "un membre"}`;
      case "TASK_STATUS_CHANGED":
        return `a changé le statut : ${statusMeta(String(d.from)).label} → ${statusMeta(String(d.to)).label}`;
      case "TASK_VALIDATED":
        return "a validé la tâche";
      case "TASK_REJECTED":
        return "a refusé la tâche";
      case "TASK_UPDATED": {
        const fields = Array.isArray(d.fields) ? (d.fields as string[]) : [];
        if (fields.length === 1 && fields[0] === "progress") return `a mis à jour l'avancement (${d.progress} %)`;
        return `a modifié : ${fields.map((f) => FIELD_LABELS[f] ?? f).join(", ")}`;
      }
      case "COMMENT_CREATED":
        return "a commenté";
      case "DELIVERABLE_SUBMITTED":
        return `a déposé un livrable${d.version ? ` (v${d.version})` : ""}`;
      default:
        return h.action.toLowerCase().replace(/_/g, " ");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <Link href="/dashboard/tasks" className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1">
            <ArrowLeft size={13} /> Retour aux tâches
          </Link>
          <h1 className="text-2xl font-bold text-white leading-tight">{task.title}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={status.variant} size="md" dot>
              {status.label}
            </Badge>
            <Badge variant={prio.variant} size="md">
              Priorité {prio.label.toLowerCase()}
            </Badge>
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-300 bg-uec-elevated border border-uec-border rounded-md px-2 py-1">
              <span className="h-2 w-2 rounded-full" style={{ background: task.department_color }} />
              {task.department_name}
            </span>
            {task.project_title && (
              <Link href={`/dashboard/projects?project=${task.project_id}`} className="text-xs text-slate-300 bg-uec-elevated border border-uec-border rounded-md px-2 py-1 hover:text-white">
                Projet · {task.project_title}
              </Link>
            )}
            {overdue && (
              <Badge variant="danger" size="md">
                <AlertTriangle size={11} /> En retard
              </Badge>
            )}
          </div>
          {decision && (
            <p className="text-xs text-slate-400">
              Générée depuis la réunion{" "}
              <Link href={`/dashboard/meetings/${decision.meeting_id}`} className="text-uec-cyan hover:underline">
                {decision.meeting_title ?? "—"}
              </Link>{" "}
              — décision : « {decision.content} »
            </p>
          )}
        </div>
        {canManage && (
          <div className="flex gap-2 shrink-0">
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <Edit3 size={14} /> Modifier
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setDeleteOpen(true)} className="text-rose-400 hover:text-rose-300">
              <Trash2 size={14} /> Supprimer
            </Button>
          </div>
        )}
      </div>

      <div className="grid xl:grid-cols-[1fr_340px] gap-6">
        <div className="space-y-6 min-w-0">
          <Section title="Description">
            <div className="space-y-4">
              <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                {task.description || <span className="text-slate-500 italic">Aucune description.</span>}
              </p>
              {task.acceptance_criteria && (
                <div className="rounded-lg bg-uec-bg border border-uec-border p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Critères de validation</p>
                  <p className="text-sm text-slate-300 whitespace-pre-wrap">{task.acceptance_criteria}</p>
                </div>
              )}
              {task.required_skills.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {task.required_skills.map((s) => (
                    <span key={s} className="text-[11px] text-slate-300 bg-uec-elevated border border-uec-border rounded-md px-2 py-0.5">
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Section>

          <Section
            title={`Livrables (${submissions.length})`}
            description="Historique des versions soumises et des décisions de validation."
            actions={
              isAssignee && active ? (
                <Button size="sm" onClick={() => setDeliverableOpen(true)}>
                  <Send size={13} /> Envoyer en validation
                </Button>
              ) : null
            }
          >
            {submissions.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun livrable soumis pour le moment.</p>
            ) : (
              <ol className="space-y-3">
                {submissions.map((s) => (
                  <li key={s.id} className="border border-uec-border rounded-lg p-3 bg-uec-bg">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-white">
                        v{s.version} · {s.title}
                      </p>
                      <SubmissionBadge status={s.status} />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {s.submitter_name} · {formatShortDate(s.created_at, true)}
                    </p>
                    <p className="text-sm text-slate-300 mt-2 whitespace-pre-wrap">{s.description}</p>
                    {s.file_urls.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-2">
                        {s.file_urls.map((u) => (
                          <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="text-xs text-uec-cyan hover:underline inline-flex items-center gap-1 max-w-[260px] truncate">
                            <Link2 size={11} /> {u.replace(/^https?:\/\//, "")}
                          </a>
                        ))}
                      </div>
                    )}
                    {(s.coordinateur_notes || s.super_admin_notes) && (
                      <div className="mt-2 space-y-1 text-xs">
                        {s.coordinateur_notes && (
                          <p className="text-slate-400">
                            <span className="font-semibold text-slate-300">Chef de département :</span> {s.coordinateur_notes}
                          </p>
                        )}
                        {s.super_admin_notes && (
                          <p className="text-slate-400">
                            <span className="font-semibold text-slate-300">Direction :</span> {s.super_admin_notes}
                          </p>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section
            title={`Pièces jointes (${attachments.length})`}
            actions={
              (isAssignee || canManage) && (
                <UploadButton context={{ task_id: task.id, department_id: task.department_id }} onUploaded={() => router.refresh()} />
              )
            }
          >
            {attachments.length === 0 ? (
              <p className="text-sm text-slate-500">Aucun fichier. Formats acceptés : PDF, DOCX, XLSX, ZIP, images, vidéos (50 Mo max).</p>
            ) : (
              <ul className="divide-y divide-uec-border">
                {attachments.map((a) => (
                  <li key={a.id} className="py-2.5 flex items-center gap-3">
                    <span className="h-9 w-9 rounded-lg bg-uec-elevated border border-uec-border flex items-center justify-center text-[10px] font-bold text-slate-300">
                      {fileTypeLabel(a.mime_type, a.file_name)}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">{a.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatBytes(a.file_size)} · {a.created_by_name ?? "—"} · {relativeTime(a.created_at)}
                      </p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => setPreview({ id: a.id, title: a.title, mime_type: a.mime_type })} aria-label="Aperçu">
                      <Eye size={15} />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => downloadDocument(a.id)} aria-label="Télécharger">
                      <Download size={15} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <CommentsSection
            taskId={task.id}
            comments={comments}
            people={people}
            currentUserId={currentUserId}
            canModerate={canManage}
          />
        </div>

        <aside className="space-y-6">
          <Section title="Pilotage" bodyClassName="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Avancement</span>
                <span className="font-bold text-white">{progress} %</span>
              </div>
              <Progress value={progress} size="md" />
              {(isAssignee || canManage) && active && (
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={progress}
                    onChange={(e) => setProgress(Number(e.target.value))}
                    className="flex-1 accent-[#D62839]"
                    aria-label="Avancement"
                  />
                  <Button size="sm" variant="secondary" disabled={progress === task.progress || isPending} onClick={() => run(() => updateTaskProgressAction(task.id, progress))}>
                    OK
                  </Button>
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2">
              {isAssignee && (task.status === "TODO" || task.status === "BACKLOG") && (
                <Button variant="secondary" onClick={() => run(() => updateTaskStatusAction(task.id, "IN_PROGRESS"))} isLoading={isPending}>
                  <Play size={14} /> Démarrer la tâche
                </Button>
              )}
              {isAssignee && active && (
                <Button onClick={() => setDeliverableOpen(true)}>
                  <Send size={14} /> Envoyer en validation
                </Button>
              )}

              {canManage && !isExecutive && task.status === "COORDINATOR_REVIEW" && (
                <Button onClick={() => run(() => reviewTaskAction(task.id, "FORWARD", "Validé par le chef de département."))} isLoading={isPending}>
                  <ShieldCheck size={14} /> Valider & transmettre
                </Button>
              )}
              {isExecutive && (pendingSubmission || active) && !finalStatus && (
                <Button
                  onClick={() => run(() => reviewTaskAction(task.id, "APPROVE", pendingSubmission ? "Validé." : "Clôturé par la direction."))}
                  isLoading={isPending}
                >
                  <CheckCircle2 size={14} /> {pendingSubmission ? "Valider définitivement" : "Clôturer comme terminée"}
                </Button>
              )}
              {canManage && pendingSubmission && (task.status === "COORDINATOR_REVIEW" || isExecutive) && (
                <Button variant="outline" onClick={() => setReason("REVISION")}>
                  <Undo2 size={14} /> Demander une révision
                </Button>
              )}
              {canManage && !finalStatus && task.status !== "REJECTED" && task.status !== "CANCELLED" && (task.status !== "SUPER_ADMIN_APPROVAL" || isExecutive) && (
                <Button variant="ghost" className="text-rose-400 hover:text-rose-300" onClick={() => setReason("REJECT")}>
                  <XCircle size={14} /> Refuser
                </Button>
              )}
              {isExecutive && (finalStatus || task.status === "REJECTED" || task.status === "CANCELLED") && (
                <Button variant="outline" onClick={() => run(() => updateTaskStatusAction(task.id, "IN_PROGRESS"))} isLoading={isPending}>
                  <RotateCcw size={14} /> Rouvrir
                </Button>
              )}
              {canManage && active && (
                <Button variant="ghost" size="sm" onClick={() => run(() => updateTaskStatusAction(task.id, "CANCELLED"))}>
                  <Ban size={13} /> Annuler la tâche
                </Button>
              )}
            </div>
          </Section>

          <Section title="Informations" bodyClassName="space-y-3 text-sm">
            <InfoRow icon={<CalendarClock size={14} />} label="Deadline">
              <span className={cn(overdue && "text-rose-400 font-semibold")}>{formatShortDate(task.deadline, true)}</span>
            </InfoRow>
            <InfoRow icon={<Clock size={14} />} label="Début">
              {task.start_date ? formatShortDate(task.start_date) : "—"}
            </InfoRow>
            <InfoRow icon={<Layers size={14} />} label="Complexité">
              {task.complexity}/5 · {COMPLEXITY_LABELS[task.complexity]}
            </InfoRow>
            <InfoRow icon={<Clock size={14} />} label="Charge estimée">
              {task.estimated_hours ? `${task.estimated_hours} h` : "—"}
            </InfoRow>
            <InfoRow icon={<CheckCircle2 size={14} />} label="Points d'évaluation">
              {taskPoints(task.complexity, task.priority, task.estimated_hours)}
            </InfoRow>
            <InfoRow icon={<FileText size={14} />} label="Créée">
              {formatShortDate(task.created_at, true)} {task.creator_name && `· ${task.creator_name}`}
            </InfoRow>
            {task.completed_at && (
              <InfoRow icon={<CheckCircle2 size={14} />} label="Terminée">
                {formatShortDate(task.completed_at, true)}
              </InfoRow>
            )}
          </Section>

          <Section title={`Équipe (${task.assignees.length})`} bodyClassName="space-y-2.5">
            {task.assignees.length === 0 ? (
              <p className="text-sm text-slate-500 flex items-center gap-2">
                <Users size={14} /> Non attribuée
              </p>
            ) : (
              task.assignees.map((a, i) => (
                <Link key={a.user_id} href={`/dashboard/users/${a.user_id}`} className="flex items-center gap-2.5 group">
                  <Avatar name={a.full_name} src={a.avatar_url} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm text-white group-hover:text-uec-red truncate">{a.full_name}</p>
                    <p className="text-[11px] text-slate-500">{i === 0 ? "Responsable" : "Collaborateur"}</p>
                  </div>
                </Link>
              ))
            )}
          </Section>

          <Section title="Historique" description="Journal inaltérable des opérations." bodyClassName="max-h-[420px] overflow-y-auto">
            <ol className="relative border-l border-uec-border ml-1.5 space-y-4">
              {history.map((h) => (
                <li key={h.id} className="pl-4 relative">
                  <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-uec-elevated border border-uec-borderLight" />
                  <p className="text-xs text-slate-300">
                    <span className="font-semibold text-white">{h.actor_name ?? "Système"}</span> {historyText(h)}
                  </p>
                  <p className="text-[10px] text-slate-500 flex items-center gap-1">
                    <History size={10} /> {formatShortDate(h.created_at, true)}
                  </p>
                </li>
              ))}
              {history.length === 0 && <li className="pl-4 text-xs text-slate-500">Aucune opération enregistrée.</li>}
            </ol>
          </Section>
        </aside>
      </div>

      <TaskFormModal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        task={task}
        departments={departments}
        projects={projects}
        people={people}
        manageableDepartmentIds={manageableDepartmentIds}
      />
      <DeliverableModal task={deliverableOpen ? task : null} onClose={() => setDeliverableOpen(false)} onSubmitted={() => router.refresh()} />
      <ReasonModal
        open={reason !== null}
        title={reason === "REJECT" ? "Refuser la tâche" : "Demander une révision"}
        description={reason === "REJECT" ? "Le collaborateur sera notifié du refus." : "Le livrable sera renvoyé au collaborateur."}
        confirmLabel={reason === "REJECT" ? "Refuser" : "Demander la révision"}
        danger={reason === "REJECT"}
        onClose={() => setReason(null)}
        onConfirm={async (r) => {
          if (!reason) return;
          const res = await reviewTaskAction(task.id, reason, r);
          showToast(res.message, res.success ? "success" : "error");
          if (res.success) {
            setReason(null);
            router.refresh();
          }
        }}
      />
      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Supprimer la tâche ?"
        description="La tâche, ses livrables et commentaires seront supprimés. L'opération reste tracée dans le journal d'activité."
        confirmLabel="Supprimer"
        isLoading={isPending}
        onConfirm={async () => {
          const res = await deleteTaskAction(task.id);
          showToast(res.message, res.success ? "success" : "error");
          if (res.success) router.push("/dashboard/tasks");
        }}
      />
      <DocumentPreviewModal target={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

function InfoRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-slate-400 flex items-center gap-2 text-xs">
        {icon} {label}
      </span>
      <span className="text-slate-200 text-xs text-right">{children}</span>
    </div>
  );
}

function SubmissionBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: "pending" | "review" | "approved" | "revision" | "rejected" }> = {
    PENDING_COORDINATOR: { label: "Chez le chef de département", variant: "pending" },
    PENDING_SUPER_ADMIN: { label: "Validation finale", variant: "review" },
    APPROVED: { label: "Validé", variant: "approved" },
    REVISION_REQUIRED: { label: "Révision demandée", variant: "revision" },
    REJECTED: { label: "Refusé", variant: "rejected" },
  };
  const m = map[status] ?? { label: status, variant: "pending" as const };
  return <Badge variant={m.variant}>{m.label}</Badge>;
}

function CommentsSection({
  taskId,
  comments,
  people,
  currentUserId,
  canModerate,
}: {
  taskId: string;
  comments: TaskDetailData["comments"];
  people: PersonLite[];
  currentUserId: string;
  canModerate: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [mentions, setMentions] = useState<Map<string, string>>(new Map());
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);

  const candidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return people.filter((p) => p.full_name.toLowerCase().includes(q)).slice(0, 6);
  }, [mentionQuery, people]);

  const onChange = (value: string) => {
    setText(value);
    const caret = ref.current?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const m = before.match(/@([\p{L}\p{M}' -]{0,30})$/u);
    setMentionQuery(m && !m[1].includes("  ") ? m[1] : null);
  };

  const pick = (p: PersonLite) => {
    const caret = ref.current?.selectionStart ?? text.length;
    const before = text.slice(0, caret).replace(/@([\p{L}\p{M}' -]{0,30})$/u, `@${p.full_name} `);
    setText(before + text.slice(caret));
    setMentions((m) => new Map(m).set(p.id, p.full_name));
    setMentionQuery(null);
    ref.current?.focus();
  };

  const submit = () => {
    const content = text.trim();
    if (!content) return;
    const ids = [...mentions.entries()].filter(([, name]) => content.includes(`@${name}`)).map(([id]) => id);
    startTransition(async () => {
      const res = await addTaskCommentAction(taskId, content, ids);
      if (!res.success) {
        showToast(res.message, "error");
        return;
      }
      setText("");
      setMentions(new Map());
      router.refresh();
    });
  };

  const renderContent = (content: string, mentionIds: string[]) => {
    const names = mentionIds.map((id) => people.find((p) => p.id === id)?.full_name).filter(Boolean) as string[];
    if (!names.length) return content;
    const pattern = new RegExp(`(@(?:${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")}))`, "g");
    return content.split(pattern).map((part, i) =>
      part.startsWith("@") && names.includes(part.slice(1)) ? (
        <span key={i} className="text-uec-cyan font-semibold">
          {part}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  return (
    <Section title={`Commentaires (${comments.length})`} description="Mentionnez un membre avec @nom pour le notifier.">
      <div className="space-y-4">
        {comments.map((c) => (
          <div key={c.id} id={`comment-${c.id}`} className="flex gap-3 group scroll-mt-24">
            <Avatar name={c.author_name} src={c.author_avatar} size="sm" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">{c.author_name}</span>
                <span className="text-[10px] text-slate-500">{relativeTime(c.created_at)}</span>
                {(c.user_id === currentUserId || canModerate) && (
                  <button
                    onClick={() =>
                      startTransition(async () => {
                        const res = await deleteTaskCommentAction(c.id);
                        if (res.success) router.refresh();
                        else showToast(res.message, "error");
                      })
                    }
                    className="opacity-0 group-hover:opacity-100 text-slate-500 hover:text-rose-400 ml-auto rtl:ml-0 rtl:mr-auto"
                    aria-label="Supprimer le commentaire"
                  >
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
              <p className="text-sm text-slate-300 whitespace-pre-wrap mt-0.5 break-words">{renderContent(c.content, c.mentions)}</p>
            </div>
          </div>
        ))}
        {comments.length === 0 && (
          <p className="text-sm text-slate-500 flex items-center gap-2">
            <MessageSquare size={14} /> Soyez le premier à commenter.
          </p>
        )}

        <div className="relative pt-2 border-t border-uec-border">
          <textarea
            ref={ref}
            value={text}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
              if (e.key === "Escape") setMentionQuery(null);
            }}
            placeholder="Écrire un commentaire… (@ pour mentionner, Ctrl+Entrée pour envoyer)"
            className={cn(inputClass, "min-h-[80px] mt-2")}
            maxLength={2000}
          />
          {candidates.length > 0 && (
            <div className="absolute z-20 left-0 bottom-full mb-1 w-72 bg-uec-surface border border-uec-border rounded-lg shadow-xl p-1">
              {candidates.map((p) => (
                <button key={p.id} type="button" onClick={() => pick(p)} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-md hover:bg-white/5 text-left rtl:text-right">
                  <Avatar name={p.full_name} src={p.avatar_url} size="xs" />
                  <span className="text-sm text-white truncate">{p.full_name}</span>
                  <span className="text-[10px] text-slate-500 truncate">{p.department_name}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex justify-between items-center mt-2">
            <span className="text-[11px] text-slate-500 flex items-center gap-1">
              <Paperclip size={11} /> Les fichiers se déposent dans « Pièces jointes ».
            </span>
            <Button size="sm" onClick={submit} isLoading={isPending} disabled={!text.trim()}>
              <Send size={13} /> Publier
            </Button>
          </div>
        </div>
      </div>
    </Section>
  );
}
