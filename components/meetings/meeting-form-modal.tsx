"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, PersonPicker, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { checkMeetingConflictsAction, createMeetingAction, updateMeetingAction, type ConflictItem } from "@/app/actions/meetings";
import type { DepartmentLite, PersonLite } from "@/lib/data/people";
import { formatShortDate } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { AlertTriangle, CheckCircle2, Loader2, Plus, X, Users } from "lucide-react";

export interface MeetingFormValues {
  id?: string;
  title: string;
  description: string;
  department_id: string;
  scheduled_at: string;
  duration_min: number;
  location: string;
  meeting_link: string;
  agenda: string[];
  objectives: string;
  participant_ids: string[];
}

function toLocalInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function MeetingFormModal({
  isOpen,
  onClose,
  initial,
  departments,
  people,
  allowedDepartmentIds,
  allowGeneral,
}: {
  isOpen: boolean;
  onClose: () => void;
  initial?: Partial<MeetingFormValues> | null;
  departments: DepartmentLite[];
  people: PersonLite[];
  allowedDepartmentIds: string[];
  allowGeneral: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const isEdit = Boolean(initial?.id);

  const defaults = useMemo<MeetingFormValues>(() => {
    const next = new Date();
    next.setDate(next.getDate() + 1);
    next.setHours(10, 0, 0, 0);
    return {
      title: initial?.title ?? "",
      description: initial?.description ?? "",
      department_id: initial?.department_id ?? (allowGeneral ? "" : allowedDepartmentIds[0] ?? ""),
      scheduled_at: toLocalInput(initial?.scheduled_at) || toLocalInput(next.toISOString()),
      duration_min: initial?.duration_min ?? 60,
      location: initial?.location ?? "",
      meeting_link: initial?.meeting_link ?? "",
      agenda: initial?.agenda?.length ? initial.agenda : [""],
      objectives: initial?.objectives ?? "",
      participant_ids: initial?.participant_ids ?? [],
    };
  }, [initial, allowGeneral, allowedDepartmentIds]);

  const [form, setForm] = useState(defaults);
  const [conflicts, setConflicts] = useState<ConflictItem[]>([]);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (isOpen) setForm(defaults);
  }, [isOpen, defaults]);

  const set = <K extends keyof MeetingFormValues>(k: K, v: MeetingFormValues[K]) => setForm((f) => ({ ...f, [k]: v }));

  // Conflict detection (planning)
  useEffect(() => {
    if (!isOpen || !form.scheduled_at || form.participant_ids.length === 0) {
      setConflicts([]);
      return;
    }
    const t = window.setTimeout(async () => {
      setChecking(true);
      const res = await checkMeetingConflictsAction({
        participant_ids: form.participant_ids,
        scheduled_at: new Date(form.scheduled_at).toISOString(),
        duration_min: form.duration_min,
        exclude_meeting_id: initial?.id ?? null,
      });
      setConflicts(res.success && res.data ? res.data : []);
      setChecking(false);
    }, 400);
    return () => window.clearTimeout(t);
  }, [isOpen, form.participant_ids, form.scheduled_at, form.duration_min, initial?.id]);

  const addWholeDepartment = () => {
    if (!form.department_id) return;
    const ids = people.filter((p) => p.department_ids.includes(form.department_id)).map((p) => p.id);
    set("participant_ids", Array.from(new Set([...form.participant_ids, ...ids])));
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      ...form,
      department_id: form.department_id || null,
      scheduled_at: new Date(form.scheduled_at).toISOString(),
      agenda: form.agenda.map((a) => a.trim()).filter(Boolean),
    };
    startTransition(async () => {
      const res = isEdit && initial?.id ? await updateMeetingAction(initial.id, payload) : await createMeetingAction(payload);
      showToast(res.message, res.success ? "success" : "error");
      if (!res.success) return;
      onClose();
      const newId = (res.data as { id?: string } | undefined)?.id;
      if (!isEdit && newId) router.push(`/dashboard/meetings/${newId}`);
      else router.refresh();
    });
  };

  const departmentOptions = departments.filter((d) => allowedDepartmentIds.includes(d.id));

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? "Modifier la réunion" : "Planifier une réunion"} maxWidth="3xl">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Titre" required>
          <input className={inputClass} value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={200} autoFocus />
        </Field>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label="Date & heure" required>
            <input type="datetime-local" className={inputClass} value={form.scheduled_at} onChange={(e) => set("scheduled_at", e.target.value)} />
          </Field>
          <Field label="Durée (minutes)">
            <select className={inputClass} value={form.duration_min} onChange={(e) => set("duration_min", Number(e.target.value))}>
              {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
                <option key={m} value={m}>
                  {m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60}` : ""}` : `${m} min`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Département">
            <select className={inputClass} value={form.department_id} onChange={(e) => set("department_id", e.target.value)}>
              {allowGeneral && <option value="">Réunion générale (tous départements)</option>}
              {departmentOptions.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Lieu">
            <input className={inputClass} value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Salle, adresse…" />
          </Field>
          <Field label="Lien visio">
            <input className={inputClass} value={form.meeting_link} onChange={(e) => set("meeting_link", e.target.value)} placeholder="https://meet.google.com/…" />
          </Field>
        </div>
        <Field label="Objectifs">
          <textarea className={cn(inputClass, "min-h-[60px]")} value={form.objectives} onChange={(e) => set("objectives", e.target.value)} />
        </Field>
        <Field label="Ordre du jour">
          <div className="space-y-2">
            {form.agenda.map((item, i) => (
              <div key={i} className="flex gap-2 items-center">
                <span className="text-xs text-slate-500 w-5 text-right">{i + 1}.</span>
                <input className={inputClass} value={item} onChange={(e) => set("agenda", form.agenda.map((a, j) => (j === i ? e.target.value : a)))} />
                {form.agenda.length > 1 && (
                  <button type="button" onClick={() => set("agenda", form.agenda.filter((_, j) => j !== i))} className="text-slate-500 hover:text-rose-400" aria-label="Retirer le point">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            <button type="button" onClick={() => set("agenda", [...form.agenda, ""])} className="text-xs text-uec-cyan hover:underline inline-flex items-center gap-1">
              <Plus size={12} /> Ajouter un point
            </button>
          </div>
        </Field>
        <Field label={`Participants (${form.participant_ids.length})`}>
          <div className="space-y-2">
            {form.department_id && (
              <button type="button" onClick={addWholeDepartment} className="text-xs text-uec-cyan hover:underline inline-flex items-center gap-1">
                <Users size={12} /> Inviter tout le département
              </button>
            )}
            <PersonPicker people={people} value={form.participant_ids} onChange={(v) => set("participant_ids", v)} max={100} />
          </div>
        </Field>

        <div
          className={cn(
            "rounded-lg border p-3 text-xs",
            conflicts.length ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-uec-border bg-uec-bg text-slate-400"
          )}
        >
          {checking ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 size={12} className="animate-spin" /> Vérification des conflits de planning…
            </span>
          ) : conflicts.length ? (
            <div className="space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle size={13} /> {conflicts.length} conflit(s) de planning détecté(s)
              </p>
              <ul className="space-y-0.5">
                {conflicts.slice(0, 8).map((c, i) => (
                  <li key={i}>
                    • {c.full_name} — {c.conflict_type === "MEETING" ? "réunion" : "deadline critique"} « {c.label} » ({formatShortDate(c.starts_at, true)})
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 size={13} className="text-emerald-400" /> Aucun conflit détecté pour les participants sélectionnés.
            </span>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-uec-border">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" isLoading={isPending} disabled={form.title.trim().length < 3}>
            {isEdit ? "Enregistrer" : "Planifier"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
