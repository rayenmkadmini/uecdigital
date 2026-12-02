"use client";

import React, { useEffect, useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Field, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { submitDeliverableAction } from "@/app/actions/tasks";
import { Link2, Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";

/** Deposit a deliverable → task goes to "En validation". */
export function DeliverableModal({
  task,
  onClose,
  onSubmitted,
}: {
  task: { id: string; title: string } | null;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [links, setLinks] = useState<string[]>([""]);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (task) {
      setTitle(`Livrable — ${task.title}`.slice(0, 200));
      setDescription("");
      setLinks([""]);
    }
  }, [task]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    const urls = links.map((l) => l.trim()).filter(Boolean);
    startTransition(async () => {
      const res = await submitDeliverableAction(task.id, title, description, urls);
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) {
        onClose();
        onSubmitted?.();
      }
    });
  };

  return (
    <Modal isOpen={Boolean(task)} onClose={onClose} title="Envoyer en validation" description={task?.title} maxWidth="lg">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Titre du livrable" required>
          <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Description" required hint="Ce qui a été réalisé, points d'attention pour le relecteur.">
          <textarea className={cn(inputClass, "min-h-[100px]")} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Liens (Drive, Figma, WeTransfer…)" hint="Les fichiers peuvent aussi être ajoutés dans les pièces jointes de la tâche.">
          <div className="space-y-2">
            {links.map((l, i) => (
              <div key={i} className="flex gap-2">
                <div className="relative flex-1">
                  <Link2 size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                  <input
                    className={cn(inputClass, "pl-8")}
                    value={l}
                    placeholder="https://…"
                    onChange={(e) => setLinks(links.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                </div>
                {links.length > 1 && (
                  <button type="button" onClick={() => setLinks(links.filter((_, j) => j !== i))} className="text-slate-400 hover:text-rose-400 px-2" aria-label="Retirer le lien">
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
            {links.length < 10 && (
              <button type="button" onClick={() => setLinks([...links, ""])} className="text-xs text-uec-cyan hover:underline inline-flex items-center gap-1">
                <Plus size={12} /> Ajouter un lien
              </button>
            )}
          </div>
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" isLoading={isPending} disabled={description.trim().length < 3 || title.trim().length < 3}>
            Soumettre
          </Button>
        </div>
      </form>
    </Modal>
  );
}

/** Ask for a mandatory reason (refusal / revision request). */
export function ReasonModal({
  open,
  title,
  description,
  confirmLabel = "Confirmer",
  danger = true,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description?: string;
  confirmLabel?: string;
  danger?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void> | void;
}) {
  const [reason, setReason] = useState("");
  const [isPending, startTransition] = useTransition();
  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  return (
    <Modal isOpen={open} onClose={onClose} title={title} description={description} maxWidth="md">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            await onConfirm(reason.trim());
          });
        }}
        className="space-y-4"
      >
        <Field label="Motif" required>
          <textarea className={cn(inputClass, "min-h-[100px]")} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus maxLength={1000} />
        </Field>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button type="submit" variant={danger ? "danger" : "primary"} isLoading={isPending} disabled={reason.trim().length < 3}>
            {confirmLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
