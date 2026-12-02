"use client";

import React, { useState, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useTranslation } from "@/lib/i18n/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Mail, Lock, Eye, EyeOff, ShieldAlert, ArrowRight, KanbanSquare, CalendarClock, TrendingUp, Moon, Sun } from "lucide-react";
import { InstallAppButton } from "@/components/pwa/install-button";
import { BrandLoader } from "@/components/ui/brand-loader";
import { useTheme } from "@/lib/theme/theme-context";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Only same-site paths are accepted (prevents open redirects via ?redirect=https://…)
  const requested = searchParams.get("redirect");
  const redirectPath = requested && requested.startsWith("/") && !requested.startsWith("//") && !requested.startsWith("/\\") ? requested : "/dashboard";
  const initialError =
    searchParams.get("error") === "account_inactive"
      ? "Votre compte est désactivé ou n'a pas encore de profil. Contactez un administrateur de la plateforme."
      : null;
  const { t } = useTranslation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);

  const supabase = createClient();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        const unreachable =
          error.name === "AuthRetryableFetchError" || (typeof error.status === "number" && (error.status === 0 || error.status >= 500));
        setErrorMessage(
          error.message === "Invalid login credentials"
            ? "Identifiants invalides. Vérifiez votre adresse email et votre mot de passe."
            : unreachable
              ? "Le serveur d'authentification ne répond pas (projet Supabase en pause ou indisponible). Réessayez plus tard."
              : error.message
        );
        setIsLoading(false);
        return;
      }

      // Hard redirect to ensure server-side middleware and cookies sync
      window.location.href = redirectPath;
    } catch (err: any) {
      setErrorMessage(err.message || "Une erreur inattendue est survenue.");
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-uec-surface border border-uec-border rounded-3xl p-6 sm:p-8 shadow-2xl space-y-6">
      {errorMessage && (
        <div className="p-3 rounded-lg bg-red-950/60 border border-red-800 text-xs text-red-300 flex items-start gap-2.5">
          <ShieldAlert size={16} className="shrink-0 text-red-400 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            {t("auth.emailLabel")}
          </label>
          <Input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t("auth.emailPlaceholder")}
            icon={<Mail size={16} />}
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-semibold text-slate-300">
              {t("auth.passwordLabel")}
            </label>
            <Link
              href="/forgot-password"
              className="text-xs text-uec-red hover:underline font-medium"
            >
              {t("auth.forgotPassword")}
            </Link>
          </div>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("auth.passwordPlaceholder")}
              icon={<Lock size={16} />}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 rtl:right-auto rtl:left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full mt-2"
          isLoading={isLoading}
          variant="primary"
        >
          <span>{isLoading ? t("auth.signingIn") : t("auth.signInButton")}</span>
          {!isLoading && <ArrowRight size={16} className="ml-1 rtl:rotate-180" />}
        </Button>
      </form>

      <div className="pt-4 border-t border-uec-border space-y-2">
        <InstallAppButton variant="login" />
        <p className="text-[11px] text-center text-slate-400">Plein écran, icône sur l&apos;écran d&apos;accueil, ouverture instantanée.</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { t, locale, setLocale } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();

  const features = [
    { icon: <KanbanSquare size={16} />, text: "Tâches, Kanban et validations à deux niveaux" },
    { icon: <CalendarClock size={16} />, text: "Réunions, procès-verbaux et décisions suivies" },
    { icon: <TrendingUp size={16} />, text: "Performance pondérée par la complexité" },
  ];

  return (
    <div className="min-h-[100dvh] bg-uec-bg lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel (red) — top hero on phones, left column on desktop */}
      <section className="relative overflow-hidden bg-gradient-to-br from-uec-red via-uec-red to-uec-redHover text-on-accent px-6 pt-[calc(2.5rem+env(safe-area-inset-top))] pb-16 lg:p-14 flex flex-col">
        <span className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#ffffff]/10" aria-hidden />
        <span className="pointer-events-none absolute -left-20 bottom-0 h-64 w-64 rounded-full bg-[#000000]/10" aria-hidden />
        <div className="relative flex items-center gap-3 lg:gap-4">
          <div className="relative h-16 w-16 lg:h-24 lg:w-24 shrink-0 drop-shadow-[0_10px_20px_rgba(0,0,0,0.35)]">
            <Image src="/brand/uec-logo.webp" alt="UEC" fill sizes="96px" className="object-contain" priority />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.25em] opacity-85">UEC</p>
            <h1 className="text-2xl lg:text-4xl font-extrabold leading-tight">Digital Manager</h1>
            <p className="text-xs lg:text-sm opacity-85 mt-0.5">{t("brand.tagline")}</p>
          </div>
        </div>
        <div className="relative hidden lg:block mt-auto pt-16 space-y-6 max-w-md">
          <p className="text-2xl font-bold leading-snug">Pilotez l&apos;équipe Digital : planification, exécution, suivi et évaluation.</p>
          <ul className="space-y-3">
            {features.map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-sm">
                <span className="h-8 w-8 rounded-lg bg-[#ffffff]/15 flex items-center justify-center">{f.icon}</span>
                {f.text}
              </li>
            ))}
          </ul>
          <p className="text-xs opacity-75">© 2021 — 2026 Union des Étudiants Clubistes (UEC)</p>
        </div>
      </section>

      {/* Form */}
      <section className="relative -mt-10 lg:mt-0 px-4 pb-[calc(2rem+env(safe-area-inset-bottom))] lg:p-10 flex flex-col items-center justify-center">
        <div className="w-full max-w-md space-y-5">
          <div className="flex items-center justify-end gap-2">
            {(["fr", "ar", "en"] as const).map((lang) => (
              <button
                key={lang}
                onClick={() => setLocale(lang)}
                className={`text-xs px-2.5 py-1 rounded-md font-semibold transition-all ${
                  locale === lang
                    ? "bg-uec-red text-on-accent"
                    : "text-slate-400 hover:text-uec-red bg-uec-surface border border-uec-border"
                }`}
              >
                {lang.toUpperCase()}
              </button>
            ))}
            <button
              type="button"
              onClick={toggleTheme}
              className="h-7 w-7 flex items-center justify-center rounded-md bg-uec-surface border border-uec-border text-slate-400 hover:text-uec-red"
              aria-label={resolvedTheme === "dark" ? t("theme.light") : t("theme.dark")}
            >
              {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
          </div>

          <div className="space-y-1 px-1">
            <h2 className="text-xl font-bold text-white">{t("auth.signInButton")}</h2>
            <p className="text-xs text-slate-400">{t("auth.loginSubtitle")}</p>
          </div>

          <Suspense
            fallback={
              <div className="bg-uec-surface border border-uec-border rounded-3xl p-10">
                <BrandLoader size={56} />
              </div>
            }
          >
            <LoginForm />
          </Suspense>

          <p className="lg:hidden text-center text-[11px] text-slate-400">© 2021 — 2026 Union des Étudiants Clubistes (UEC)</p>
        </div>
      </section>
    </div>
  );
}
