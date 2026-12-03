"use client";

import React, { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Avatar } from "@/components/ui/avatar";
import { Check, Plus, Search, X } from "lucide-react";

/* ------------------------------------------------------------------ Field */
export function Field({
  label,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-semibold text-slate-300">
        {label}
        {required && <span className="text-uec-red"> *</span>}
      </span>
      {children}
      {error ? (
        <span className="block text-[11px] text-rose-400">{error}</span>
      ) : hint ? (
        <span className="block text-[11px] text-slate-500">{hint}</span>
      ) : null}
    </label>
  );
}

export const inputClass =
  "w-full bg-uec-bg border border-uec-border rounded-lg px-3 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-uec-red/60 focus:ring-2 focus:ring-uec-red/20 transition-colors disabled:opacity-60";

/* --------------------------------------------------------------- Progress */
export function Progress({
  value,
  className,
  barClassName,
  size = "sm",
  color,
}: {
  value: number;
  className?: string;
  barClassName?: string;
  size?: "xs" | "sm" | "md";
  color?: string;
}) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      className={cn(
        "w-full rounded-full bg-slate-800 overflow-hidden",
        size === "xs" ? "h-1" : size === "sm" ? "h-1.5" : "h-2.5",
        className
      )}
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={cn(
          "h-full rounded-full transition-all duration-500",
          barClassName ?? (v >= 100 ? "bg-emerald-500" : v >= 60 ? "bg-blue-500" : v >= 30 ? "bg-amber-500" : "bg-slate-500")
        )}
        style={{ width: `${v}%`, ...(color ? { backgroundColor: color } : {}) }}
      />
    </div>
  );
}

/* -------------------------------------------------------------- Segmented */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  size = "sm",
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode; title?: string }[];
  size?: "xs" | "sm";
  className?: string;
}) {
  return (
    <div className={cn("inline-flex items-center gap-1 bg-uec-surface border border-uec-border p-1 rounded-lg", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md font-semibold whitespace-nowrap transition-colors flex items-center gap-1.5",
            size === "xs" ? "px-2 py-1 text-[11px]" : "px-3 py-1.5 text-xs",
            value === o.value ? "bg-uec-red text-on-accent shadow" : "text-slate-400 hover:text-white hover:bg-white/5"
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- ChipsInput */
export function ChipsInput({
  value,
  onChange,
  placeholder = "Ajouter…",
  suggestions = [],
  max = 12,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  max?: number;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const v = raw.trim().toLowerCase();
    if (!v || value.includes(v) || value.length >= max) return;
    onChange([...value, v]);
    setDraft("");
  };
  const remaining = suggestions.filter((s) => !value.includes(s.toLowerCase())).slice(0, 8);
  return (
    <div className="space-y-2">
      <div className={cn(inputClass, "flex flex-wrap gap-1.5 items-center min-h-[42px] py-1.5")}>
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 bg-uec-elevated border border-uec-borderLight rounded-md px-2 py-0.5 text-xs text-slate-200">
            {v}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} className="text-slate-400 hover:text-rose-400" aria-label={`Retirer ${v}`}>
              <X size={11} />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(draft)}
          placeholder={value.length ? "" : placeholder}
          className="flex-1 min-w-[100px] bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
        />
      </div>
      {remaining.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {remaining.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white border border-dashed border-uec-borderLight rounded-md px-2 py-0.5"
            >
              <Plus size={10} /> {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------ PersonPicker */
export interface PickablePerson {
  id: string;
  full_name: string;
  avatar_url?: string | null;
  job_title?: string | null;
  department_name?: string | null;
  role?: string | null;
}

export function PersonPicker({
  people,
  value,
  onChange,
  max = 10,
  placeholder = "Rechercher un membre…",
  emptyLabel = "Aucun membre",
}: {
  people: PickablePerson[];
  value: string[];
  onChange: (ids: string[]) => void;
  max?: number;
  placeholder?: string;
  emptyLabel?: string;
}) {
  const [q, setQ] = useState("");
  const selected = value.map((id) => people.find((p) => p.id === id)).filter(Boolean) as PickablePerson[];
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return people
      .filter((p) => !s || p.full_name.toLowerCase().includes(s) || (p.job_title || "").toLowerCase().includes(s))
      .slice(0, 50);
  }, [people, q]);

  const toggle = (id: string) => {
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (value.length < max) onChange([...value, id]);
  };

  return (
    <div className="border border-uec-border rounded-lg bg-uec-bg">
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2 border-b border-uec-border">
          {selected.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1.5 bg-uec-elevated border border-uec-borderLight rounded-full pl-0.5 pr-2 py-0.5 text-xs text-slate-200">
              <Avatar name={p.full_name} src={p.avatar_url} size="xs" />
              {p.full_name}
              <button type="button" onClick={() => toggle(p.id)} className="text-slate-400 hover:text-rose-400" aria-label={`Retirer ${p.full_name}`}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2 px-3 border-b border-uec-border">
        <Search size={13} className="text-slate-500" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="flex-1 bg-transparent py-2 text-sm text-white placeholder-slate-500 focus:outline-none"
        />
      </div>
      <div className="max-h-44 overflow-y-auto p-1">
        {filtered.length === 0 ? (
          <p className="text-xs text-slate-500 p-3 text-center">{emptyLabel}</p>
        ) : (
          filtered.map((p) => {
            const on = value.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => toggle(p.id)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-2 py-1.5 rounded-md text-left rtl:text-right transition-colors",
                  on ? "bg-uec-red/10" : "hover:bg-white/5"
                )}
              >
                <Avatar name={p.full_name} src={p.avatar_url} size="sm" />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center gap-1.5 text-sm text-white">
                    <span className="truncate">{p.full_name}</span>
                    {p.role === "STAFF" && (
                      <span className="shrink-0 rounded border border-cyan-500/40 bg-cyan-500/10 px-1 text-[9px] font-bold uppercase tracking-wide text-cyan-300">
                        Staff
                      </span>
                    )}
                  </span>
                  <span className="block text-[11px] text-slate-500 truncate">
                    {[p.job_title, p.department_name].filter(Boolean).join(" · ") || "—"}
                  </span>
                </span>
                {on && <Check size={14} className="text-uec-red" />}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- KpiTile */
export function KpiTile({
  label,
  value,
  sub,
  icon,
  tone = "default",
  href,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: "default" | "red" | "amber" | "green" | "blue" | "violet";
  href?: string;
}) {
  const tones: Record<string, string> = {
    default: "text-slate-300 bg-slate-500/10",
    red: "text-rose-400 bg-rose-500/10",
    amber: "text-amber-400 bg-amber-500/10",
    green: "text-emerald-400 bg-emerald-500/10",
    blue: "text-sky-400 bg-sky-500/10",
    violet: "text-violet-400 bg-violet-500/10",
  };
  const body = (
    <div className="min-w-0 bg-uec-surface border border-uec-border rounded-2xl p-3.5 sm:p-4 flex flex-col items-start gap-2.5 h-full hover:border-uec-red/40 hover:shadow-brand/10 transition-colors">
      {icon && <span className={cn("h-9 w-9 sm:h-10 sm:w-10 rounded-xl flex items-center justify-center shrink-0", tones[tone])}>{icon}</span>}
      <div className="min-w-0 w-full">
        <p className="text-[10.5px] sm:text-[11px] font-semibold uppercase tracking-normal text-slate-500 truncate">{label}</p>
        <p className="text-2xl font-bold text-white leading-tight mt-0.5">{value}</p>
        {sub && <p className="text-[11px] text-slate-400 mt-0.5 truncate">{sub}</p>}
      </div>
    </div>
  );
  return href ? (
    <a href={href} className="block">
      {body}
    </a>
  ) : (
    body
  );
}

/* ---------------------------------------------------------------- Section */
export function Section({
  title,
  description,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("min-w-0 bg-uec-surface border border-uec-border rounded-2xl", className)}>
      <header className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-uec-border flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-white">{title}</h2>
          {description && <p className="text-xs text-slate-400 mt-0.5">{description}</p>}
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </header>
      <div className={cn("p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}
