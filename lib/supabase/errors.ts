/**
 * PostgREST / PostgreSQL error codes meaning "the database schema is older than
 * the application" (migration not applied): unknown column, table, function or
 * relationship. Used to show a clear maintenance page instead of failing.
 */
const SCHEMA_ERROR_CODES = new Set(["42703", "42P01", "42883", "PGRST200", "PGRST202", "PGRST204", "PGRST205"]);

export function isSchemaError(error: { code?: string | null } | null | undefined): boolean {
  return Boolean(error?.code && SCHEMA_ERROR_CODES.has(error.code));
}
