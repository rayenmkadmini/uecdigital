"use client";

import React, { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Section, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { MeetingFormModal } from "@/components/meetings/meeting-form-modal";
import { UploadButton } from "@/components/documents/upload";
import { DocumentPreviewModal, downloadDocument, type PreviewTarget } from "@/components/documents/document-preview";
import {
  addDecisionAction,
  deleteDecisionAction,
  deleteMeetingAction,
  generateTasksFromDecisionsAction,
  markAttendanceAction,
  rsvpMeetingAction,
  saveMinutesAction,
  updateDecisionAction,
  updateMeetingStatusAction,
} from "@/app/actions/meetings";
import {
  ATTENDEE_STATUS_META,
  DECISION_STATUS_META,
  MEETING_STATUS_META,
  formatBytes,
  formatShortDate,
  statusMeta,
} from "@/lib/labels";
import { fileTypeLabel } from "@/lib/documents-config";
import type { MeetingDetail as MeetingDetailData } from "@/lib/data/meetings";
import type { DepartmentLite, PersonLite } from "@/lib/data/people";
import { cn } from "@/lib/utils";
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileDown,
  MapPin,
  Play,
  Plus,
  Sparkles,
  Square,
  SquareCheck,
  Trash2,
  Video,
  XCircle,
  AlertTriangle,
  ListOrdered,
  Target,
} from "lucide-react";

export function MeetingDetail({
  detail,
  people,
  departments,
  currentUserId,
  canManage,
  allowedDepartmentIds,
  isExecutive,
}: {
  detail: MeetingDetailData;
  people: PersonLite[];
  departments: DepartmentLite[];
  currentUserId: string;
  canManage: boolean;
  allowedDepartmentIds: string[];
  isExecutive: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { meeting, attendees, minutes, decisions, documents } = detail;
  const [isPending, startTransition] = useTransition();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [minutesText, setMinutesText] = useState(minutes?.content ?? "");
  const [attendance, setAttendance] = useState<Record<string, string>>(
    Object.fromEntries(attendees.map((a) => [a.user_id, a.status]))
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [decisionForm, setDecisionForm] = useState({ content: "", responsible_id: "", due_date: "" });
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const st = MEETING_STATUS_META[meeting.status];
  const myStatus = attendees.find((a) => a.user_id === currentUserId)?.status;
  const generatable = decisions.filter((d) => !d.task_id && d.status !== "CANCELLED");
  const responsibleOptions = useMemo(() => {
    const ids = new Set(attendees.map((a) => a.user_id));
    return [...people.filter((p) => ids.has(p.id)), ...people.filter((p) => !ids.has(p.id))];
  }, [people, attendees]);

  const run = (fn: () => Promise<{ success: boolean; message: string }>, after?: () => void) =>
    startTransition(async () => {
      const res = await fn();
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) {
        after?.();
        router.refresh();
      }
    });

  const end = new Date(new Date(meeting.scheduled_at).getTime() + meeting.duration_min * 60_000);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <Link href="/dashboard/meetings" className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1">
            <ArrowLeft size={13} /> Retour au calendrier
          </Link>
          <h1 className="text-2xl font-bold text-white">{meeting.title}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <Badge variant={st.variant} size="md" dot>
              {st.label}
            </Badge>
            <span className="inline-flex items-center gap-1.5 bg-uec-elevated border border-uec-border rounded-md px-2 py-1">
              <span className="h-2 w-2 rounded-full" style={{ background: meeting.department_color ?? "#64748B" }} />
              {meeting.department_name ?? "Réunion générale"}
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock size={13} /> {formatShortDate(meeting.scheduled_at, true)} →{" "}
              {new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" }).format(end)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock size={13} /> {meeting.duration_min} min
            </span>
            {meeting.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={13} /> {meeting.location}
              </span>
            )}
            {meeting.meeting_link && (
              <a href={meeting.meeting_link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-uec-cyan hover:underline">
                <Video size={13} /> Rejoindre la visio
              </a>
            )}
          </div>
          {meeting.creator_name && <p className="text-[11px] text-slate-500">Organisée par {meeting.creator_name}</p>}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <a href={`/api/reports?scope=meeting&id=${meeting.id}&format=pdf`}>
            <Button variant="outline" size="sm">
              <FileDown size={14} /> PV (PDF)
            </Button>
          </a>
          {canManage && (
            <>
              {meeting.status === "SCHEDULED" && (
                <Button size="sm" variant="secondary" onClick={() => run(() => updateMeetingStatusAction(meeting.id, "IN_PROGRESS"))}>
                  <Play size={14} /> Démarrer
                </Button>
              )}
              {(meeting.status === "SCHEDULED" || meeting.status === "IN_PROGRESS") && (
                <Button size="sm" onClick={() => run(() => updateMeetingStatusAction(meeting.id, "COMPLETED"))}>
                  <CheckCircle2 size={14} /> Terminer
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                <Edit3 size={14} />
              </Button>
              {meeting.status === "SCHEDULED" && (
                <Button size="sm" variant="ghost" onClick={() => run(() => updateMeetingStatusAction(meeting.id, "CANCELLED"))}>
                  <XCircle size={14} /> Annuler
                </Button>
              )}
              <Button size="sm" variant="ghost" className="text-rose-400" onClick={() => setDeleteOpen(true)} aria-label="Supprimer">
                <Trash2 size={14} />
              </Button>
            </>
          )}
        </div>
      </div>

      {myStatus && meeting.status === "SCHEDULED" && (
        <div className="flex flex-wrap items-center gap-3 bg-uec-surface border border-uec-border rounded-xl px-4 py-3">
          <span className="text-sm text-slate-300">
            Votre réponse : <Badge variant={ATTENDEE_STATUS_META[myStatus]?.variant}>{ATTENDEE_STATUS_META[myStatus]?.label}</Badge>
          </span>
          <div className="flex gap-2 ml-auto rtl:ml-0 rtl:mr-auto">
            <Button size="sm" variant={myStatus === "ACCEPTED" ? "primary" : "outline"} onClick={() => run(() => rsvpMeetingAction(meeting.id, "ACCEPTED"))}>
              Je participe
            </Button>
            <Button size="sm" variant={myStatus === "TENTATIVE" ? "primary" : "outline"} onClick={() => run(() => rsvpMeetingAction(meeting.id, "TENTATIVE"))}>
              Peut-être
            </Button>
            <Button size="sm" variant={myStatus === "DECLINED" ? "danger" : "outline"} onClick={() => run(() => rsvpMeetingAction(meeting.id, "DECLINED"))}>
              Décliner
            </Button>
          </div>
        </div>
      )}

      <div className="grid xl:grid-cols-[1fr_360px] gap-6">
        <div className="space-y-6 min-w-0">
          <div className="grid md:grid-cols-2 gap-6">
            <Section title={<span className="flex items-center gap-2"><Target size={14} className="text-uec-cyan" /> Objectifs</span>}>
              <p className="text-sm text-slate-300 whitespace-pre-wrap">{meeting.objectives || meeting.description || "—"}</p>
            </Section>
            <Section title={<span className="flex items-center gap-2"><ListOrdered size={14} className="text-uec-cyan" /> Ordre du jour</span>}>
              {meeting.agenda.length ? (
                <ol className="space-y-1.5">
                  {meeting.agenda.map((a, i) => (
                    <li key={i} className="text-sm text-slate-300 flex gap-2">
                      <span className="text-slate-500 w-4">{i + 1}.</span>
                      {a}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-slate-500">Non défini.</p>
              )}
            </Section>
          </div>

          <Section
            title="Compte rendu"
            description={minutes ? `Rédigé par ${minutes.recorded_by_name ?? "—"} · ${formatShortDate(minutes.updated_at, true)}` : undefined}
            actions={
              canManage && (
                <Button size="sm" onClick={() => run(() => saveMinutesAction(meeting.id, minutesText))} isLoading={isPending} disabled={minutesText.trim().length < 3}>
                  Enregistrer
                </Button>
              )
            }
          >
            {canManage ? (
              <textarea
                className={cn(inputClass, "min-h-[180px] font-normal leading-relaxed")}
                value={minutesText}
                onChange={(e) => setMinutesText(e.target.value)}
                placeholder="Points abordés, échanges, conclusions…"
              />
            ) : (
              <p className="text-sm text-slate-300 whitespace-pre-wrap">{minutes?.content || "Le compte rendu n'a pas encore été publié."}</p>
            )}
          </Section>

          <Section
            title={`Décisions (${decisions.length})`}
            description="Chaque décision a un responsable ; l'assistant la transforme en tâche suivie."
            actions={
              canManage &&
              generatable.length > 0 && (
                <Button
                  size="sm"
                  variant="cyan"
                  disabled={!selected.length}
                  isLoading={isPending}
                  onClick={() => run(() => generateTasksFromDecisionsAction(meeting.id, selected), () => setSelected([]))}
                >
                  <Sparkles size={13} /> Générer {selected.length || ""} tâche(s)
                </Button>
              )
            }
          >
            <div className="space-y-2.5">
              {decisions.map((d) => {
                const meta = DECISION_STATUS_META[d.status];
                const checkable = canManage && !d.task_id && d.status !== "CANCELLED";
                const checked = selected.includes(d.id);
                return (
                  <div key={d.id} className={cn("rounded-lg border p-3 flex gap-3", d.overdue ? "border-rose-500/40 bg-rose-500/5" : "border-uec-border bg-uec-bg")}>
                    {checkable ? (
                      <button
                        type="button"
                        onClick={() => setSelected((s) => (checked ? s.filter((x) => x !== d.id) : [...s, d.id]))}
                        className="text-slate-400 hover:text-white mt-0.5"
                        aria-label="Sélectionner la décision"
                      >
                        {checked ? <SquareCheck size={16} className="text-uec-cyan" /> : <Square size={16} />}
                      </button>
                    ) : (
                      <CheckCircle2 size={16} className={cn("mt-0.5", d.status === "DONE" ? "text-emerald-400" : "text-slate-600")} />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white">{d.content}</p>
                      <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px] text-slate-400">
                        <Badge variant={meta?.variant}>{meta?.label ?? d.status}</Badge>
                        <span>Responsable : {d.responsible_name ?? "—"}</span>
                        {d.due_date && (
                          <span className={cn(d.overdue && "text-rose-400 font-semibold inline-flex items-center gap-1")}>
                            {d.overdue && <AlertTriangle size={10} />} Échéance {formatShortDate(d.due_date)}
                          </span>
                        )}
                        {d.task_id && (
                          <Link href={`/dashboard/tasks/${d.task_id}`} className="text-uec-cyan hover:underline">
                            Tâche : {d.task_status ? statusMeta(d.task_status).label : "ouvrir"}
                          </Link>
                        )}
                      </div>
                    </div>
                    <div className="flex items-start gap-1">
                      {!d.task_id && d.status !== "DONE" && (canManage || d.responsible_id === currentUserId) && (
                        <Button size="sm" variant="ghost" onClick={() => run(() => updateDecisionAction(d.id, { status: "DONE" }))}>
                          Exécutée
                        </Button>
                      )}
                      {canManage && (
                        <Button size="icon" variant="ghost" onClick={() => run(() => deleteDecisionAction(d.id))} aria-label="Supprimer la décision">
                          <Trash2 size={13} />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
              {decisions.length === 0 && <p className="text-sm text-slate-500">Aucune décision enregistrée.</p>}

              {canManage && (
                <form
                  className="grid sm:grid-cols-[1fr_180px_150px_auto] gap-2 pt-3 border-t border-uec-border"
                  onSubmit={(e) => {
                    e.preventDefault();
                    run(() => addDecisionAction(meeting.id, decisionForm), () => setDecisionForm({ content: "", responsible_id: "", due_date: "" }));
                  }}
                >
                  <input className={inputClass} placeholder="Nouvelle décision…" value={decisionForm.content} onChange={(e) => setDecisionForm({ ...decisionForm, content: e.target.value })} />
                  <select className={inputClass} value={decisionForm.responsible_id} onChange={(e) => setDecisionForm({ ...decisionForm, responsible_id: e.target.value })} aria-label="Responsable">
                    <option value="">Responsable…</option>
                    {responsibleOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.full_name}
                      </option>
                    ))}
                  </select>
                  <input type="date" className={inputClass} value={decisionForm.due_date} onChange={(e) => setDecisionForm({ ...decisionForm, due_date: e.target.value })} aria-label="Échéance" />
                  <Button type="submit" disabled={decisionForm.content.trim().length < 2}>
                    <Plus size={14} /> Ajouter
                  </Button>
                </form>
              )}
            </div>
          </Section>

          <Section
            title={`Fichiers (${documents.length})`}
            actions={<UploadButton context={{ meeting_id: meeting.id, department_id: meeting.department_id }} onUploaded={() => router.refresh()} />}
          >
            {documents.length === 0 ? (
              <p className="text-sm text-slate-500">Présentations, PV signés, photos… (50 Mo max par fichier).</p>
            ) : (
              <ul className="divide-y divide-uec-border">
                {documents.map((d) => (
                  <li key={d.id} className="py-2.5 flex items-center gap-3">
                    <span className="h-9 w-9 rounded-lg bg-uec-elevated border border-uec-border flex items-center justify-center text-[10px] font-bold text-slate-300">
                      {fileTypeLabel(d.mime_type, d.file_name)}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-white truncate">{d.title}</p>
                      <p className="text-[11px] text-slate-500">{formatBytes(d.file_size)}</p>
                    </div>
                    <Button variant="ghost" size="icon" onClick={() => setPreview({ id: d.id, title: d.title, mime_type: d.mime_type })} aria-label="Aperçu">
                      <Eye size={15} />
                    </Button>
                    <Button variant="ghost" size="icon" onClick={() => downloadDocument(d.id)} aria-label="Télécharger">
                      <Download size={15} />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <Section
          title={`Participants (${attendees.length})`}
          actions={
            canManage &&
            meeting.status !== "SCHEDULED" && (
              <Button
                size="sm"
                onClick={() =>
                  run(() =>
                    markAttendanceAction(
                      meeting.id,
                      Object.entries(attendance)
                        .filter(([, s]) => ["ATTENDED", "ABSENT", "EXCUSED"].includes(s))
                        .map(([user_id, status]) => ({ user_id, status: status as "ATTENDED" | "ABSENT" | "EXCUSED" }))
                    )
                  )
                }
              >
                Enregistrer
              </Button>
            )
          }
          bodyClassName="space-y-2.5"
          className="h-fit"
        >
          {attendees.map((a) => {
            const meta = ATTENDEE_STATUS_META[attendance[a.user_id] ?? a.status];
            return (
              <div key={a.user_id} className="flex items-center gap-2.5">
                <Avatar name={a.full_name} src={a.avatar_url} size="sm" />
                <div className="flex-1 min-w-0">
                  <Link href={`/dashboard/users/${a.user_id}`} className="text-sm text-white hover:text-uec-red truncate block">
                    {a.full_name}
                  </Link>
                  <p className="text-[11px] text-slate-500 truncate">{a.job_title ?? "—"}</p>
                </div>
                {canManage && meeting.status !== "SCHEDULED" ? (
                  <select
                    className="bg-uec-bg border border-uec-border rounded-md text-xs text-white px-1.5 py-1"
                    value={attendance[a.user_id]}
                    onChange={(e) => setAttendance({ ...attendance, [a.user_id]: e.target.value })}
                    aria-label={`Présence de ${a.full_name}`}
                  >
                    {["ATTENDED", "ABSENT", "EXCUSED", "ACCEPTED", "INVITED", "DECLINED", "TENTATIVE"].map((s) => (
                      <option key={s} value={s}>
                        {ATTENDEE_STATUS_META[s].label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Badge variant={meta?.variant}>{meta?.label}</Badge>
                )}
              </div>
            );
          })}
        </Section>
      </div>

      {canManage && (
        <MeetingFormModal
          isOpen={editOpen}
          onClose={() => setEditOpen(false)}
          initial={{
            id: meeting.id,
            title: meeting.title,
            description: meeting.description ?? "",
            department_id: meeting.department_id ?? "",
            scheduled_at: meeting.scheduled_at,
            duration_min: meeting.duration_min,
            location: meeting.location ?? "",
            meeting_link: meeting.meeting_link ?? "",
            agenda: meeting.agenda,
            objectives: meeting.objectives ?? "",
            participant_ids: attendees.map((a) => a.user_id),
          }}
          departments={departments}
          people={people}
          allowedDepartmentIds={allowedDepartmentIds}
          allowGeneral={isExecutive}
        />
      )}
      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Supprimer la réunion ?"
        description="Les participants, le compte rendu et les décisions associées seront supprimés."
        confirmLabel="Supprimer"
        onConfirm={async () => {
          const res = await deleteMeetingAction(meeting.id);
          showToast(res.message, res.success ? "success" : "error");
          if (res.success) router.push("/dashboard/meetings");
        }}
      />
      <DocumentPreviewModal target={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
