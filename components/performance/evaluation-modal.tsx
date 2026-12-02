"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, Segmented, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { previewEvaluationAction, saveEvaluationAction, type EvaluationPreview } from "@/app/actions/evaluations";
import { periodRange } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Loader2, Star } from "lucide-react";

export interface EvaluablePerson {
  id: string;
  full_name: string;
  department_name?: string | null;
}

function Stars({ value, onChange, label }: { value: number | null; onChange: (v: number) => void; label: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-slate-300 w-28">{label}</span>
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            onClick={() => onChange(n)}
            className="p-0.5"
            aria-label={`${n} sur 5`}
          >
            <Star size={18} className={cn(value !== null && n <= value ? "fill-amber-400 text-amber-400" : "text-slate-600")} />
          </button>
        ))}
      </div>
    </div>
  );
}

export function EvaluationModal({
  isOpen,
  onClose,
  people,
  defaultUserId,
}: {
  isOpen: boolean;
  onClose: () => void;
  people: EvaluablePerson[];
  defaultUserId?: string | null;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const initial = useMemo(() => {
    const lw = periodRange("last_week");
    return {
      user_id: defaultUserId ?? people[0]?.id ?? "",
      period_type: "WEEKLY" as "WEEKLY" | "MONTHLY",
      period_start: lw.start,
      period_end: lw.end,
      quality_score: 3,
      collaboration_score: 3 as number | null,
      autonomy_score: 3 as number | null,
      strengths: "",
      improvements: "",
      comment: "",
    };
  }, [defaultUserId, people]);
  const [form, setForm] = useState(initial);
  const [preview, setPreview] = useState<EvaluationPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (isOpen) setForm(initial);
  }, [isOpen, initial]);

  const setPeriodType = (t: "WEEKLY" | "MONTHLY") => {
    const r = periodRange(t === "WEEKLY" ? "last_week" : "last_month");
    setForm((f) => ({ ...f, period_type: t, period_start: r.start, period_end: r.end }));
  };

  useEffect(() => {
    if (!isOpen || !form.user_id) return;
    const id = window.setTimeout(async () => {
      setLoadingPreview(true);
      const res = await previewEvaluationAction(form);
      setPreview(res.success ? res.data ?? null : null);
      setLoadingPreview(false);
    }, 300);
    return () => window.clearTimeout(id);
  }, [isOpen, form]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveEvaluationAction(form);
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) {
        onClose();
        router.refresh();
      }
    });
  };

  const m = preview?.metrics ?? {};
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Évaluation" description="Indicateurs objectifs pondérés par la complexité + appréciation du responsable." maxWidth="2xl">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Collaborateur">
            <select className={inputClass} value={form.user_id} onChange={(e) => setForm({ ...form, user_id: e.target.value })}>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} {p.department_name ? `— ${p.department_name}` : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Type">
            <Segmented
              value={form.period_type}
              onChange={setPeriodType}
              options={[
                { value: "WEEKLY", label: "Hebdomadaire" },
                { value: "MONTHLY", label: "Mensuelle" },
              ]}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Du">
            <input type="date" className={inputClass} value={form.period_start} onChange={(e) => setForm({ ...form, period_start: e.target.value })} />
          </Field>
          <Field label="Au">
            <input type="date" className={inputClass} value={form.period_end} onChange={(e) => setForm({ ...form, period_end: e.target.value })} />
          </Field>
        </div>

        <div className="rounded-xl border border-uec-border bg-uec-bg p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Indicateurs de la période</p>
            {loadingPreview && <Loader2 size={14} className="animate-spin text-slate-400" />}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
            <Metric label="Tâches terminées" value={m.tasks_completed} />
            <Metric label="Points (complexité)" value={m.completed_points} />
            <Metric label="À l'heure" value={m.on_time_rate} suffix="%" />
            <Metric label="1er passage" value={m.first_pass_rate} suffix="%" />
            <Metric label="En retard" value={m.overdue_open} />
            <Metric label="Présence réunions" value={m.attendance_rate} suffix="%" />
            <Metric label="Projets" value={m.projects_contributed} />
            <Metric label="Score objectif" value={preview?.objective_score ?? null} suffix="/100" strong />
          </div>
        </div>

        <div className="space-y-2">
          <Stars label="Qualité du travail" value={form.quality_score} onChange={(v) => setForm({ ...form, quality_score: v })} />
          <Stars label="Collaboration" value={form.collaboration_score} onChange={(v) => setForm({ ...form, collaboration_score: v })} />
          <Stars label="Autonomie" value={form.autonomy_score} onChange={(v) => setForm({ ...form, autonomy_score: v })} />
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Points forts">
            <textarea className={cn(inputClass, "min-h-[70px]")} value={form.strengths} onChange={(e) => setForm({ ...form, strengths: e.target.value })} />
          </Field>
          <Field label="Axes d'amélioration">
            <textarea className={cn(inputClass, "min-h-[70px]")} value={form.improvements} onChange={(e) => setForm({ ...form, improvements: e.target.value })} />
          </Field>
        </div>
        <Field label="Commentaire">
          <textarea className={cn(inputClass, "min-h-[60px]")} value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
        </Field>

        <div className="flex items-center justify-between pt-2 border-t border-uec-border">
          <p className="text-sm text-slate-300">
            Score final estimé : <span className="text-xl font-bold text-white">{preview ? Math.round(preview.final_score) : "—"}</span>
            <span className="text-slate-500">/100</span>
            <span className="block text-[11px] text-slate-500">60 % indicateurs objectifs · 40 % appréciation</span>
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" isLoading={isPending} disabled={!form.user_id}>
              Enregistrer
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Metric({ label, value, suffix, strong }: { label: string; value: number | null | undefined; suffix?: string; strong?: boolean }) {
  return (
    <div>
      <p className={cn("font-bold", strong ? "text-xl text-uec-red" : "text-lg text-white")}>
        {value === null || value === undefined ? "—" : `${Math.round(Number(value) * 10) / 10}${suffix ?? ""}`}
      </p>
      <p className="text-[10px] text-slate-500">{label}</p>
    </div>
  );
}
