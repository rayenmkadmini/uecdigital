"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import {
  Download,
  Share,
  PlusSquare,
  MoreVertical,
  MonitorDown,
  CheckCircle2,
  Smartphone,
  Menu as MenuIcon,
  Loader2,
  Globe,
  Zap,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";
import { usePwa, type InstallBrowser, type InstallPlatform } from "./pwa-provider";

type Variant = "header" | "card" | "login" | "menu" | "glass";

interface Step {
  icon: React.ReactNode;
  text: React.ReactNode;
}

/** Exact steps for the current browser when it cannot open its install dialog by script. */
function guideSteps(platform: InstallPlatform, browser: InstallBrowser): { title: string; steps: Step[] } {
  if (platform === "ios") {
    return {
      title: "Sur iPhone / iPad (Safari)",
      steps: [
        { icon: <Share size={16} />, text: <>Touchez <b>Partager</b> (le carré avec une flèche, en bas de Safari)</> },
        { icon: <PlusSquare size={16} />, text: <>Choisissez <b>« Sur l&apos;écran d&apos;accueil »</b></> },
        { icon: <CheckCircle2 size={16} />, text: <>Touchez <b>Ajouter</b> : l&apos;app s&apos;ouvre en plein écran depuis son icône</> },
      ],
    };
  }
  if (browser === "firefox") {
    return {
      title: "Firefox ne sait pas installer les applications web",
      steps: [
        { icon: <Globe size={16} />, text: <>Ouvrez <b>uecdigital.vercel.app</b> dans <b>Chrome</b> ou <b>Edge</b></> },
        { icon: <Download size={16} />, text: <>Cliquez sur <b>Installer l&apos;application</b> : l&apos;installation est directe</> },
      ],
    };
  }
  if (platform === "android") {
    return {
      title: browser === "samsung" ? "Sur Samsung Internet" : "Sur Android",
      steps: [
        { icon: browser === "samsung" ? <MenuIcon size={16} /> : <MoreVertical size={16} />, text: <>Ouvrez le menu <b>{browser === "samsung" ? "≡" : "⋮"}</b> du navigateur</> },
        { icon: <Smartphone size={16} />, text: <>Touchez <b>« Installer l&apos;application »</b> (ou « Ajouter à l&apos;écran d&apos;accueil »)</> },
        { icon: <CheckCircle2 size={16} />, text: <>Confirmez : l&apos;icône UEC apparaît et l&apos;app s&apos;ouvre en plein écran</> },
        { icon: <Smartphone size={16} />, text: <>Déjà une icône UEC Digital avec le petit logo Chrome ? Supprimez-la (appui long → <b>Supprimer</b>), puis recommencez</> },
      ],
    };
  }
  const menu =
    browser === "edge"
      ? <>menu <b>…</b> → <b>Applications</b> → <b>Installer ce site en tant qu&apos;application</b></>
      : browser === "brave"
        ? <>menu <b>≡</b> → <b>Enregistrer et partager</b> → <b>Installer UEC Digital</b></>
        : <>menu <b>⋮</b> → <b>Caster, enregistrer et partager</b> → <b>Installer la page en tant qu&apos;application</b></>;
  return {
    title: "Sur ordinateur",
    steps: [
      { icon: <MonitorDown size={16} />, text: <>Cliquez sur l&apos;icône <b>Installer</b> à droite de la barre d&apos;adresse</> },
      { icon: <MoreVertical size={16} />, text: <>ou via le {menu}</> },
      { icon: <CheckCircle2 size={16} />, text: <>L&apos;application s&apos;ouvre dans sa propre fenêtre, sans barre de navigation</> },
    ],
  };
}

/**
 * "Installer l'application": installs the site as an app that opens in its own full-screen
 * window. One click opens the browser's native install dialog whenever the browser allows it
 * (Chrome / Edge / Brave / Samsung / Android). When the browser offers no dialog (iPhone, Firefox,
 * or before Chrome considers the site installable) the click shows the exact steps instead —
 * it never does nothing. Hidden when already running as the installed app.
 */
export function InstallAppButton({ variant = "header", className, onDone }: { variant?: Variant; className?: string; onDone?: () => void }) {
  const { canPrompt, isInstalled, platform, browser, promptInstall, diagnostics } = usePwa();
  const { t } = useTranslation();
  /** auto: waiting for the browser's permission, then one-tap native install · manual: steps */
  const [mode, setMode] = useState<null | "auto" | "manual">(null);
  const [busy, setBusy] = useState(false);
  const [waited, setWaited] = useState(0);

  const chromium = browser === "chrome" || browser === "edge" || browser === "brave" || browser === "samsung";

  // While waiting for Chrome's permission, count seconds; give the manual route after 45 s.
  useEffect(() => {
    if (mode !== "auto" || canPrompt) return;
    setWaited(0);
    const id = window.setInterval(() => setWaited((w) => w + 1), 1000);
    return () => window.clearInterval(id);
  }, [mode, canPrompt]);
  useEffect(() => {
    if (mode === "auto" && !canPrompt && waited >= 45) setMode("manual");
  }, [mode, canPrompt, waited]);

  if (isInstalled) return null;

  const install = async () => {
    setBusy(true);
    try {
      const result = await promptInstall(() => {
        setBusy(false);
        setMode(chromium && platform !== "ios" ? "auto" : "manual");
      });
      if (result === "unavailable") setMode(chromium && platform !== "ios" ? "auto" : "manual");
      else {
        setMode(null);
        onDone?.();
      }
    } finally {
      setBusy(false);
    }
  };

  const onClick = () => {
    if (platform === "ios" || browser === "firefox") return setMode("manual");
    if (busy) return setMode(chromium ? "auto" : "manual");
    void install();
  };

  const ready = canPrompt && platform !== "ios";
  const icon = busy ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />;

  const button =
    variant === "header" ? (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "relative flex items-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-lg bg-uec-red text-on-accent text-xs font-semibold shadow-brand hover:bg-uec-redHover transition-colors",
          className
        )}
        aria-label={t("pwa.install")}
        title={t("pwa.install")}
      >
        {icon}
        <span className="hidden xl:inline">{t("pwa.installShort")}</span>
        {ready && <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-[#22c55e] ring-2 ring-uec-surface animate-pulse" aria-hidden />}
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
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Smartphone size={15} />} {t("pwa.install")}
        </span>
        <span className="block text-[11px] opacity-85 mt-1 leading-snug">Plein écran · icône d&apos;accueil · hors ligne</span>
      </button>
    ) : variant === "glass" ? (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "group inline-flex items-center gap-2 rounded-full border border-[#ffffff]/15 bg-[#ffffff]/10 px-4 py-2 text-xs font-semibold text-[#ffffff] backdrop-blur-md hover:bg-[#ffffff]/20 transition-colors",
          className
        )}
      >
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} className="transition-transform group-hover:translate-y-0.5" />}
        {t("pwa.install")}
        {ready && <span className="h-2 w-2 rounded-full bg-[#22c55e] animate-pulse" aria-hidden />}
      </button>
    ) : variant === "login" ? (
      <Button type="button" variant="outline" className={cn("w-full h-11", className)} onClick={onClick}>
        {busy ? <Loader2 size={16} className="animate-spin text-uec-red" /> : <Download size={16} className="text-uec-red" />} {t("pwa.install")}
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

  const g = guideSteps(platform, browser);
  const header = (
    <div className="flex items-center gap-3 rounded-2xl bg-gradient-to-br from-uec-red to-uec-redHover p-3.5 text-on-accent">
      <div className="relative h-12 w-12 shrink-0">
        <Image src="/brand/uec-logo.webp" alt="" fill sizes="48px" className="object-contain" />
      </div>
      <p className="text-xs leading-relaxed">{t("pwa.installText")}</p>
    </div>
  );

  return (
    <>
      {button}
      <Modal isOpen={mode !== null} onClose={() => setMode(null)} maxWidth="sm" title={t("pwa.installTitle")}>
        {mode === "auto" ? (
          <div className="space-y-5">
            {header}
            {canPrompt ? (
              <div className="space-y-3 text-center animate-fade-up">
                <p className="text-sm font-semibold text-white">C&apos;est prêt : installation en un geste.</p>
                <Button className="w-full h-12 text-[15px]" onClick={() => void install()} isLoading={busy}>
                  <Zap size={17} /> Installer maintenant
                </Button>
                <p className="text-[11px] text-slate-500">
                  {platform === "android" ? "Android ouvre sa fenêtre d'installation : touchez « Installer »." : "Le navigateur ouvre sa fenêtre d'installation."}
                </p>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <div className="mx-auto h-14 w-14 rounded-full border-4 border-uec-red/20 border-t-uec-red animate-spin" aria-hidden />
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-white">Préparation de l&apos;installation…</p>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {browser === "samsung" ? "Samsung Internet" : browser === "edge" ? "Edge" : browser === "brave" ? "Brave" : "Chrome"} autorise
                    l&apos;installation automatique après quelques secondes sur le site. Gardez cette fenêtre ouverte : le bouton
                    « Installer maintenant » apparaît tout seul.
                  </p>
                </div>
                <div className="h-1.5 rounded-full bg-uec-elevated overflow-hidden">
                  <div className="h-full bg-uec-red transition-all duration-1000" style={{ width: `${Math.min(100, (waited / 35) * 100)}%` }} />
                </div>
                <button type="button" onClick={() => setMode("manual")} className="text-xs text-uec-red font-semibold hover:underline">
                  Installer manuellement
                </button>
              </div>
            )}
            <p className="text-[10px] text-slate-500 text-center leading-relaxed select-all">{diagnostics()}</p>
          </div>
        ) : mode === "manual" ? (
          <div className="space-y-5">
            {header}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-uec-red mb-3">{g.title}</p>
              <ol className="space-y-3">
                {g.steps.map((s, i) => (
                  <li key={i} className="flex items-start gap-3">
                    <span className="h-7 w-7 shrink-0 rounded-full bg-uec-red text-on-accent flex items-center justify-center text-xs font-bold">{i + 1}</span>
                    <span className="flex items-start gap-2 text-sm text-slate-300 pt-1 leading-snug">
                      <span className="text-uec-red mt-0.5 shrink-0">{s.icon}</span>
                      <span>{s.text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            {chromium && platform !== "ios" && (
              <button type="button" onClick={() => setMode("auto")} className="w-full text-xs text-uec-red font-semibold hover:underline">
                Réessayer l&apos;installation automatique
              </button>
            )}
            <Button className="w-full" onClick={() => setMode(null)}>
              Compris
            </Button>
            <p className="text-[10px] text-slate-500 text-center leading-relaxed select-all">{diagnostics()}</p>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
