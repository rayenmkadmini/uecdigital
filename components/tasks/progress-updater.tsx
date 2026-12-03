"use client";

import React, { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageSquarePlus, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { updateTaskProgressAction } from "@/app/actions/tasks";
import { cn } from "@/lib/utils";

const STEPS = [0, 25, 50, 75, 100];

export function progressTone(v: number) {
  return v >= 100 ? "text-emerald-400" : v >= 60 ? "text-sky-400" : v >= 30 ? "text-amber-400" : "text-slate-300";
}

/**
 * Report the progress of a task in one tap: quick steps (0-25-50-75-100 %),
 * fine tuning with the slider and an optional note published as a comment
 * (the person who handed out the task is notified).
 */
export function ProgressUpdater({
  taskId,
  value: initial,
  onSaved,
  compact = false,
  className,
}: {
  taskId: string;
  value: number;
  onSaved?: (progress: number) => void;
  compact?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  const [isPending, startTransition] = useTransition();

  // Follow server refreshes
  useEffect(() => {
    setSaved(initial);
    setValue(initial);
  }, [initial]);

  const dirty = value !== saved || note.trim().length > 0;

  const save = () =>
    startTransition(async () => {
      const res = await updateTaskProgressAction(taskId, value, note.trim() || null);
      showToast(res.message, res.success ? "success" : "error");
      if (!res.success) return;
      setSaved(value);
      setNote("");
      setNoteOpen(false);
      onSaved?.(value);
      router.refresh();
    });

  return (
    <div className={cn("space-y-2.5", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-semibold text-slate-400">Avancement</span>
        <span className={cn("text-sm font-bold tabular-nums", progressTone(value))}>
          {value} %{value !== saved && <span className="ms-1 text-[10px] font-semibold text-slate-500">(non enregistré)</span>}
        </span>
      </div>
      <Progress value={value} size={compact ? "sm" : "md"} />

      <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="Paliers d'avancement">
        {STEPS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={isPending}
            onClick={() => setValue(s)}
            aria-pressed={value === s}
            className={cn(
              "rounded-lg border py-1.5 text-xs font-bold tabular-nums transition-colors disabled:opacity-60",
              value === s
                ? "border-uec-red bg-uec-red text-on-accent"
                : "border-uec-border bg-uec-bg text-slate-300 hover:border-uec-red/50 hover:text-white"
            )}
          >
            {s}%
          </button>
        ))}
      </div>

      {!compact && (
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={value}
          disabled={isPending}
          onChange={(e) => setValue(Number(e.target.value))}
          className="w-full accent-[#CC0F18]"
          aria-label="Ajuster l'avancement"
        />
      )}

      {noteOpen ? (
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={1000}
          rows={2}
          autoFocus
          placeholder="Ce qui a été fait, prochaine étape ou point bloquant…"
          className="w-full resize-none rounded-lg border border-uec-border bg-uec-bg px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-uec-red/60 focus:outline-none focus:ring-2 focus:ring-uec-red/20"
        />
      ) : null}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setNoteOpen((o) => !o)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <MessageSquarePlus size={14} />
          {noteOpen ? "Sans note" : "Ajouter une note"}
        </button>
        <Button size="sm" className="ms-auto" disabled={!dirty || isPending} isLoading={isPending} onClick={save}>
          <Save size={14} /> Enregistrer
        </Button>
      </div>
    </div>
  );
}
