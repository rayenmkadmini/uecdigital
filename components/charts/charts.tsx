"use client";

import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import type { TrendPoint } from "@/lib/data/performance";

const C = {
  red: "#D62839",
  blue: "#3B82F6",
  green: "#10B981",
  amber: "#F59E0B",
  violet: "#8B5CF6",
  slate: "#94A3B8",
};

const tooltipStyle = {
  contentStyle: {
    background: "rgb(var(--uec-surface))",
    border: "1px solid rgb(var(--uec-border))",
    borderRadius: 10,
    fontSize: 12,
    color: "rgb(var(--uec-text))",
  },
  labelStyle: { color: "rgb(var(--uec-muted))", fontWeight: 600 },
  cursor: { fill: "rgba(148,163,184,0.08)" },
};

function weekLabel(iso: string) {
  const d = new Date(`${iso}T00:00:00`);
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short" }).format(d);
}

export function TrendChart({ data, height = 260 }: { data: TrendPoint[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: weekLabel(d.week_start) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis yAxisId="left" allowDecimals={false} tickLine={false} axisLine={false} />
        <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} hide />
        <Tooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar yAxisId="left" dataKey="on_time" name="Terminées à l'heure" stackId="done" fill={C.green} radius={[0, 0, 0, 0]} />
        <Bar yAxisId="left" dataKey="late" name="Terminées en retard" stackId="done" fill={C.amber} radius={[4, 4, 0, 0]} />
        <Line yAxisId="right" type="monotone" dataKey="points" name="Points (complexité)" stroke={C.red} strokeWidth={2.5} dot={{ r: 3 }} />
        <Line yAxisId="left" type="monotone" dataKey="created" name="Nouvelles tâches" stroke={C.blue} strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function PointsAreaChart({ data, height = 180 }: { data: TrendPoint[]; height?: number }) {
  const rows = data.map((d) => ({ ...d, label: weekLabel(d.week_start) }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={rows} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="ptsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.red} stopOpacity={0.35} />
            <stop offset="100%" stopColor={C.red} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} />
        <Tooltip {...tooltipStyle} />
        <Area type="monotone" dataKey="points" name="Points" stroke={C.red} fill="url(#ptsFill)" strokeWidth={2} />
        <Area type="monotone" dataKey="completed" name="Tâches terminées" stroke={C.blue} fill="transparent" strokeWidth={1.5} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function DepartmentBars({
  data,
  height = 240,
}: {
  data: { name: string; color: string; points: number; completed: number; overdue: number }[];
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} />
        <Tooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="points" name="Points (30 j)" radius={[4, 4, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.name} fill={d.color} />
          ))}
        </Bar>
        <Bar dataKey="completed" name="Tâches terminées (30 j)" fill={C.slate} radius={[4, 4, 0, 0]} />
        <Bar dataKey="overdue" name="En retard" fill={C.red} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function ComparisonBars({
  data,
  height = 240,
}: {
  data: { label: string; current: number; previous: number }[];
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="label" tickLine={false} axisLine={false} />
        <YAxis tickLine={false} axisLine={false} />
        <Tooltip {...tooltipStyle} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="previous" name="Période précédente" fill={C.slate} radius={[4, 4, 0, 0]} />
        <Bar dataKey="current" name="Période actuelle" fill={C.red} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SkillsRadar({
  data,
  height = 260,
}: {
  data: { axis: string; value: number; team?: number }[];
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <RadarChart data={data} outerRadius="72%">
        <PolarGrid stroke="rgb(var(--uec-border))" />
        <PolarAngleAxis dataKey="axis" tick={{ fill: "rgb(var(--uec-muted))", fontSize: 11 }} />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        {data.some((d) => d.team !== undefined) && (
          <Radar name="Moyenne équipe" dataKey="team" stroke={C.slate} fill={C.slate} fillOpacity={0.15} />
        )}
        <Radar name="Collaborateur" dataKey="value" stroke={C.red} fill={C.red} fillOpacity={0.35} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Tooltip {...tooltipStyle} />
      </RadarChart>
    </ResponsiveContainer>
  );
}
