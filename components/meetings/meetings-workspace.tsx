"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Section, Segmented } from "@/components/ui/extras";
import { MeetingFormModal } from "@/components/meetings/meeting-form-modal";
import { ATTENDEE_STATUS_META, MEETING_STATUS_META, formatShortDate } from "@/lib/labels";
import type { MeetingListItem, PendingDecision } from "@/lib/data/meetings";
import type { DepartmentLite, PersonLite } from "@/lib/data/people";
import { cn } from "@/lib/utils";
import { CalendarClock, ChevronLeft, ChevronRight, Clock, MapPin, Plus, Users, Video, AlertTriangle, ListChecks, History } from "lucide-react";

const WEEKDAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

function timeLabel(iso: string) {
  return new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Tunis" }).format(new Date(iso));
}

export function MeetingsWorkspace({
  month,
  meetings,
  upcoming,
  history,
  pendingDecisions,
  departments,
  people,
  canCreate,
  allowedDepartmentIds,
  isExecutive,
}: {
  month: string;
  meetings: MeetingListItem[];
  upcoming: MeetingListItem[];
  history: MeetingListItem[];
  pendingDecisions: PendingDecision[];
  departments: DepartmentLite[];
  people: PersonLite[];
  canCreate: boolean;
  allowedDepartmentIds: string[];
  isExecutive: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const [createDate, setCreateDate] = useState<string | null>(null);
  const [selectedDay, setSelectedDay] = useState<Date>(new Date());
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [tab, setTab] = useState<"upcoming" | "history">("upcoming");

  useEffect(() => {
    if (params.get("new") === "1" && canCreate) setCreateOpen(true);
  }, [params, canCreate]);

  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(gridStart.getDate() + i);
    return d;
  });

  const filtered = useMemo(
    () => meetings.filter((mt) => deptFilter === "ALL" || mt.department_id === deptFilter || (deptFilter === "GENERAL" && !mt.department_id)),
    [meetings, deptFilter]
  );
  const byDay = (d: Date) => filtered.filter((mt) => sameDay(new Date(mt.scheduled_at), d));
  const selectedMeetings = byDay(selectedDay);
  const today = new Date();

  const go = (offset: number) => {
    const d = new Date(y, m - 1 + offset, 1);
    router.push(`/dashboard/meetings?month=${monthKey(d)}`);
  };

  const openCreate = (day?: Date) => {
    if (day) {
      const d = new Date(day);
      d.setHours(10, 0, 0, 0);
      setCreateDate(d.toISOString());
    } else setCreateDate(null);
    setCreateOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <CalendarClock className="text-uec-red" size={24} /> Réunions
          </h1>
          <p className="text-sm text-slate-400 mt-1">Calendrier, comptes rendus, décisions et tâches générées.</p>
        </div>
        <div className="flex gap-2">
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="bg-uec-surface border border-uec-border rounded-lg px-3 text-sm text-white h-10"
            aria-label="Filtrer par département"
          >
            <option value="ALL">Tous les départements</option>
            <option value="GENERAL">Réunions générales</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          {canCreate && (
            <Button onClick={() => openCreate()}>
              <Plus size={15} /> Planifier
            </Button>
          )}
        </div>
      </div>

      <div className="grid xl:grid-cols-[1fr_360px] gap-6">
        <div className="bg-uec-surface border border-uec-border rounded-xl overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-uec-border">
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" onClick={() => go(-1)} aria-label="Mois précédent">
                <ChevronLeft size={16} />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => go(1)} aria-label="Mois suivant">
                <ChevronRight size={16} />
              </Button>
              <h2 className="text-base font-bold text-white capitalize ml-2">
                {new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(first)}
              </h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedDay(new Date());
                if (monthKey(new Date()) !== month) router.push("/dashboard/meetings");
              }}
            >
              Aujourd&apos;hui
            </Button>
          </div>
          <div className="grid grid-cols-7 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-uec-border">
            {WEEKDAYS.map((d) => (
              <div key={d} className="px-0.5 sm:px-2 py-2 text-center">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {days.map((d) => {
              const items = byDay(d);
              const inMonth = d.getMonth() === m - 1;
              const isToday = sameDay(d, today);
              const isSelected = sameDay(d, selectedDay);
              return (
                <button
                  key={d.toISOString()}
                  type="button"
                  onClick={() => setSelectedDay(d)}
                  onDoubleClick={() => canCreate && openCreate(d)}
                  className={cn(
                    "min-h-[56px] sm:min-h-[92px] border-b border-r border-uec-border p-1 sm:p-1.5 text-left rtl:text-right align-top transition-colors",
                    !inMonth && "bg-uec-bg/50",
                    isSelected ? "bg-uec-red/5 ring-1 ring-inset ring-uec-red/40" : "hover:bg-white/[0.03]"
                  )}
                  aria-label={`${d.toLocaleDateString("fr-FR")} — ${items.length} réunion(s)`}
                >
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full text-xs",
                      isToday ? "bg-uec-red text-on-accent font-bold" : inMonth ? "text-slate-300" : "text-slate-600"
                    )}
                  >
                    {d.getDate()}
                  </span>
                  {items.length > 0 && (
                    <div className="sm:hidden mt-1 flex flex-wrap gap-0.5 px-0.5" aria-hidden>
                      {items.slice(0, 4).map((mt) => (
                        <span key={mt.id} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: mt.status === "CANCELLED" ? "#a1a1aa" : mt.department_color ?? "#CC0F18" }} />
                      ))}
                    </div>
                  )}
                  <div className="hidden sm:block mt-1 space-y-0.5">
                    {items.slice(0, 3).map((mt) => (
                      <div
                        key={mt.id}
                        className={cn(
                          "truncate rounded px-1 py-0.5 text-[10px] font-medium border-l-2",
                          mt.status === "CANCELLED" ? "line-through text-slate-500" : "text-slate-200 bg-white/[0.04]"
                        )}
                        style={{ borderColor: mt.department_color ?? "#64748B" }}
                      >
                        <span className="text-slate-400">{timeLabel(mt.scheduled_at)}</span> {mt.title}
                      </div>
                    ))}
                    {items.length > 3 && <div className="text-[10px] text-slate-500 px-1">+{items.length - 3} autre(s)</div>}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-6">
          <Section
            title={new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(selectedDay)}
            actions={
              canCreate && (
                <Button variant="ghost" size="sm" onClick={() => openCreate(selectedDay)}>
                  <Plus size={13} />
                </Button>
              )
            }
            bodyClassName="space-y-2"
          >
            {selectedMeetings.length === 0 ? (
              <p className="text-sm text-slate-500">Aucune réunion ce jour.</p>
            ) : (
              selectedMeetings.map((mt) => <MeetingRow key={mt.id} meeting={mt} />)
            )}
          </Section>

          <Section
            title={
              <span className="flex items-center gap-2">
                <ListChecks size={15} className="text-amber-400" /> Décisions à exécuter
              </span>
            }
            description="Suivi automatique des décisions de réunion."
            bodyClassName="space-y-2 max-h-[340px] overflow-y-auto"
          >
            {pendingDecisions.length === 0 ? (
              <p className="text-sm text-slate-500">Toutes les décisions sont exécutées. 🎉</p>
            ) : (
              pendingDecisions.map((d) => (
                <Link key={d.id} href={`/dashboard/meetings/${d.meeting_id}`} className="block rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight">
                  <p className="text-xs text-white line-clamp-2">{d.content}</p>
                  <p className={cn("text-[10px] mt-1 flex items-center gap-1", d.overdue ? "text-rose-400 font-semibold" : "text-slate-500")}>
                    {d.overdue && <AlertTriangle size={10} />}
                    {d.responsible_name ?? "Sans responsable"} · {d.due_date ? `avant le ${formatShortDate(d.due_date)}` : "sans échéance"}
                  </p>
                </Link>
              ))
            )}
          </Section>
        </div>
      </div>

      <Section
        title={
          <Segmented
            value={tab}
            onChange={setTab}
            options={[
              { value: "upcoming", label: <><Clock size={12} /> À venir ({upcoming.length})</> },
              { value: "history", label: <><History size={12} /> Historique ({history.length})</> },
            ]}
          />
        }
        bodyClassName="p-0"
      >
        <div className="divide-y divide-uec-border">
          {(tab === "upcoming" ? upcoming : history).map((mt) => (
            <div key={mt.id} className="px-5 py-3">
              <MeetingRow meeting={mt} wide />
            </div>
          ))}
          {(tab === "upcoming" ? upcoming : history).length === 0 && <p className="px-5 py-6 text-sm text-slate-500">Rien à afficher.</p>}
        </div>
      </Section>

      {canCreate && (
        <MeetingFormModal
          isOpen={createOpen}
          onClose={() => {
            setCreateOpen(false);
            if (params.get("new")) router.replace("/dashboard/meetings");
          }}
          initial={createDate ? { scheduled_at: createDate } : null}
          departments={departments}
          people={people}
          allowedDepartmentIds={allowedDepartmentIds}
          allowGeneral={isExecutive}
        />
      )}
    </div>
  );
}

function MeetingRow({ meeting, wide }: { meeting: MeetingListItem; wide?: boolean }) {
  const st = MEETING_STATUS_META[meeting.status];
  const mine = meeting.my_status ? ATTENDEE_STATUS_META[meeting.my_status] : null;
  return (
    <Link href={`/dashboard/meetings/${meeting.id}`} className={cn("flex gap-3 group", !wide && "rounded-lg border border-uec-border p-2.5 hover:border-uec-borderLight")}>
      <span className="w-1 rounded-full shrink-0" style={{ background: meeting.department_color ?? "#64748B" }} />
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-white group-hover:text-uec-red truncate">{meeting.title}</p>
          <Badge variant={st.variant}>{st.label}</Badge>
          {mine && meeting.status === "SCHEDULED" && <Badge variant={mine.variant}>{mine.label}</Badge>}
        </div>
        <p className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="inline-flex items-center gap-1">
            <Clock size={11} /> {formatShortDate(meeting.scheduled_at, true)} · {meeting.duration_min} min
          </span>
          {meeting.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={11} /> {meeting.location}
            </span>
          )}
          {meeting.meeting_link && (
            <span className="inline-flex items-center gap-1">
              <Video size={11} /> Visio
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Users size={11} /> {meeting.attendees_count}
          </span>
          {wide && <span>{meeting.department_name ?? "Générale"}</span>}
          {meeting.decisions_count > 0 && <span>{meeting.decisions_count} décision(s)</span>}
        </p>
      </div>
    </Link>
  );
}
