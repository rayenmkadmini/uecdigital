import { AuthorizationError } from "@/lib/auth/rbac";

export interface ActionResponse<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  errors?: Record<string, string[] | undefined>;
}

const PREFIXES = [
  "SECURITY_VIOLATION:",
  "APPROVAL_VIOLATION:",
  "IMMUTABILITY_VIOLATION:",
  "FORBIDDEN:",
  "UNAUTHORIZED:",
  "PRECONDITION_FAILED:",
];

/** Turns database / authorization errors into a clean, user-facing French message. */
export function cleanErrorMessage(err: unknown, fallback = "Une erreur est survenue."): string {
  let message = "";
  if (err instanceof AuthorizationError) message = err.message;
  else if (err instanceof Error) message = err.message;
  else if (err && typeof err === "object" && "message" in err) message = String((err as { message: unknown }).message);
  if (!message) return fallback;

  if (message.includes("row-level security")) {
    return "Action non autorisée pour votre rôle.";
  }
  if (message.includes("duplicate key")) {
    return "Cet élément existe déjà.";
  }
  if (message.includes("violates check constraint")) {
    return "Valeur invalide : vérifiez les champs du formulaire.";
  }
  for (const p of PREFIXES) {
    if (message.startsWith(p)) return message.slice(p.length).trim();
  }
  return message;
}

export function fail(err: unknown, fallback?: string): ActionResponse<never> {
  return { success: false, message: cleanErrorMessage(err, fallback) };
}

export function ok<T>(message: string, data?: T): ActionResponse<T> {
  return { success: true, message, data };
}

export function invalid(errors: Record<string, string[] | undefined>, message = "Données invalides"): ActionResponse<never> {
  const first = Object.values(errors).find((v) => v && v.length)?.[0];
  return { success: false, message: first ? `${message} : ${first}` : message, errors };
}

/** Removes undefined keys while keeping the object's static type (for partial updates). */
export function compact<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
