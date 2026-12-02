"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePwa } from "./pwa-provider";

const DISMISS_KEY = "uec_install_banner_dismissed";
const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Appears by itself as soon as the browser allows installation (beforeinstallprompt):
 * one tap on "Installer" opens the native install sheet — no manual steps.
 * Snoozed for 3 days when closed; never shown inside the installed app.
 */
export function InstallBanner() {
  const { canPrompt, isInstalled, platform, promptInstall } = usePwa();
  const pathname = usePathname();
  const inApp = pathname?.startsWith("/dashboard");
  const [snoozed, setSnoozed] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      setSnoozed(Date.now() - at < SNOOZE_MS);
    } catch {
      setSnoozed(false);
    }
  }, []);

  if (!canPrompt || isInstalled || snoozed || platform === "ios") return null;

  const close = () => {
    setSnoozed(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  };

  const install = async () => {
    setBusy(true);
    try {
      const r = await promptInstall();
      if (r === "dismissed") close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "fixed inset-x-3 z-40 lg:bottom-6 lg:left-auto lg:right-6 lg:w-[24rem] animate-fade-up no-print",
        // above the mobile tab bar inside the app, at the very bottom elsewhere (login…)
        inApp ? "bottom-[calc(5.5rem+env(safe-area-inset-bottom))]" : "bottom-[calc(0.75rem+env(safe-area-inset-bottom))]"
      )}
    >
      <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-uec-red to-uec-redHover text-on-accent p-3 pr-2 shadow-brand">
        <div className="relative h-11 w-11 shrink-0">
          <Image src="/brand/uec-logo.webp" alt="" fill sizes="44px" className="object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold leading-tight">Installer UEC Digital</p>
          <p className="text-[11px] opacity-85 leading-snug">Plein écran, icône sur l&apos;écran d&apos;accueil</p>
        </div>
        <button
          type="button"
          onClick={() => void install()}
          disabled={busy}
          className="flex items-center gap-1 rounded-xl bg-[#ffffff] text-[#CC0F18] text-xs font-bold px-3 py-2 active:scale-95 transition-transform disabled:opacity-70"
        >
          <Zap size={13} /> Installer
        </button>
        <button type="button" onClick={close} aria-label="Plus tard" className="p-1.5 rounded-lg hover:bg-[#000000]/15">
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
