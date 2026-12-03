"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ChipsInput, Field, PersonPicker, Segmented, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { COMPLEXITY_LABELS, PRIORITY_META, type TaskPriority } from "@/lib/labels";
import {
  createTaskAction,
  getAssignmentSuggestionsAction,
  updateTaskAction,
  type AssigneeSuggestion,
} from "@/app/actions/tasks";
import type { TaskListItem } from "@/lib/data/tasks";
import type { DepartmentLite, PersonLite, ProjectLite } from "@/lib/data/people";
import { Sparkles, Loader2, UserPlus, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  task?: TaskListItem | null;
  departments: DepartmentLite[];
  projects: ProjectLite[];
  people: PersonLite[];
  manageableDepartmentIds: string[];
  defaults?: Partial<{
    department_id: string;
    title: string;
    description: string;
    deadline: string;
    assignee_ids: string[];
    meeting_decision_id: string;
  }>;
  onSaved?: (id: string) => void;
}

const SKILL_SUGGESTIONS = [
  "rédaction", "seo", "journalisme", "interviews", "traduction ar/fr", "storytelling",
  "affiches", "photoshop", "illustrator", "figma", "ui", "branding", "motion", "after effects",
  "photographie", "vidéo", "montage", "premiere pro", "lightroom", "réseaux sociaux", "publication", "planning",
];

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TaskFormModal({
  isOpen,
  onClose,
  task,
  departments,
  projects,
  people,
  manageableDepartmentIds,
  defaults,
  onSaved,
}: TaskFormModalProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const isEdit = Boolean(task);
  const allowedDepartments = useMemo(
    () => departments.filter((d) => manageableDepartmentIds.includes(d.id) || d.id === task?.department_id),
    [departments, manageableDepartmentIds, task?.department_id]
  );

  const initial = useMemo(
    () => ({
      title: task?.title ?? defaults?.title ?? "",
      description: task?.description ?? defaults?.description ?? "",
      acceptance_criteria: task?.acceptance_criteria ?? "",
      department_id: task?.department_id ?? defaults?.department_id ?? allowedDepartments[0]?.id ?? "",
      project_id: task?.project_id ?? "",
      priority: (task?.priority ?? "MEDIUM") as TaskPriority,
      complexity: task?.complexity ?? 2,
      estimated_hours: task?.estimated_hours != null ? String(task.estimated_hours) : "",
      start_date: task?.start_date ?? "",
      deadline: toLocalInput(task?.deadline ?? defaults?.deadline),
      required_skills: task?.required_skills ?? [],
      assignee_ids: task?.assignees.map((a) => a.user_id) ?? defaults?.assignee_ids ?? [],
    }),
    [task, defaults, allowedDepartments]
  );

  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [suggestions, setSuggestions] = useState<AssigneeSuggestion[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (isOpen) {
      setForm(initial);
      setErrors({});
    }
  }, [isOpen, initial]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  // Smart assignment suggestions (debounced)
  useEffect(() => {
    if (!isOpen || !form.department_id) return;
    const id = window.setTimeout(async () => {
      setLoadingSuggestions(true);
      const res = await getAssignmentSuggestionsAction({
        department_id: form.department_id,
        required_skills: form.required_skills,
        deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
        complexity: form.complexity,
      });
      setSuggestions(res.success && res.data ? res.data : []);
      setLoadingSuggestions(false);
    }, 350);
    return () => window.clearTimeout(id);
  }, [isOpen, form.department_id, form.required_skills, form.deadline, form.complexity]);

  const deptProjects = projects.filter((p) => p.department_id === form.department_id || p.id === form.project_id);
  const deptPeople = useMemo(() => {
    // Department members first, then the staff (tasks handed out by the administration), then everybody else
    const inDept = people.filter((p) => p.department_ids.includes(form.department_id));
    const staff = people.filter((p) => !p.department_ids.includes(form.department_id) && p.role === "STAFF");
    const others = people.filter(
      (p) => !p.department_ids.includes(form.department_id) && p.role !== "SUPER_ADMIN" && p.role !== "STAFF"
    );
    return [...inDept, ...staff, ...others];
  }, [people, form.department_id]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (form.title.trim().length < 3) nextErrors.title = "3 caractères minimum";
    if (!form.department_id) nextErrors.department_id = "Choisissez un département";
    if (form.deadline && form.start_date && new Date(form.deadline) < new Date(`${form.start_date}T00:00:00`)) {
      nextErrors.deadline = "La deadline précède la date de début";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = {
      title: form.title,
      description: form.description,
      acceptance_criteria: form.acceptance_criteria,
      department_id: form.department_id,
      project_id: form.project_id || null,
      priority: form.priority,
      complexity: form.complexity,
      estimated_hours: form.estimated_hours === "" ? null : Number(form.estimated_hours),
      start_date: form.start_date || null,
      deadline: form.deadline ? new Date(form.deadline).toISOString() : null,
      required_skills: form.required_skills,
      assignee_ids: form.assignee_ids,
      ...(defaults?.meeting_decision_id && !isEdit ? { meeting_decision_id: defaults.meeting_decision_id } : {}),
    };

    startTransition(async () => {
      const res = isEdit && task ? await updateTaskAction(task.id, payload) : await createTaskAction(payload);
      if (!res.success) {
        showToast(res.message, "error");
        return;
      }
      showToast(res.message, "success");
      const id = isEdit && task ? task.id : (res.data as { id: string } | undefined)?.id;
      onClose();
      if (id) onSaved?.(id);
      router.refresh();
    });
  };

  const overloaded = form.assignee_ids
    .map((id) => suggestions.find((s) => s.user_id === id))
    .filter((s): s is AssigneeSuggestion => Boolean(s && (s.load_ratio > 1 || s.conflicts > 0)));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? "Modifier la tâche" : "Nouvelle tâche"}
      description="Planifiez, estimez la complexité et attribuez la tâche aux bonnes personnes."
      maxWidth="4xl"
    >
      <form onSubmit={submit} className="grid lg:grid-cols-[1fr_300px] gap-6">
        <div className="space-y-4">
          <Field label="Titre" required error={errors.title}>
            <input className={inputClass} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Ex. Affiche officielle du derby" maxLength={200} autoFocus />
          </Field>
          <Field label="Description détaillée">
            <textarea className={cn(inputClass, "min-h-[90px]")} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Contexte, attendus, ressources…" />
          </Field>
          <Field label="Critères de validation" hint="Ce qui permettra au responsable de valider le livrable.">
            <textarea className={cn(inputClass, "min-h-[60px]")} value={form.acceptance_criteria} onChange={(e) => set("acceptance_criteria", e.target.value)} />
          </Field>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Département" required error={errors.department_id}>
              <select className={inputClass} value={form.department_id} onChange={(e) => setForm((f) => ({ ...f, department_id: e.target.value, project_id: "" }))}>
                {allowedDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Projet">
              <select className={inputClass} value={form.project_id} onChange={(e) => set("project_id", e.target.value)}>
                <option value="">— Aucun projet —</option>
                {deptProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.code})
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Priorité">
            <Segmented
              value={form.priority}
              onChange={(v) => set("priority", v)}
              options={(Object.keys(PRIORITY_META) as TaskPriority[]).map((p) => ({ value: p, label: PRIORITY_META[p].label }))}
            />
          </Field>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={`Complexité : ${form.complexity}/5 — ${COMPLEXITY_LABELS[form.complexity]}`} hint="Pondère l'évaluation (charge réelle, pas seulement le nombre).">
              <input type="range" min={1} max={5} step={1} value={form.complexity} onChange={(e) => set("complexity", Number(e.target.value))} className="w-full accent-[#CC0F18]" />
            </Field>
            <Field label="Charge estimée (heures)">
              <input type="number" min={0.5} max={1000} step={0.5} className={inputClass} value={form.estimated_hours} onChange={(e) => set("estimated_hours", e.target.value)} placeholder="Ex. 6" />
            </Field>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Date de début">
              <input type="date" className={inputClass} value={form.start_date} onChange={(e) => set("start_date", e.target.value)} />
            </Field>
            <Field label="Deadline" error={errors.deadline}>
              <input type="datetime-local" className={inputClass} value={form.deadline} onChange={(e) => set("deadline", e.target.value)} />
            </Field>
          </div>

          <Field label="Compétences requises" hint="Utilisées par l'attribution intelligente.">
            <ChipsInput value={form.required_skills} onChange={(v) => set("required_skills", v)} suggestions={SKILL_SUGGESTIONS} placeholder="Ex. photoshop, montage…" />
          </Field>

          <Field label="Responsable(s) & collaborateurs">
            <PersonPicker people={deptPeople} value={form.assignee_ids} onChange={(v) => set("assignee_ids", v)} />
          </Field>

          {overloaded.length > 0 && (
            <div className="flex gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              <span>
                Attention : {overloaded.map((o) => o.full_name).join(", ")} {overloaded.length > 1 ? "sont" : "est"} déjà très chargé(e)s ou en conflit de planning.
              </span>
            </div>
          )}
        </div>

        <aside className="space-y-3 lg:border-l lg:border-uec-border lg:pl-6">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-uec-red" />
            <h3 className="text-sm font-bold text-white">Attribution intelligente</h3>
            {loadingSuggestions && <Loader2 size={13} className="animate-spin text-slate-400" />}
          </div>
          <p className="text-[11px] text-slate-400">
            Classement selon le département, les compétences, la charge actuelle et les conflits autour de la deadline.
          </p>
          {suggestions.length === 0 && !loadingSuggestions ? (
            <p className="text-xs text-slate-500 border border-dashed border-uec-border rounded-lg p-4 text-center">
              Aucune suggestion pour ce département.
            </p>
          ) : (
            <ul className="space-y-2">
              {suggestions.map((s) => {
                const added = form.assignee_ids.includes(s.user_id);
                return (
                  <li key={s.user_id} className="border border-uec-border rounded-lg p-2.5 bg-uec-bg">
                    <div className="flex items-center gap-2">
                      <Avatar name={s.full_name} src={s.avatar_url} size="sm" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-white truncate">{s.full_name}</p>
                        <p className="text-[10px] text-slate-500 truncate">{s.job_title || s.department_name}</p>
                      </div>
                      <Badge variant={s.score >= 70 ? "success" : s.score >= 45 ? "blue" : "default"}>{Math.round(s.score)}</Badge>
                    </div>
                    <ul className="mt-1.5 space-y-0.5">
                      {s.reasons.map((r) => (
                        <li key={r} className="text-[10px] text-slate-400">• {r}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => set("assignee_ids", [...form.assignee_ids, s.user_id])}
                      className="mt-2 w-full inline-flex items-center justify-center gap-1 text-[11px] font-semibold rounded-md py-1 border border-uec-borderLight text-slate-300 hover:text-white hover:border-uec-red/50 disabled:opacity-50"
                    >
                      <UserPlus size={12} /> {added ? "Attribué(e)" : "Attribuer"}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="lg:col-span-2 flex justify-end gap-2 pt-2 border-t border-uec-border">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" isLoading={isPending}>
            {isEdit ? "Enregistrer" : "Créer la tâche"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
