const DB_ERROR_CODES = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "ER_ACCESS_DENIED_ERROR",
  "ER_BAD_DB_ERROR",
  "PROTOCOL_CONNECTION_LOST",
]);

export function isDatabaseError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  return DB_ERROR_CODES.has(code);
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unexpected server error";
}

export function getPublicErrorMessage(error: unknown): string {
  if (isDatabaseError(error)) {
    if (process.env.NODE_ENV === "production") {
      return "Database is unavailable. Try again later.";
    }
    return `Database error: ${getErrorMessage(error)}. Check DATABASE_URL in backend/.env and run npm run db:setup.`;
  }
  if (process.env.NODE_ENV === "production") {
    return "Something went wrong. Please try again.";
  }
  return getErrorMessage(error);
}
