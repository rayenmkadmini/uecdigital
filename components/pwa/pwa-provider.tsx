"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

declare global {
  interface Window {
    __uecInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

export type InstallPlatform = "ios" | "android" | "desktop";

type InstallCapableNavigator = Navigator & {
  /** Web Install API (Chromium): installs the current site in one call, from a user gesture. */
  install?: (...args: unknown[]) => Promise<unknown>;
  getInstalledRelatedApps?: () => Promise<{ platform: string; url?: string; id?: string }[]>;
};

interface PwaContextValue {
  /** The browser can install right now from a click (deferred prompt or Web Install API). */
  canPrompt: boolean;
  /** Running as the installed app (standalone window). */
  isInstalled: boolean;
  platform: InstallPlatform;
  promptInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
  online: boolean;
  updateReady: boolean;
  applyUpdate: () => void;
}

const PwaContext = createContext<PwaContextValue | null>(null);

/**
 * Captures the browser's install prompt as early as possible (an inline script
 * in <head> stores it before React hydrates), registers the service worker,
 * and tracks online / installed / update state.
 */
export const installPromptCaptureScript = `window.__uecInstallPrompt=null;window.addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__uecInstallPrompt=e;window.dispatchEvent(new Event("uec:installable"));});`;

function detectPlatform(): InstallPlatform {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (iOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

function detectInstalled(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    window.matchMedia("(display-mode: fullscreen)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

export function PwaProvider({ children }: { children: React.ReactNode }) {
  const [canPrompt, setCanPrompt] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platform, setPlatform] = useState<InstallPlatform>("desktop");
  const [online, setOnline] = useState(true);
  const [updateReady, setUpdateReady] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    setPlatform(detectPlatform());
    setIsInstalled(detectInstalled());
    setOnline(navigator.onLine);
    const nav = navigator as InstallCapableNavigator;
    const directApi = typeof nav.install === "function";
    setCanPrompt(Boolean(window.__uecInstallPrompt) || directApi);
    // Already installed but opened in a normal browser tab (Chrome desktop / Android)
    nav.getInstalledRelatedApps?.()
      .then((apps) => {
        if (apps.some((a) => a.platform === "webapp")) setIsInstalled(true);
      })
      .catch(() => {});

    const onInstallable = () => setCanPrompt(Boolean(window.__uecInstallPrompt) || directApi);
    const onInstalled = () => {
      window.__uecInstallPrompt = null;
      setCanPrompt(false);
      setIsInstalled(true);
    };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    const mql = window.matchMedia("(display-mode: standalone)");
    const onDisplay = () => setIsInstalled(detectInstalled());

    window.addEventListener("uec:installable", onInstallable);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    mql.addEventListener?.("change", onDisplay);
    return () => {
      window.removeEventListener("uec:installable", onInstallable);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      mql.removeEventListener?.("change", onDisplay);
    };
  }, []);

  // Service worker (production only, so development never serves stale chunks)
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // Reload only when an update the user accepted takes over — never on the very
    // first install (clients.claim() also fires "controllerchange").
    const hadController = Boolean(navigator.serviceWorker.controller);
    let reloaded = false;
    const onController = () => {
      if (reloaded || !hadController) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((reg) => {
        registration.current = reg;
        if (reg.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
        reg.addEventListener("updatefound", () => {
          const sw = reg.installing;
          sw?.addEventListener("statechange", () => {
            if (sw.state === "installed" && navigator.serviceWorker.controller) setUpdateReady(true);
          });
        });
      })
      .catch(() => {
        /* the app keeps working without offline support */
      });
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    return () => navigator.serviceWorker.removeEventListener("controllerchange", onController);
  }, []);

  /**
   * Installs directly, in this order:
   * 1. the browser's deferred install prompt (Chrome / Edge / Samsung / Android);
   * 2. the Web Install API `navigator.install()` (recent Chromium), which works even
   *    before Chrome's engagement heuristic has fired `beforeinstallprompt`.
   * Must be called synchronously from a click (user activation).
   */
  const promptInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    const evt = window.__uecInstallPrompt;
    if (evt) {
      await evt.prompt();
      const choice = await evt.userChoice;
      window.__uecInstallPrompt = null;
      if (choice.outcome === "accepted") setIsInstalled(true);
      return choice.outcome;
    }
    const nav = navigator as InstallCapableNavigator;
    if (typeof nav.install === "function") {
      try {
        await nav.install();
        setIsInstalled(true);
        return "accepted";
      } catch (err) {
        return (err as DOMException)?.name === "AbortError" ? "dismissed" : "unavailable";
      }
    }
    return "unavailable";
  }, []);

  const applyUpdate = useCallback(() => {
    const waiting = registration.current?.waiting;
    if (waiting) waiting.postMessage("SKIP_WAITING");
    else window.location.reload();
  }, []);

  return (
    <PwaContext.Provider value={{ canPrompt, isInstalled, platform, promptInstall, online, updateReady, applyUpdate }}>
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("usePwa must be used inside <PwaProvider>");
  return ctx;
}
