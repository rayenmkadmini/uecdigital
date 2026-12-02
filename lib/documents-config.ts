/** Shared (client + server) configuration of the document store. */
export const DOCUMENTS_BUCKET = "documents";
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024;

export const ALLOWED_MIME_TYPES: Record<string, string> = {
  "application/pdf": "PDF",
  "application/msword": "DOC",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "DOCX",
  "application/vnd.ms-excel": "XLS",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "XLSX",
  "application/vnd.ms-powerpoint": "PPT",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PPTX",
  "application/zip": "ZIP",
  "application/x-zip-compressed": "ZIP",
  "text/plain": "TXT",
  "text/csv": "CSV",
  "application/json": "JSON",
  "image/png": "PNG",
  "image/jpeg": "JPG",
  "image/webp": "WEBP",
  "image/gif": "GIF",
  "image/svg+xml": "SVG",
  "video/mp4": "MP4",
  "video/quicktime": "MOV",
  "video/webm": "WEBM",
  "audio/mpeg": "MP3",
  "audio/wav": "WAV",
};

const EXTENSION_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  zip: "application/zip",
  txt: "text/plain",
  csv: "text/csv",
  json: "application/json",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "video/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
};

/** Browsers sometimes report "" or octet-stream: fall back on the extension. */
export function resolveMimeType(fileName: string, reported?: string | null): string | null {
  if (reported && ALLOWED_MIME_TYPES[reported]) return reported;
  const ext = fileName.split(".").pop()?.toLowerCase() || "";
  return EXTENSION_MIME[ext] ?? null;
}

export function safeFileName(name: string): string {
  const base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return (base || "fichier").slice(-120);
}

export type PreviewKind = "image" | "pdf" | "video" | "audio" | "text" | "none";

export function previewKind(mime: string | null | undefined): PreviewKind {
  if (!mime) return "none";
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("text/") || mime === "application/json") return "text";
  return "none";
}

export function fileTypeLabel(mime: string | null | undefined, fileName?: string): string {
  if (mime && ALLOWED_MIME_TYPES[mime]) return ALLOWED_MIME_TYPES[mime];
  return (fileName?.split(".").pop() || "FICHIER").toUpperCase();
}
