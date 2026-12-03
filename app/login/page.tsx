"use client";

import React, { useEffect, useState, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useTranslation } from "@/lib/i18n/context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShieldAlert,
  ArrowRight,
  KanbanSquare,
  CalendarClock,
  TrendingUp,
  Moon,
  Sun,
  ShieldCheck,
  Keyboard,
  Sparkles,
} from "lucide-react";
import { InstallAppButton } from "@/components/pwa/install-button";
import { BrandLoader } from "@/components/ui/brand-loader";
import { LedLogo } from "@/components/brand/led-logo";
import { useTheme } from "@/lib/theme/theme-context";
import { cn } from "@/lib/utils";

const LAST_EMAIL_KEY = "uec_last_email";
const DEPARTMENTS = ["Rédaction", "Design", "Media", "Administration"];

function greeting(): string {
  const h = new Date().getHours();
  return h < 5 ? "Bonne nuit" : h < 12 ? "Bonjour" : h < 18 ? "Bon après-midi" : "Bonsoir";
}

function LoginForm() {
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
  const [remember, setRemember] = useState(true);
  const [knownEmail, setKnownEmail] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialError);
  const [shake, setShake] = useState(false);

  // Smart: remember the last address used on this device
  useEffect(() => {
    try {
      const last = localStorage.getItem(LAST_EMAIL_KEY);
      if (last) {
        setEmail(last);
        setKnownEmail(last);
      }
    } catch {
      /* private mode */
    }
  }, []);

  const fail = (message: string) => {
    setErrorMessage(message);
    setIsLoading(false);
    setShake(true);
    window.setTimeout(() => setShake(false), 450);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });

      if (error) {
        const unreachable =
          error.name === "AuthRetryableFetchError" || (typeof error.status === "number" && (error.status === 0 || error.status >= 500));
        fail(
          error.message === "Invalid login credentials"
            ? "Identifiants invalides. Vérifiez votre adresse email et votre mot de passe."
            : unreachable
              ? "Le serveur d'authentification ne répond pas (projet Supabase en pause ou indisponible). Réessayez plus tard."
              : error.message
        );
        return;
      }

      try {
        if (remember) localStorage.setItem(LAST_EMAIL_KEY, email.trim());
        else localStorage.removeItem(LAST_EMAIL_KEY);
      } catch {
        /* ignore */
      }
      // Hard redirect to ensure server-side middleware and cookies sync
      window.location.href = redirectPath;
    } catch (err) {
      fail(err instanceof Error ? err.message : "Une erreur inattendue est survenue.");
    }
  };

  const onPasswordKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === "function") setCapsLock(e.getModifierState("CapsLock"));
  };

  return (
    <div className={cn("space-y-5", shake && "animate-[shake_0.4s_ease-in-out]")}>
      {errorMessage && (
        <div role="alert" className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 flex items-start gap-2.5 animate-fade-up">
          <ShieldAlert size={16} className="shrink-0 text-red-400 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}

      {knownEmail && email === knownEmail && (
        <button
          type="button"
          onClick={() => {
            setEmail("");
            setKnownEmail(null);
          }}
          className="w-full flex items-center gap-3 rounded-2xl border border-uec-border bg-uec-surface px-3.5 py-2.5 text-left rtl:text-right hover:border-uec-red/40 transition-colors"
        >
          <span className="h-9 w-9 shrink-0 rounded-full bg-uec-red text-on-accent flex items-center justify-center text-sm font-bold uppercase">
            {knownEmail.charAt(0)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[11px] text-slate-500">Continuer en tant que</span>
            <span className="block text-sm font-semibold text-white truncate">{knownEmail}</span>
          </span>
          <span className="text-[11px] text-uec-red font-semibold shrink-0">Changer</span>
        </button>
      )}

      <form onSubmit={handleLogin} className="space-y-4">
        {!(knownEmail && email === knownEmail) && (
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-slate-300 mb-1.5">
              {t("auth.emailLabel")}
            </label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth.emailPlaceholder")}
              icon={<Mail size={16} />}
              autoComplete="username"
              inputMode="email"
              enterKeyHint="next"
              autoCapitalize="none"
              spellCheck={false}
              className="h-12 rounded-xl text-[15px]"
            />
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="password" className="text-xs font-semibold text-slate-300">
              {t("auth.passwordLabel")}
            </label>
            <Link href="/forgot-password" className="text-xs text-uec-red hover:underline font-semibold">
              {t("auth.forgotPassword")}
            </Link>
          </div>
          <div className="relative">
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyUp={onPasswordKey}
              onKeyDown={onPasswordKey}
              placeholder={t("auth.passwordPlaceholder")}
              icon={<Lock size={16} />}
              autoComplete="current-password"
              enterKeyHint="go"
              className="h-12 rounded-xl text-[15px] pr-11 rtl:pr-10 rtl:pl-11"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
              className="absolute right-3 rtl:right-auto rtl:left-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-uec-red"
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {capsLock && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-amber-500">
              <Keyboard size={13} /> Verrouillage majuscules activé
            </p>
          )}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-400 select-none cursor-pointer">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-[#CC0F18]" />
          Se souvenir de mon adresse sur cet appareil
        </label>

        <Button type="submit" className="w-full h-12 rounded-xl text-[15px] font-semibold" isLoading={isLoading} variant="primary">
          <span>{isLoading ? t("auth.signingIn") : t("auth.signInButton")}</span>
          {!isLoading && <ArrowRight size={17} className="ml-1 rtl:rotate-180" />}
        </Button>
      </form>

    </div>
  );
}

export default function LoginPage() {
  const { t, locale, setLocale } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [hello, setHello] = useState<string | null>(null);
  useEffect(() => setHello(greeting()), []);

  const features = [
    { icon: <KanbanSquare size={15} />, text: "Tâches & Kanban" },
    { icon: <CalendarClock size={15} />, text: "Réunions & PV" },
    { icon: <TrendingUp size={15} />, text: "Performance" },
  ];

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#09090b] text-[#fafafa] flex flex-col">
      <style>{`@keyframes shake{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(3px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}`}</style>

      {/* Moving red light (aurora) + fading grid */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="aurora-blob h-[36rem] w-[36rem] -top-56 -left-44 bg-[#CC0F18]/60" style={{ animation: "aurora-drift-1 16s ease-in-out infinite" }} />
        <div className="aurora-blob h-[30rem] w-[30rem] top-1/3 -right-52 bg-[#ff2d3c]/35" style={{ animation: "aurora-drift-2 19s ease-in-out infinite" }} />
        <div className="aurora-blob h-[28rem] w-[28rem] -bottom-48 left-[15%] bg-[#7a0a10]/70" style={{ animation: "aurora-drift-3 22s ease-in-out infinite" }} />
        <div className="absolute inset-0 aurora-grid" />
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#09090b] to-transparent" />
      </div>

      {/* Top bar */}
      <header className="relative z-10 flex items-center justify-between gap-3 px-5 pt-[calc(1rem+env(safe-area-inset-top))] lg:px-10 lg:pt-8">
        <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.28em] text-[#ffffff]/70">UEC · Pôle Digital</span>
        <div className="flex items-center gap-1.5">
          {(["fr", "ar", "en"] as const).map((lang) => (
            <button
              key={lang}
              onClick={() => setLocale(lang)}
              className={cn(
                "text-[11px] h-7 min-w-[2rem] px-2 rounded-lg font-bold transition-all",
                locale === lang ? "bg-[#ffffff] text-[#CC0F18]" : "bg-[#ffffff]/10 text-[#ffffff]/80 hover:bg-[#ffffff]/20"
              )}
            >
              {lang.toUpperCase()}
            </button>
          ))}
          <button
            type="button"
            onClick={toggleTheme}
            className="h-7 w-7 flex items-center justify-center rounded-lg bg-[#ffffff]/10 text-[#ffffff]/80 hover:bg-[#ffffff]/20"
            aria-label={resolvedTheme === "dark" ? t("theme.light") : t("theme.dark")}
          >
            {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {/* Centre */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-8">
        <LedLogo size={112} priority className="lg:scale-110" />
        <h1 className="mt-9 text-[2rem] sm:text-[2.5rem] font-extrabold tracking-tight leading-none bg-gradient-to-b from-[#ffffff] to-[#ffb4b9] bg-clip-text text-transparent">
          Digital Manager
        </h1>
        <p className="mt-2 text-sm text-[#ffffff]/60 text-center">{t("brand.tagline")}</p>

        <section className="mt-8 w-full max-w-[25rem] rounded-[1.75rem] border border-[#ffffff]/10 bg-uec-surface/95 backdrop-blur-xl p-6 sm:p-7 shadow-[0_30px_80px_-24px_rgba(204,15,24,0.6)] animate-fade-up">
          <div className="mb-5 space-y-1">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-uec-red min-h-[1rem]">
              <Sparkles size={13} /> {hello ? `${hello} 👋` : "\u00a0"}
            </p>
            <h2 className="text-xl font-extrabold text-white">Connexion à votre espace</h2>
          </div>
          <Suspense fallback={<div className="py-8"><BrandLoader size={52} /></div>}>
            <LoginForm />
          </Suspense>
        </section>

        <div className="mt-6 flex flex-col items-center gap-4">
          <InstallAppButton variant="glass" />
          <ul className="hidden sm:flex items-center gap-5 text-[12px] text-[#ffffff]/55">
            {features.map((f) => (
              <li key={f.text} className="flex items-center gap-1.5">
                <span className="text-[#ff6b73]">{f.icon}</span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
      </main>

      <footer className="relative z-10 px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-center space-y-1">
        <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#ffffff]/50">
          <ShieldCheck size={13} className="text-[#22c55e]" /> Connexion chiffrée · accès selon votre rôle
        </p>
        <p className="text-[10px] text-[#ffffff]/35">Rédaction · Design · Media · Administration — © 2021-2026 UEC</p>
      </footer>
    </div>
  );
}
