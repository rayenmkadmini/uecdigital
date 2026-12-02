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

      <div className="flex items-center gap-3 text-[11px] text-slate-500">
        <span className="h-px flex-1 bg-uec-border" />
        ou
        <span className="h-px flex-1 bg-uec-border" />
      </div>

      <div className="space-y-1.5">
        <InstallAppButton variant="login" />
        <p className="text-[11px] text-center text-slate-500">Plein écran · icône sur l&apos;écran d&apos;accueil · ouverture instantanée</p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { t, locale, setLocale } = useTranslation();
  const { resolvedTheme, toggleTheme } = useTheme();
  const [hello, setHello] = useState<string | null>(null);
  useEffect(() => setHello(greeting()), []);

  const features = [
    { icon: <KanbanSquare size={18} />, title: "Tâches & Kanban", text: "Validation à deux niveaux, glisser-déposer" },
    { icon: <CalendarClock size={18} />, title: "Réunions", text: "Procès-verbaux, décisions, tâches générées" },
    { icon: <TrendingUp size={18} />, title: "Performance", text: "Score pondéré par la complexité" },
  ];

  const switcher = (onRed: boolean) => (
    <div className="flex items-center gap-1.5">
      {(["fr", "ar", "en"] as const).map((lang) => (
        <button
          key={lang}
          onClick={() => setLocale(lang)}
          className={cn(
            "text-[11px] h-7 min-w-[2rem] px-2 rounded-lg font-bold transition-all",
            onRed
              ? locale === lang
                ? "bg-[#ffffff] text-[#CC0F18]"
                : "bg-[#ffffff]/15 text-[#ffffff] hover:bg-[#ffffff]/25"
              : locale === lang
                ? "bg-uec-red text-on-accent"
                : "text-slate-400 hover:text-uec-red bg-uec-surface border border-uec-border"
          )}
        >
          {lang.toUpperCase()}
        </button>
      ))}
      <button
        type="button"
        onClick={toggleTheme}
        className={cn(
          "h-7 w-7 flex items-center justify-center rounded-lg transition-colors",
          onRed ? "bg-[#ffffff]/15 text-[#ffffff] hover:bg-[#ffffff]/25" : "bg-uec-surface border border-uec-border text-slate-400 hover:text-uec-red"
        )}
        aria-label={resolvedTheme === "dark" ? t("theme.light") : t("theme.dark")}
      >
        {resolvedTheme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
      </button>
    </div>
  );

  return (
    <div className="min-h-[100dvh] flex flex-col lg:grid lg:grid-cols-[1.1fr_1fr] bg-uec-red lg:bg-uec-bg">
      <style>{`@keyframes shake{10%,90%{transform:translateX(-1px)}20%,80%{transform:translateX(3px)}30%,50%,70%{transform:translateX(-6px)}40%,60%{transform:translateX(6px)}}`}</style>

      {/* ───────── Brand panel (red) ───────── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-uec-red via-uec-red to-uec-redHover text-on-accent">
        {/* decorative shapes + logo watermark */}
        <span className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#ffffff]/10" aria-hidden />
        <span className="pointer-events-none absolute -left-24 bottom-[-6rem] h-72 w-72 rounded-full bg-[#000000]/10" aria-hidden />
        <div className="pointer-events-none absolute -right-20 bottom-[-4rem] hidden lg:block h-[30rem] w-[30rem] opacity-[0.07] rotate-[-12deg]" aria-hidden>
          <Image src="/brand/uec-logo.webp" alt="" fill sizes="480px" className="object-contain" />
        </div>

        <div className="relative h-full flex flex-col px-6 pt-[calc(1rem+env(safe-area-inset-top))] pb-14 lg:p-14">
          <div className="flex items-center justify-between lg:hidden">
            <span className="text-[11px] font-bold uppercase tracking-[0.25em] opacity-85">UEC · Pôle Digital</span>
            {switcher(true)}
          </div>

          {/* Mobile: centred hero · Desktop: header row */}
          <div className="mt-6 lg:mt-0 flex flex-col items-center text-center lg:flex-row lg:items-center lg:text-left rtl:lg:text-right gap-4">
            <div className="relative h-28 w-28 lg:h-20 lg:w-20 shrink-0 drop-shadow-[0_14px_28px_rgba(0,0,0,0.35)] animate-fade-up">
              <Image src="/brand/uec-logo.webp" alt="UEC" fill sizes="112px" className="object-contain" priority />
            </div>
            <div>
              <p className="hidden lg:block text-[11px] font-bold uppercase tracking-[0.25em] opacity-85">UEC · Pôle Digital</p>
              <h1 className="text-[1.75rem] lg:text-4xl font-extrabold leading-tight">Digital Manager</h1>
              <p className="text-xs lg:text-sm opacity-85 mt-1">{t("brand.tagline")}</p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap justify-center lg:justify-start gap-1.5">
            {DEPARTMENTS.map((d) => (
              <span key={d} className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-[#ffffff]/15 border border-[#ffffff]/15">
                {d}
              </span>
            ))}
          </div>

          <div className="hidden lg:block mt-auto pt-12 space-y-7 max-w-lg">
            <p className="text-3xl font-bold leading-snug">
              Planifiez, exécutez, suivez et évaluez le travail de toute l&apos;équipe Digital.
            </p>
            <div className="grid grid-cols-3 gap-3">
              {features.map((f) => (
                <div key={f.title} className="rounded-2xl bg-[#ffffff]/10 border border-[#ffffff]/15 p-4 backdrop-blur-sm">
                  <span className="h-9 w-9 rounded-xl bg-[#ffffff] text-[#CC0F18] flex items-center justify-center">{f.icon}</span>
                  <p className="mt-3 text-sm font-bold">{f.title}</p>
                  <p className="mt-1 text-[11px] opacity-85 leading-snug">{f.text}</p>
                </div>
              ))}
            </div>
            <p className="text-xs opacity-75">© 2021 — 2026 Union des Étudiants Clubistes (UEC)</p>
          </div>
        </div>
      </section>

      {/* ───────── Form (white / dark sheet) ───────── */}
      <section className="relative z-10 flex-1 -mt-8 lg:mt-0 rounded-t-[2rem] lg:rounded-none bg-uec-bg px-5 pt-7 pb-[calc(1.75rem+env(safe-area-inset-bottom))] lg:p-12 flex flex-col">
        <div className="hidden lg:flex justify-end">{switcher(false)}</div>

        <div className="w-full max-w-[26rem] mx-auto my-auto lg:py-10 space-y-6">
          <div className="space-y-1.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-uec-red min-h-[1rem]">
              <Sparkles size={13} /> {hello ? `${hello} 👋` : " "}
            </p>
            <h2 className="text-2xl font-extrabold text-white">Connexion à votre espace</h2>
            <p className="text-sm text-slate-400">{t("auth.loginSubtitle")}</p>
          </div>

          <Suspense fallback={<div className="py-10"><BrandLoader size={56} /></div>}>
            <LoginForm />
          </Suspense>

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
            <ShieldCheck size={13} className="text-emerald-500" /> Connexion chiffrée · accès selon votre rôle
          </p>
          <p className="lg:hidden text-center text-[11px] text-slate-500">© 2021 — 2026 Union des Étudiants Clubistes (UEC)</p>
        </div>
      </section>
    </div>
  );
}
