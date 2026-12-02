"use client";

import React, { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useTranslation, type Locale } from "@/lib/i18n/context";
import { useTheme, type ThemePreference } from "@/lib/theme/theme-context";
import { createClient } from "@/lib/supabase/client";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChipsInput, Field, Section, Segmented, inputClass } from "@/components/ui/extras";
import { useToast } from "@/components/ui/toast";
import { setAvatarAction, updateMyProfileAction, updatePreferencesAction } from "@/app/actions/profile";
import { roleMeta } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { Camera, Cloud, KeyRound, Loader2, Moon, Monitor, Sun, Trash2, CheckCircle2, AlertTriangle } from "lucide-react";

const SKILLS = ["rédaction", "seo", "journalisme", "affiches", "photoshop", "illustrator", "figma", "motion", "photographie", "vidéo", "montage", "réseaux sociaux", "planning"];

const DRIVE_MESSAGES: Record<string, { ok: boolean; text: string }> = {
  connected: { ok: true, text: "Google Drive connecté avec succès." },
  denied: { ok: false, text: "Connexion Google refusée." },
  invalid_state: { ok: false, text: "Session de connexion expirée, réessayez." },
  no_refresh_token: { ok: false, text: "Google n'a pas fourni d'accès permanent : retirez l'accès dans votre compte Google puis réessayez." },
  not_configured: { ok: false, text: "L'intégration Google Drive n'est pas configurée sur ce serveur." },
  error: { ok: false, text: "Erreur lors de la connexion à Google Drive." },
};

export function SettingsView({
  initial,
  preferences,
  drive,
  driveFlash,
}: {
  initial: { id: string; full_name: string; email: string; role: string; job_title: string | null; phone: string | null; bio: string | null; skills: string[]; avatar_url: string | null; department: string | null; capacity: number };
  preferences: { email_notifications: boolean; push_notifications: boolean; theme: string; language: string };
  drive: { configured: boolean; connected: boolean; email: string | null };
  driveFlash: string | null;
}) {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const { locale, setLocale } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const [isPending, startTransition] = useTransition();
  const [form, setForm] = useState({
    full_name: initial.full_name,
    job_title: initial.job_title ?? "",
    phone: initial.phone ?? "",
    bio: initial.bio ?? "",
    skills: initial.skills,
  });
  const [avatar, setAvatar] = useState(initial.avatar_url);
  const [uploading, setUploading] = useState(false);
  const [prefs, setPrefs] = useState(preferences);
  const [pwd, setPwd] = useState({ next: "", confirm: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const flash = driveFlash ? DRIVE_MESSAGES[driveFlash] : null;
  const meta = roleMeta(initial.role);

  const saveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateMyProfileAction(form);
      showToast(res.message, res.success ? "success" : "error");
      if (res.success) {
        await refreshProfile();
        router.refresh();
      }
    });
  };

  const uploadAvatar = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2 * 1024 * 1024) {
      showToast("Image PNG/JPG/WEBP de 2 Mo maximum.", "error");
      return;
    }
    setUploading(true);
    const supabase = createClient();
    const ext = file.name.split(".").pop()?.toLowerCase() || "png";
    const path = `${initial.id}/avatar-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("avatars").upload(path, file, { contentType: file.type, upsert: true });
    if (error) {
      showToast(error.message, "error");
      setUploading(false);
      return;
    }
    const url = supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
    const res = await setAvatarAction(url);
    setUploading(false);
    showToast(res.message, res.success ? "success" : "error");
    if (res.success) {
      setAvatar(url);
      await refreshProfile();
      router.refresh();
    }
  };

  const savePrefs = (patch: Partial<typeof prefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    startTransition(async () => {
      const res = await updatePreferencesAction(patch);
      if (!res.success) showToast(res.message, "error");
    });
  };

  const changeTheme = (value: ThemePreference) => {
    setTheme(value);
    savePrefs({ theme: value });
  };

  const changeLanguage = (value: Locale) => {
    setLocale(value);
    savePrefs({ language: value });
  };

  const changePassword = (e: React.FormEvent) => {
    e.preventDefault();
    if (pwd.next.length < 8) return showToast("8 caractères minimum.", "error");
    if (pwd.next !== pwd.confirm) return showToast("Les mots de passe ne correspondent pas.", "error");
    startTransition(async () => {
      const { error } = await createClient().auth.updateUser({ password: pwd.next });
      showToast(error ? error.message : "Mot de passe modifié.", error ? "error" : "success");
      if (!error) setPwd({ next: "", confirm: "" });
    });
  };

  const disconnectDrive = () =>
    startTransition(async () => {
      const res = await fetch("/api/google/disconnect", { method: "POST" });
      showToast(res.ok ? "Google Drive déconnecté." : "Déconnexion impossible.", res.ok ? "success" : "error");
      router.refresh();
    });

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Paramètres</h1>
        <p className="text-sm text-slate-400">Profil, apparence, notifications et intégrations.</p>
      </div>

      <Section title="Profil" description="Ces informations alimentent l'attribution intelligente et les évaluations.">
        <form onSubmit={saveProfile} className="space-y-5">
          <div className="flex items-center gap-5">
            <div className="relative">
              <Avatar src={avatar} name={form.full_name} size="xl" />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-uec-red text-on-accent flex items-center justify-center ring-4 ring-uec-surface"
                aria-label="Changer la photo"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
              </button>
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={(e) => uploadAvatar(e.target.files?.[0])} />
            </div>
            <div>
              <p className="text-lg font-semibold text-white">{form.full_name}</p>
              <p className="text-sm text-slate-400">{initial.email}</p>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant={meta.variant}>{meta.label}</Badge>
                {initial.department && <span className="text-xs text-slate-400">{initial.department}</span>}
                <span className="text-xs text-slate-500">· capacité {initial.capacity} h/sem.</span>
              </div>
              {avatar && (
                <button
                  type="button"
                  onClick={() =>
                    startTransition(async () => {
                      const res = await setAvatarAction(null);
                      if (res.success) {
                        setAvatar(null);
                        await refreshProfile();
                      }
                    })
                  }
                  className="text-[11px] text-slate-400 hover:text-rose-400 mt-1 inline-flex items-center gap-1"
                >
                  <Trash2 size={11} /> Retirer la photo
                </button>
              )}
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Nom complet" required>
              <input className={inputClass} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
            </Field>
            <Field label="Fonction">
              <input className={inputClass} value={form.job_title} onChange={(e) => setForm({ ...form, job_title: e.target.value })} placeholder="Ex. Graphiste, Rédacteur web…" />
            </Field>
            <Field label="Téléphone">
              <input className={inputClass} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Compétences">
              <ChipsInput value={form.skills} onChange={(v) => setForm({ ...form, skills: v })} suggestions={SKILLS} />
            </Field>
          </div>
          <Field label="Bio">
            <textarea className={cn(inputClass, "min-h-[80px]")} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} maxLength={600} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" isLoading={isPending}>
              Enregistrer le profil
            </Button>
          </div>
        </form>
      </Section>

      <Section title="Apparence & langue">
        <div className="grid sm:grid-cols-2 gap-6">
          <Field label="Thème">
            <Segmented
              value={(theme as ThemePreference) || "dark"}
              onChange={changeTheme}
              options={[
                { value: "light", label: <><Sun size={13} /> Clair</> },
                { value: "dark", label: <><Moon size={13} /> Sombre</> },
                { value: "system", label: <><Monitor size={13} /> Système</> },
              ]}
            />
          </Field>
          <Field label="Langue de l'interface">
            <Segmented
              value={locale}
              onChange={changeLanguage}
              options={[
                { value: "fr", label: "Français" },
                { value: "ar", label: "العربية" },
                { value: "en", label: "English" },
              ]}
            />
          </Field>
        </div>
      </Section>

      <Section title="Notifications" description="Les notifications internes (tâches, échéances, mentions, validations, réunions) sont toujours actives dans l'application.">
        <div className="space-y-3">
          {[
            { key: "email_notifications" as const, label: "Recevoir un résumé par e-mail" },
            { key: "push_notifications" as const, label: "Notifications du navigateur" },
          ].map((p) => (
            <label key={p.key} className="flex items-center justify-between gap-4 text-sm text-slate-300">
              {p.label}
              <input type="checkbox" checked={prefs[p.key]} onChange={(e) => savePrefs({ [p.key]: e.target.checked })} className="h-4 w-4 accent-[#D62839]" />
            </label>
          ))}
        </div>
      </Section>

      <Section title={<span className="flex items-center gap-2"><Cloud size={15} className="text-sky-400" /> Google Drive</span>} description="Importez des fichiers Drive dans Documents et partagez vos documents vers Drive.">
        {flash && (
          <p className={cn("text-xs rounded-lg border p-2.5 mb-3 flex items-center gap-2", flash.ok ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200" : "border-amber-500/30 bg-amber-500/10 text-amber-200")}>
            {flash.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />} {flash.text}
          </p>
        )}
        {!drive.configured ? (
          <p className="text-sm text-slate-400">
            Intégration non configurée. Un administrateur doit renseigner <code className="text-uec-cyan">GOOGLE_CLIENT_ID</code>,{" "}
            <code className="text-uec-cyan">GOOGLE_CLIENT_SECRET</code> et <code className="text-uec-cyan">GOOGLE_TOKEN_ENCRYPTION_KEY</code>.
          </p>
        ) : drive.connected ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-slate-300">
              Connecté en tant que <span className="font-semibold text-white">{drive.email ?? "compte Google"}</span>
            </p>
            <Button variant="outline" size="sm" onClick={disconnectDrive} isLoading={isPending}>
              Déconnecter
            </Button>
          </div>
        ) : (
          <a href="/api/google/connect">
            <Button>
              <Cloud size={14} /> Connecter mon Google Drive
            </Button>
          </a>
        )}
      </Section>

      <Section title={<span className="flex items-center gap-2"><KeyRound size={15} /> Sécurité</span>}>
        <form onSubmit={changePassword} className="grid sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
          <Field label="Nouveau mot de passe">
            <input type="password" autoComplete="new-password" className={inputClass} value={pwd.next} onChange={(e) => setPwd({ ...pwd, next: e.target.value })} />
          </Field>
          <Field label="Confirmation">
            <input type="password" autoComplete="new-password" className={inputClass} value={pwd.confirm} onChange={(e) => setPwd({ ...pwd, confirm: e.target.value })} />
          </Field>
          <Button type="submit" variant="secondary" isLoading={isPending}>
            Modifier
          </Button>
        </form>
      </Section>
    </div>
  );
}
