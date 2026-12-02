"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Download, Share, PlusSquare, MoreVertical, MonitorDown, CheckCircle2, Smartphone } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { usePwa } from "./pwa-provider";

type Variant = "header" | "card" | "login" | "menu";

/**
 * "Télécharger l'application": installs the site as an app that opens in its own
 * full-screen window. Uses the native prompt when the browser offers it
 * (Chrome / Edge / Android) and shows step-by-step help otherwise (iOS Safari…).
 * Hidden when already running as the installed app.
 */
export function InstallAppButton({ variant = "header", className, onDone }: { variant?: Variant; className?: string; onDone?: () => void }) {
  const { isInstalled, platform, promptInstall } = usePwa();
  const { t } = useTranslation();
  const [guide, setGuide] = useState(false);

  if (isInstalled) return null;

  // Direct install whenever the browser allows it (one tap → native install dialog).
  // iPhone / iPad: Apple offers no install API, so the 3-step guide is the only way.
  const onClick = async () => {
    if (platform !== "ios") {
      const result = await promptInstall();
      if (result !== "unavailable") {
        onDone?.();
        return;
      }
    }
    setGuide(true);
  };

  const button =
    variant === "header" ? (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-uec-red text-on-accent text-xs font-semibold shadow-brand hover:bg-uec-redHover transition-colors",
          className
        )}
        aria-label={t("pwa.install")}
        title={t("pwa.install")}
      >
        <Download size={15} />
        <span className="hidden xl:inline">{t("pwa.installShort")}</span>
      </button>
    ) : variant === "card" ? (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "w-full text-left rtl:text-right rounded-xl p-3 bg-gradient-to-br from-uec-red to-uec-redHover text-on-accent shadow-brand hover:brightness-110 transition",
          className
        )}
      >
        <span className="flex items-center gap-2 text-xs font-bold">
          <Smartphone size={15} /> {t("pwa.install")}
        </span>
        <span className="block text-[11px] opacity-85 mt-1 leading-snug">Plein écran · icône d&apos;accueil · hors ligne</span>
      </button>
    ) : variant === "login" ? (
      <Button type="button" variant="outline" className={cn("w-full", className)} onClick={onClick}>
        <Download size={16} className="text-uec-red" /> {t("pwa.install")}
      </Button>
    ) : (
      <button
        type="button"
        onClick={onClick}
        className={cn("w-full flex items-center gap-2.5 px-3.5 py-2 text-xs text-slate-300 hover:text-white hover:bg-white/5", className)}
      >
        <Download size={14} className="text-uec-red" /> {t("pwa.install")}
      </button>
    );

  const steps =
    platform === "ios"
      ? [
          { icon: <Share size={16} />, text: t("pwa.iosStep1") },
          { icon: <PlusSquare size={16} />, text: t("pwa.iosStep2") },
          { icon: <CheckCircle2 size={16} />, text: t("pwa.iosStep3") },
        ]
      : [
          { icon: <MoreVertical size={16} />, text: t("pwa.desktopStep1") },
          { icon: <MonitorDown size={16} />, text: t("pwa.desktopStep2") },
          { icon: <CheckCircle2 size={16} />, text: t("pwa.desktopStep3") },
        ];

  return (
    <>
      {button}
      <Modal isOpen={guide} onClose={() => setGuide(false)} maxWidth="sm" title={t("pwa.installTitle")}>
        <div className="space-y-5">
          <div className="flex items-center gap-3 rounded-xl bg-uec-red p-3 text-on-accent">
            <div className="relative h-12 w-12 shrink-0">
              <Image src="/brand/uec-logo.webp" alt="" fill className="object-contain" />
            </div>
            <p className="text-xs leading-relaxed">{t("pwa.installText")}</p>
          </div>
          <ol className="space-y-3">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="h-7 w-7 shrink-0 rounded-full bg-uec-red/10 text-uec-red flex items-center justify-center text-xs font-bold">
                  {i + 1}
                </span>
                <span className="flex items-center gap-2 text-sm text-slate-300 pt-1">
                  <span className="text-uec-red">{s.icon}</span>
                  {s.text}
                </span>
              </li>
            ))}
          </ol>
          <Button className="w-full" onClick={() => setGuide(false)}>
            OK
          </Button>
        </div>
      </Modal>
    </>
  );
}
