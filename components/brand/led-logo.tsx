import React from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * UEC shield with "LED" effects: a red light running around a ring, a ring of LED dots
 * turning the other way, a pulsing halo, a light sweep on the logo and a gentle float.
 * Pure CSS (server-safe); everything stops with prefers-reduced-motion.
 */
export function LedLogo({ size = 120, className, priority = false }: { size?: number; className?: string; priority?: boolean }) {
  return (
    <div className={cn("led-logo shrink-0", className)} style={{ width: size, height: size }}>
      <span className="led-logo__halo" aria-hidden />
      <span className="led-logo__dots" aria-hidden />
      <span className="led-logo__ring" aria-hidden />
      <div className="led-logo__img">
        <Image src="/brand/uec-logo.webp" alt="UEC" fill sizes={`${size}px`} className="object-contain" priority={priority} />
        <span className="led-logo__shine" aria-hidden />
      </div>
    </div>
  );
}
