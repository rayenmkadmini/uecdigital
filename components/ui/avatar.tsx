"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";

interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  title?: string;
}

const PALETTE = [
  "bg-rose-500/20 text-rose-300",
  "bg-sky-500/20 text-sky-300",
  "bg-emerald-500/20 text-emerald-300",
  "bg-amber-500/20 text-amber-300",
  "bg-violet-500/20 text-violet-300",
  "bg-cyan-500/20 text-cyan-300",
  "bg-pink-500/20 text-pink-300",
  "bg-indigo-500/20 text-indigo-300",
];

function hash(value: string): number {
  let h = 0;
  for (let i = 0; i < value.length; i++) h = (h * 31 + value.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function Avatar({ src, name = "UEC", size = "md", className, title }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  const sizes = {
    xs: "h-6 w-6 text-[10px]",
    sm: "h-7 w-7 text-xs",
    md: "h-9 w-9 text-sm",
    lg: "h-11 w-11 text-base",
    xl: "h-20 w-20 text-2xl",
  };

  const parts = name.trim().split(/\s+/);
  const initials = (parts.length >= 2 ? `${parts[0][0]}${parts[1][0]}` : name.slice(0, 2)).toUpperCase();

  return (
    <div
      title={title ?? name}
      className={cn(
        "relative rounded-full overflow-hidden border border-uec-borderLight flex items-center justify-center font-bold select-none shrink-0",
        src && !failed ? "bg-slate-800" : PALETTE[hash(name) % PALETTE.length],
        sizes[size],
        className
      )}
    >
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={name} className="h-full w-full object-cover" onError={() => setFailed(true)} />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );
}

export function AvatarStack({
  people,
  max = 4,
  size = "xs",
}: {
  people: { name: string; src?: string | null }[];
  max?: number;
  size?: "xs" | "sm";
}) {
  const shown = people.slice(0, max);
  const rest = people.length - shown.length;
  return (
    <div className="flex -space-x-1.5 rtl:space-x-reverse">
      {shown.map((p, i) => (
        <Avatar key={`${p.name}-${i}`} name={p.name} src={p.src} size={size} className="ring-2 ring-uec-surface" />
      ))}
      {rest > 0 && (
        <span
          className={cn(
            "rounded-full bg-slate-700 text-slate-200 font-bold flex items-center justify-center ring-2 ring-uec-surface",
            size === "xs" ? "h-6 w-6 text-[10px]" : "h-7 w-7 text-xs"
          )}
        >
          +{rest}
        </span>
      )}
    </div>
  );
}
