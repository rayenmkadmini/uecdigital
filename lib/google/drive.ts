import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

/**
 * Google Drive integration (OAuth 2.0 + Drive REST v3, no SDK).
 * Required env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_TOKEN_ENCRYPTION_KEY, NEXT_PUBLIC_SITE_URL.
 * Tokens are stored AES-256-GCM encrypted in public.google_drive_connections (owner-only RLS).
 */

export const DRIVE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/drive.readonly",
  "https://www.googleapis.com/auth/drive.file",
];

const GOOGLE_NATIVE_EXPORT: Record<string, { mime: string; ext: string }> = {
  "application/vnd.google-apps.document": {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: "docx",
  },
  "application/vnd.google-apps.spreadsheet": {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ext: "xlsx",
  },
  "application/vnd.google-apps.presentation": {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ext: "pptx",
  },
  "application/vnd.google-apps.drawing": { mime: "application/pdf", ext: "pdf" },
};

export function isDriveConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_TOKEN_ENCRYPTION_KEY);
}

export function redirectUri(origin?: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || origin || "http://localhost:3000").replace(/\/$/, "");
  return `${base}/api/google/callback`;
}

function key(): Buffer {
  const raw = process.env.GOOGLE_TOKEN_ENCRYPTION_KEY || "";
  if (raw.length < 16) throw new Error("GOOGLE_TOKEN_ENCRYPTION_KEY manquante ou trop courte (16 caractères minimum).");
  return createHash("sha256").update(raw).digest();
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decryptToken(payload: string): string {
  const [iv, tag, data] = payload.split(".");
  const decipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

export function buildAuthUrl(state: string, origin?: string): string {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: redirectUri(origin),
    response_type: "code",
    scope: DRIVE_SCOPES.join(" "),
    access_type: "offline",
    include_granted_scopes: "true",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
}

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      ...body,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google OAuth: ${res.status} ${await res.text()}`);
  return res.json();
}

export function exchangeCode(code: string, origin?: string) {
  return tokenRequest({ code, grant_type: "authorization_code", redirect_uri: redirectUri(origin) });
}

export async function fetchGoogleEmail(accessToken: string): Promise<string | null> {
  const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { email?: string };
  return json.email ?? null;
}

export async function revokeToken(token: string) {
  await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`, { method: "POST" }).catch(() => undefined);
}

type Supa = SupabaseClient<Database>;

/** Returns a valid access token for the user, refreshing (and persisting) it when needed. */
export async function getAccessToken(supabase: Supa, userId: string): Promise<string> {
  const { data: conn } = await supabase
    .from("google_drive_connections")
    .select("encrypted_refresh_token, encrypted_access_token, access_token_expires_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (!conn) throw new Error("Aucun compte Google Drive connecté.");

  const valid =
    conn.encrypted_access_token &&
    conn.access_token_expires_at &&
    new Date(conn.access_token_expires_at).getTime() > Date.now() + 60_000;
  if (valid) return decryptToken(conn.encrypted_access_token as string);

  const refreshed = await tokenRequest({ grant_type: "refresh_token", refresh_token: decryptToken(conn.encrypted_refresh_token) });
  await supabase
    .from("google_drive_connections")
    .update({
      encrypted_access_token: encryptToken(refreshed.access_token),
      access_token_expires_at: new Date(Date.now() + refreshed.expires_in * 1000).toISOString(),
    })
    .eq("user_id", userId);
  return refreshed.access_token;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
}

export async function listDriveFiles(token: string, query?: string, pageToken?: string) {
  const q = ["trashed = false", "mimeType != 'application/vnd.google-apps.folder'"];
  if (query) q.push(`name contains '${query.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`);
  const params = new URLSearchParams({
    q: q.join(" and "),
    pageSize: "30",
    orderBy: "modifiedTime desc",
    fields: "nextPageToken, files(id, name, mimeType, size, modifiedTime, webViewLink, iconLink)",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (pageToken) params.set("pageToken", pageToken);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Google Drive: ${res.status}`);
  return (await res.json()) as { files: DriveFile[]; nextPageToken?: string };
}

export async function downloadDriveFile(token: string, fileId: string) {
  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,webViewLink&supportsAllDrives=true`,
    { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }
  );
  if (!metaRes.ok) throw new Error(`Fichier Drive introuvable (${metaRes.status}).`);
  const meta = (await metaRes.json()) as DriveFile;
  const native = GOOGLE_NATIVE_EXPORT[meta.mimeType];
  const url = native
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(native.mime)}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) throw new Error(`Téléchargement Drive impossible (${res.status}).`);
  const buffer = Buffer.from(await res.arrayBuffer());
  const name = native && !meta.name.toLowerCase().endsWith(`.${native.ext}`) ? `${meta.name}.${native.ext}` : meta.name;
  return { buffer, name, mimeType: native ? native.mime : meta.mimeType, webViewLink: meta.webViewLink ?? null };
}

export async function uploadToDrive(token: string, name: string, mimeType: string, data: Buffer) {
  const boundary = `uec-${randomBytes(8).toString("hex")}`;
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name })}\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`),
    data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Envoi vers Google Drive impossible (${res.status}).`);
  return (await res.json()) as { id: string; webViewLink?: string };
}

export async function shareDriveFile(token: string, fileId: string, email: string, role: "reader" | "writer" = "reader") {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/permissions?sendNotificationEmail=true`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ type: "user", role, emailAddress: email }),
  });
  if (!res.ok) throw new Error(`Partage Drive impossible pour ${email} (${res.status}).`);
}
