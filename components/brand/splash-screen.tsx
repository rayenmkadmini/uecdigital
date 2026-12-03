"use client";

import React, { useEffect, useState } from "react";
import { LedLogo } from "./led-logo";

const KEY = "uec_splash_shown";
const MIN_MS = 1500;

/**
 * Launch screen: red background, LED logo, name and a loading bar. Shown once per session
 * (each launch of the installed app, each new browser session) for ~1.5 s, then fades out.
 * `splashInitScript` hides it before first paint when it was already shown in this session.
 */
export const splashInitScript = `try{if(sessionStorage.getItem("${KEY}"))document.documentElement.classList.add("splash-done")}catch(e){}`;

export function SplashScreen() {
  const [phase, setPhase] = useState<"show" | "fade" | "gone">("show");

  useEffect(() => {
    let seen = false;
    try {
      seen = Boolean(sessionStorage.getItem(KEY));
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* private mode */
    }
    if (seen) {
      setPhase("gone");
      return;
    }
    const t1 = window.setTimeout(() => setPhase("fade"), MIN_MS);
    const t2 = window.setTimeout(() => {
      setPhase("gone");
      document.documentElement.classList.add("splash-done");
    }, MIN_MS + 450);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <div
      id="uec-splash"
      role="status"
      aria-label="Chargement de UEC Digital Manager"
      className="fixed inset-0 z-[100] flex flex-col items-center justify-center overflow-hidden text-[#ffffff] transition-opacity duration-500"
      style={{
        opacity: phase === "fade" ? 0 : 1,
        background: "radial-gradient(120% 80% at 50% 35%, #e0141f 0%, #b20d16 40%, #5c050a 100%)",
      }}
    >
      <span className="pointer-events-none absolute -top-32 -right-24 h-80 w-80 rounded-full bg-[#ffffff]/10 blur-2xl" aria-hidden />
      <span className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-[#000000]/25 blur-2xl" aria-hidden />
      <LedLogo size={132} priority />
      <p className="mt-9 text-[11px] font-bold uppercase tracking-[0.32em] opacity-80">UEC · Pôle Digital</p>
      <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight">Digital Manager</h1>
      <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-[#ffffff]/20">
        <div className="h-full w-1/3 rounded-full bg-[#ffffff]" style={{ animation: "splash-bar 1.1s ease-in-out infinite" }} />
      </div>
      <p className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] text-[11px] opacity-70">Union des Étudiants Clubistes</p>
    </div>
  );
}
