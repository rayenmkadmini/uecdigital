"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { ReasonModal } from "@/components/tasks/workflow-modals";
import { reviewTaskAction } from "@/app/actions/tasks";
import { formatShortDate, priorityMeta, relativeTime, statusMeta } from "@/lib/labels";
import type { ValidationQueueItem } from "@/lib/data/tasks";
import { CheckCircle2, ShieldCheck, Undo2, XCircle, Link2, Layers } from "lucide-react";

export function ValidationQueue({
  items,
  isExecutive,
  managedDepartmentIds,
}: {
  items: ValidationQueueItem[];
  isExecutive: boolean;
  managedDepartmentIds: string[];
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [reasonFor, setReasonFor] = useState<{ id: string; title: string; kind: "REVISION" | "REJECT" } | null>(null);

  const act = (id: string, decision: "FORWARD" | "APPROVE") =>
    startTransition(async () => {
      const res = await reviewTaskAction(id, decision, decision === "APPROVE" ? "Validé." : "Validé par le chef de département.");
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) router.refresh();
    });

  const headQueue = items.filter((i) => i.task.status !== "SUPER_ADMIN_APPROVAL");
  const finalQueue = items.filter((i) => i.task.status === "SUPER_ADMIN_APPROVAL");

  const renderItem = ({ task, submission }: ValidationQueueItem) => {
    const head = isExecutive || managedDepartmentIds.includes(task.department_id);
    const canForward = head && !isExecutive && task.status !== "SUPER_ADMIN_APPROVAL";
    const canApprove = isExecutive;
    const canRevise = (head && task.status !== "SUPER_ADMIN_APPROVAL") || isExecutive;
    return (
      <div key={task.id} className="bg-uec-surface border border-uec-border rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/dashboard/tasks/${task.id}`} className="text-base font-semibold text-white hover:text-uec-red">
              {task.title}
            </Link>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: task.department_color }} />
                {task.department_name}
              </span>
              <Badge variant={statusMeta(task.status).variant}>{statusMeta(task.status).label}</Badge>
              <Badge variant={priorityMeta(task.priority).variant}>{priorityMeta(task.priority).label}</Badge>
              <span className="inline-flex items-center gap-1">
                <Layers size={11} /> complexité {task.complexity}/5
              </span>
              {task.deadline && <span>Deadline {formatShortDate(task.deadline, true)}</span>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {canForward && (
              <Button size="sm" onClick={() => act(task.id, "FORWARD")} isLoading={isPending}>
                <ShieldCheck size={14} /> Valider & transmettre
              </Button>
            )}
            {canApprove && (
              <Button size="sm" onClick={() => act(task.id, "APPROVE")} isLoading={isPending}>
                <CheckCircle2 size={14} /> Valider définitivement
              </Button>
            )}
            {canRevise && submission && (
              <Button size="sm" variant="outline" onClick={() => setReasonFor({ id: task.id, title: task.title, kind: "REVISION" })}>
                <Undo2 size={14} /> Révision
              </Button>
            )}
            {canRevise && (
              <Button size="sm" variant="ghost" className="text-rose-400" onClick={() => setReasonFor({ id: task.id, title: task.title, kind: "REJECT" })}>
                <XCircle size={14} /> Refuser
              </Button>
            )}
          </div>
        </div>
        {submission ? (
          <div className="rounded-lg bg-uec-bg border border-uec-border p-3">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <Avatar name={submission.submitter_name} size="xs" />
              <span className="text-slate-200 font-semibold">{submission.submitter_name}</span>
              <span>· v{submission.version} · {relativeTime(submission.created_at)}</span>
            </div>
            <p className="text-sm text-white font-medium mt-2">{submission.title}</p>
            <p className="text-sm text-slate-300 whitespace-pre-wrap mt-1">{submission.description}</p>
            {submission.file_urls.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-2">
                {submission.file_urls.map((u) => (
                  <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="text-xs text-uec-cyan hover:underline inline-flex items-center gap-1 max-w-[280px] truncate">
                    <Link2 size={11} /> {u.replace(/^https?:\/\//, "")}
                  </a>
                ))}
              </div>
            )}
            {submission.coordinateur_notes && (
              <p className="text-xs text-slate-400 mt-2">
                <span className="font-semibold text-slate-300">Avis du chef de département :</span> {submission.coordinateur_notes}
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Aucun livrable attaché.</p>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <ShieldCheck className="text-uec-red" size={24} /> Validations
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Circuit : collaborateur → chef de département → validation finale (Super Admin / Manager général). Chaque décision est notifiée et journalisée.
        </p>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="Rien à valider" description="Tous les livrables ont été traités." />
      ) : (
        <>
          {headQueue.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Chez le chef de département ({headQueue.length})</h2>
              {headQueue.map(renderItem)}
            </div>
          )}
          {finalQueue.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Validation finale ({finalQueue.length})</h2>
              {finalQueue.map(renderItem)}
            </div>
          )}
        </>
      )}
      <ReasonModal
        open={Boolean(reasonFor)}
        title={reasonFor?.kind === "REJECT" ? "Refuser la tâche" : "Demander une révision"}
        description={reasonFor?.title}
        confirmLabel={reasonFor?.kind === "REJECT" ? "Refuser" : "Demander la révision"}
        danger={reasonFor?.kind === "REJECT"}
        onClose={() => setReasonFor(null)}
        onConfirm={async (r) => {
          if (!reasonFor) return;
          const res = await reviewTaskAction(reasonFor.id, reasonFor.kind, r);
          showToast(res.message, res.success ? "success" : "error");
          if (res.success) {
            setReasonFor(null);
            router.refresh();
          }
        }}
      />
    </div>
  );
}
