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

export type InstallBrowser = "chrome" | "edge" | "brave" | "samsung" | "firefox" | "safari" | "other";

interface PwaContextValue {
  /** The browser's own install dialog is ready (fired `beforeinstallprompt`): one click installs. */
  canPrompt: boolean;
  browser: InstallBrowser;
  /** Running as the installed app (standalone window). */
  isInstalled: boolean;
  platform: InstallPlatform;
  /** Opens the native install dialog. `onNoDialog` runs if nothing appears (API present but silent). */
  promptInstall: (onNoDialog?: () => void) => Promise<"accepted" | "dismissed" | "unavailable">;
  online: boolean;
  updateReady: boolean;
  applyUpdate: () => void;
  /** Technical summary shown in the install guide (helps support). */
  diagnostics: () => string;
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

function detectBrowser(): InstallBrowser {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  if ((navigator as Navigator & { brave?: unknown }).brave) return "brave";
  if (/SamsungBrowser/i.test(ua)) return "samsung";
  if (/Edg\//.test(ua)) return "edge";
  if (/Firefox|FxiOS/i.test(ua)) return "firefox";
  if (/Chrome|CriOS|Chromium/i.test(ua)) return "chrome";
  if (/Safari/i.test(ua)) return "safari";
  return "other";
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
  const [browser, setBrowser] = useState<InstallBrowser>("other");
  const [online, setOnline] = useState(true);
  const [updateReady, setUpdateReady] = useState(false);
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    setPlatform(detectPlatform());
    setIsInstalled(detectInstalled());
    setOnline(navigator.onLine);
    setBrowser(detectBrowser());
    const nav = navigator as InstallCapableNavigator;
    setCanPrompt(Boolean(window.__uecInstallPrompt));
    // Already installed but opened in a normal browser tab (Chrome desktop / Android)
    nav.getInstalledRelatedApps?.()
      .then((apps) => {
        if (apps.some((a) => a.platform === "webapp")) setIsInstalled(true);
      })
      .catch(() => {});

    const onInstallable = () => setCanPrompt(Boolean(window.__uecInstallPrompt));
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
   * 1. the browser's deferred install prompt (Chrome / Edge / Brave / Samsung / Android) — reliable;
   * 2. the Web Install API — `navigator.install({ manifest })` (current Chromium), falling back
   *    to the older `navigator.install()` shape.
   * Any refusal returns "unavailable"; if the browser shows nothing within 2 s (some Android /
   * Brave builds expose the API without any UI), `onNoDialog` runs so the click never "does nothing".
   * Must be called synchronously from a click (user activation).
   */
  const promptInstall = useCallback(
    async (onNoDialog?: () => void): Promise<"accepted" | "dismissed" | "unavailable"> => {
      // Safety net: if the browser shows nothing within 2 s, explain how to install instead.
      let settled = false;
      const watchdog = window.setTimeout(() => {
        if (!settled) onNoDialog?.();
      }, 2000);
      const done = <T,>(v: T) => {
        settled = true;
        window.clearTimeout(watchdog);
        return v;
      };

      const evt = window.__uecInstallPrompt;
      if (evt) {
        // The deferred prompt always shows the browser's dialog: no safety net needed.
        settled = true;
        window.clearTimeout(watchdog);
        try {
          await evt.prompt();
          const choice = await evt.userChoice;
          window.__uecInstallPrompt = null;
          setCanPrompt(false);
          if (choice.outcome === "accepted") setIsInstalled(true);
          return done(choice.outcome);
        } catch {
          window.__uecInstallPrompt = null;
          setCanPrompt(false);
        }
      }
      const nav = navigator as InstallCapableNavigator;
      if (typeof nav.install === "function") {
        // Current Chromium shape: navigator.install({ manifest }) → native install dialog.
        // Older drafts: navigator.install() for the current document.
        const manifest =
          (document.querySelector('link[rel="manifest"]') as HTMLLinkElement | null)?.href ||
          `${window.location.origin}/manifest.webmanifest`;
        const attempt = async (args: unknown[]) => {
          await nav.install!(...args);
          setIsInstalled(true);
          return done("accepted" as const);
        };
        try {
          return await attempt([{ manifest }]);
        } catch (err) {
          const name = (err as DOMException)?.name;
          if (name === "AbortError") return done("dismissed" as const);
          if (name === "TypeError") {
            try {
              return await attempt([]);
            } catch (err2) {
              if ((err2 as DOMException)?.name === "AbortError") return done("dismissed" as const);
            }
          }
          return done("unavailable" as const);
        }
      }
      return done("unavailable" as const);
    },
    []
  );

  const diagnostics = useCallback(() => {
    const nav = navigator as InstallCapableNavigator;
    const ua = navigator.userAgent;
    const version = ua.match(/(Edg|Chrome|CriOS|Firefox|Version)\/(\d+)/)?.slice(1).join(" ") ?? "?";
    return [
      `${browser} ${version} · ${platform}`,
      `invite native : ${window.__uecInstallPrompt ? "prête" : "non"}`,
      `API install : ${typeof nav.install === "function" ? "oui" : "non"}`,
      `service worker : ${navigator.serviceWorker?.controller ? "actif" : "inactif"}`,
      `https : ${window.isSecureContext ? "oui" : "non"}`,
    ].join(" · ");
  }, [browser, platform]);

  const applyUpdate = useCallback(() => {
    const waiting = registration.current?.waiting;
    if (waiting) waiting.postMessage("SKIP_WAITING");
    else window.location.reload();
  }, []);

  return (
    <PwaContext.Provider value={{ canPrompt, browser, isInstalled, platform, promptInstall, online, updateReady, applyUpdate, diagnostics }}>
      {children}
    </PwaContext.Provider>
  );
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error("usePwa must be used inside <PwaProvider>");
  return ctx;
}
