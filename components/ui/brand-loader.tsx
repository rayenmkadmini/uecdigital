import React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Branded loader: the UEC shield "breathing" inside a spinning red ring.
 * Server-safe (no hooks) so it can be used in loading.tsx files.
 */
export function BrandLoader({
  label = "Chargement…",
  size = 72,
  fullscreen = false,
  className,
}: {
  label?: string | null;
  size?: number;
  fullscreen?: boolean;
  className?: string;
}) {
  const content = (
    <div role="status" aria-live="polite" className={cn("flex flex-col items-center justify-center gap-4", className)}>
      <div className="relative" style={{ width: size, height: size }}>
        <div className="absolute inset-0 rounded-full brand-ring animate-spin-slow" />
        <div className="absolute inset-[14%] animate-logo-breathe">
          <Image src="/brand/uec-logo.webp" alt="" fill sizes={`${size}px`} className="object-contain" priority />
        </div>
      </div>
      {label && <p className="text-xs font-semibold tracking-wide text-uec-muted">{label}</p>}
      <span className="sr-only">{label ?? "Chargement"}</span>
    </div>
  );
  if (!fullscreen) return content;
  return <div className="fixed inset-0 z-[80] flex items-center justify-center bg-uec-bg">{content}</div>;
}

/** Skeleton placeholder block. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}
