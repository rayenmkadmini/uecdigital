"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { Badge } from "@/components/ui/badge";
import { AvatarStack } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { DeliverableModal, ReasonModal } from "@/components/tasks/workflow-modals";
import { moveTaskOnBoardAction, reviewTaskAction } from "@/app/actions/tasks";
import {
  BOARD_COLUMNS,
  formatShortDate,
  isOverdue,
  priorityMeta,
  statusMeta,
  taskPoints,
  type BoardColumn,
  type TaskStatus,
} from "@/lib/labels";
import type { TaskListItem } from "@/lib/data/tasks";
import { cn } from "@/lib/utils";
import { CalendarClock, GripVertical, MessageSquare, AlertTriangle, Layers } from "lucide-react";

const PLACEHOLDER_STATUS: Record<BoardColumn, TaskStatus> = {
  todo: "TODO",
  in_progress: "IN_PROGRESS",
  validation: "COORDINATOR_REVIEW",
  done: "APPROVED",
  refused: "REJECTED",
};

interface KanbanBoardProps {
  tasks: TaskListItem[];
  showRefused: boolean;
}

export function KanbanBoard({ tasks: initialTasks, showRefused }: KanbanBoardProps) {
  const router = useRouter();
  const { showToast } = useToast();
  const [tasks, setTasks] = useState(initialTasks);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [deliverableFor, setDeliverableFor] = useState<{ id: string; title: string } | null>(null);
  const [refuseFor, setRefuseFor] = useState<TaskListItem | null>(null);

  useEffect(() => setTasks(initialTasks), [initialTasks]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), // mouse only: on phones a swipe scrolls the board, a long-press drags (TouchSensor)
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 6 } }),
    useSensor(KeyboardSensor)
  );

  const columns = BOARD_COLUMNS.filter((c) => showRefused || c.id !== "refused");
  const grouped = useMemo(() => {
    const map: Record<BoardColumn, TaskListItem[]> = { todo: [], in_progress: [], validation: [], done: [], refused: [] };
    for (const t of tasks) map[statusMeta(t.status).column].push(t);
    for (const key of Object.keys(map) as BoardColumn[]) {
      map[key].sort((a, b) => {
        const pa = priorityMeta(a.priority).weight;
        const pb = priorityMeta(b.priority).weight;
        if (key !== "done" && pa !== pb) return pb - pa;
        const da = a.deadline ? new Date(a.deadline).getTime() : Infinity;
        const db = b.deadline ? new Date(b.deadline).getTime() : Infinity;
        return key === "done" ? db - da : da - db;
      });
    }
    return map;
  }, [tasks]);

  const activeTask = tasks.find((t) => t.id === activeId) || null;

  const setStatus = (id: string, status: TaskStatus) =>
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status, progress: status === "APPROVED" ? 100 : t.progress } : t)));

  const onDragStart = (e: DragStartEvent) => {
    setActiveId(String(e.active.id));
    document.body.classList.add("kanban-dragging");
  };

  const onDragEnd = async (e: DragEndEvent) => {
    setActiveId(null);
    document.body.classList.remove("kanban-dragging");
    const id = String(e.active.id);
    const target = e.over?.id as BoardColumn | undefined;
    const task = tasks.find((t) => t.id === id);
    if (!task || !target) return;
    const from = statusMeta(task.status).column;
    if (from === target) return;

    const previous = task.status;
    setStatus(id, PLACEHOLDER_STATUS[target]);
    const res = await moveTaskOnBoardAction(id, target);

    if (!res.success) {
      setStatus(id, previous);
      showToast(res.message, "error");
      return;
    }
    if (res.data?.needsDeliverable) {
      setStatus(id, previous);
      setDeliverableFor({ id: task.id, title: task.title });
      return;
    }
    if (res.data?.needsReason) {
      setStatus(id, previous);
      setRefuseFor(task);
      return;
    }
    if (res.data?.status) setStatus(id, res.data.status);
    showToast(res.message, "success");
    router.refresh();
  };

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          document.body.classList.remove("kanban-dragging");
        }}
        accessibility={{
          announcements: {
            onDragStart: ({ active }) => `Tâche ${active.id} saisie.`,
            onDragOver: ({ over }) => (over ? `Au-dessus de la colonne ${over.id}.` : "Hors colonne."),
            onDragEnd: ({ over }) => (over ? `Tâche déposée dans ${over.id}.` : "Déplacement annulé."),
            onDragCancel: () => "Déplacement annulé.",
          },
        }}
      >
        <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-4 -mx-1 px-1 snap-x snap-mandatory lg:snap-none">
          {columns.map((col) => {
            const items = grouped[col.id];
            const points = items.reduce((s, t) => s + taskPoints(t.complexity, t.priority, t.estimated_hours), 0);
            return (
              <Column key={col.id} id={col.id} label={col.label} hint={col.hint} accent={col.accent} count={items.length} points={points}>
                {items.length === 0 ? (
                  <p className="text-[11px] text-slate-500 text-center py-8 border border-dashed border-uec-border rounded-lg">
                    Déposez une tâche ici
                  </p>
                ) : (
                  items.map((t) => <DraggableCard key={t.id} task={t} />)
                )}
              </Column>
            );
          })}
        </div>
        <DragOverlay dropAnimation={null}>{activeTask ? <TaskCard task={activeTask} dragging /> : null}</DragOverlay>
      </DndContext>

      <DeliverableModal task={deliverableFor} onClose={() => setDeliverableFor(null)} onSubmitted={() => router.refresh()} />
      <ReasonModal
        open={Boolean(refuseFor)}
        title="Refuser la tâche"
        description={refuseFor?.title}
        confirmLabel="Refuser"
        onClose={() => setRefuseFor(null)}
        onConfirm={async (reason) => {
          if (!refuseFor) return;
          const res = await reviewTaskAction(refuseFor.id, "REJECT", reason);
          showToast(res.message, res.success ? "success" : "error");
          if (res.success) {
            setStatus(refuseFor.id, "REJECTED");
            setRefuseFor(null);
            router.refresh();
          }
        }}
      />
    </>
  );
}

function Column({
  id,
  label,
  hint,
  accent,
  count,
  points,
  children,
}: {
  id: BoardColumn;
  label: string;
  hint: string;
  accent: string;
  count: number;
  points: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "snap-start shrink-0 w-[84vw] sm:w-[290px] lg:w-auto lg:flex-1 lg:min-w-[260px] rounded-xl border bg-uec-surface/60 flex flex-col max-h-[calc(100vh-260px)] min-h-[300px] transition-colors",
        isOver ? "border-uec-red/60 bg-uec-red/5" : "border-uec-border"
      )}
      aria-label={`Colonne ${label}`}
    >
      <div className="px-3.5 py-3 border-b border-uec-border">
        <div className="flex items-center gap-2">
          <span className={cn("h-2 w-2 rounded-full", accent)} />
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">{label}</h3>
          <span className="ml-auto rtl:ml-0 rtl:mr-auto text-[11px] font-bold text-slate-300 bg-uec-elevated border border-uec-border rounded-full px-2">
            {count}
          </span>
        </div>
        <p className="text-[10px] text-slate-500 mt-1 flex items-center gap-1">
          {hint} · <Layers size={10} /> {Math.round(points * 10) / 10} pts
        </p>
      </div>
      <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">{children}</div>
    </div>
  );
}

function DraggableCard({ task }: { task: TaskListItem }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: task.id });
  return (
    <div ref={setNodeRef} className={cn(isDragging && "opacity-30")}>
      <TaskCard task={task} handleProps={{ ...attributes, ...listeners }} />
    </div>
  );
}

function TaskCard({
  task,
  dragging,
  handleProps,
}: {
  task: TaskListItem;
  dragging?: boolean;
  handleProps?: React.HTMLAttributes<HTMLButtonElement>;
}) {
  const prio = priorityMeta(task.priority);
  const status = statusMeta(task.status);
  const overdue = isOverdue(task.deadline, task.status);
  const soon =
    !overdue &&
    task.deadline &&
    !["APPROVED", "DONE", "REJECTED", "CANCELLED"].includes(task.status) &&
    new Date(task.deadline).getTime() - Date.now() < 48 * 3600 * 1000;

  return (
    <div
      className={cn(
        "group relative bg-uec-surface border border-uec-border rounded-lg p-3 pl-3.5 hover:border-uec-borderLight transition-all",
        dragging && "shadow-2xl rotate-[1.5deg] border-uec-red/50"
      )}
    >
      <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r" style={{ backgroundColor: task.department_color }} />
      <div className="flex items-start gap-2">
        <Link href={`/dashboard/tasks/${task.id}`} className="flex-1 min-w-0">
          <p className="text-[13px] font-semibold text-white leading-snug line-clamp-2 hover:text-uec-red transition-colors">
            {task.title}
          </p>
        </Link>
        <button
          type="button"
          className="text-slate-500 hover:text-slate-300 cursor-grab active:cursor-grabbing touch-none -mr-1 p-0.5"
          aria-label={`Déplacer ${task.title}`}
          {...handleProps}
        >
          <GripVertical size={15} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        <Badge variant={prio.variant}>{prio.label}</Badge>
        {task.status === "REVISION_REQUIRED" && <Badge variant="revision">Révision</Badge>}
        {task.status === "SUPER_ADMIN_APPROVAL" && <Badge variant="review">Validation finale</Badge>}
        {task.status === "CANCELLED" && <Badge variant="default">{status.label}</Badge>}
        <span className="text-[10px] text-slate-500 truncate">{task.department_name}</span>
        {task.project_code && <span className="text-[10px] text-slate-500 font-mono">· {task.project_code}</span>}
      </div>

      {task.progress > 0 && task.progress < 100 && (
        <div className="mt-2.5 flex items-center gap-2">
          <Progress value={task.progress} size="xs" />
          <span className="text-[10px] text-slate-400 w-8 text-right">{task.progress}%</span>
        </div>
      )}

      <div className="flex items-center justify-between mt-2.5">
        <div className="flex items-center gap-2 text-[10px]">
          {task.deadline && (
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded px-1.5 py-0.5",
                overdue ? "bg-rose-500/15 text-rose-400 font-semibold" : soon ? "bg-amber-500/15 text-amber-400" : "text-slate-400"
              )}
              title={overdue ? "En retard" : "Deadline"}
            >
              {overdue ? <AlertTriangle size={10} /> : <CalendarClock size={10} />}
              {formatShortDate(task.deadline, true)}
            </span>
          )}
          <span className="text-slate-500" title={`Complexité ${task.complexity}/5`}>
            {"●".repeat(task.complexity)}
            <span className="text-slate-700">{"●".repeat(5 - task.complexity)}</span>
          </span>
          {task.comments_count > 0 && (
            <span className="inline-flex items-center gap-0.5 text-slate-400">
              <MessageSquare size={10} /> {task.comments_count}
            </span>
          )}
        </div>
        <AvatarStack people={task.assignees.map((a) => ({ name: a.full_name, src: a.avatar_url }))} max={3} />
      </div>
    </div>
  );
}
