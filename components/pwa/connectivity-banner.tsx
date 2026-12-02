"use client";

import React from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { useTranslation } from "@/lib/i18n/context";
import { usePwa } from "./pwa-provider";

/** Offline warning and "new version available" prompt (service worker update). */
export function ConnectivityBanner() {
  const { online, updateReady, applyUpdate } = usePwa();
  const { t } = useTranslation();
  if (online && !updateReady) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-[70] pt-safe pointer-events-none">
      {!online && (
        <div className="mx-auto mt-2 w-fit max-w-[92vw] pointer-events-auto flex items-center gap-2 rounded-full bg-[#18181b] text-[#fafafa] text-xs font-medium px-4 py-2 shadow-xl">
          <WifiOff size={14} className="text-[#ff4d57]" /> {t("pwa.offline")}
        </div>
      )}
      {online && updateReady && (
        <div className="mx-auto mt-2 w-fit max-w-[92vw] pointer-events-auto flex items-center gap-3 rounded-full bg-uec-red text-on-accent text-xs font-medium pl-4 pr-1.5 py-1.5 shadow-brand">
          {t("pwa.update")}
          <button onClick={applyUpdate} className="flex items-center gap-1 rounded-full bg-[#fff] text-[#CC0F18] font-bold px-3 py-1">
            <RefreshCw size={12} /> {t("pwa.reload")}
          </button>
        </div>
      )}
    </div>
  );
}
