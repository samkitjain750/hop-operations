/**
 * Open signup is off by default. Allow with:
 *   ALLOW_PUBLIC_SIGNUP=true
 * or allowlist domains / exact emails:
 *   SIGNUP_ALLOWED_DOMAINS=hop.local,houseofprint.in
 *   SIGNUP_EMAIL_ALLOWLIST=admin@hop.local,ops@example.com
 */
export function isSignupAllowed(email: string): { ok: true } | { ok: false; message: string } {
  const normalized = email.trim().toLowerCase();
  if (process.env.ALLOW_PUBLIC_SIGNUP === "true") {
    return { ok: true };
  }

  const domains = String(process.env.SIGNUP_ALLOWED_DOMAINS ?? "")
    .split(",")
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

  const emails = String(process.env.SIGNUP_EMAIL_ALLOWLIST ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (emails.includes(normalized)) return { ok: true };

  const domain = normalized.includes("@") ? normalized.split("@").pop() ?? "" : "";
  if (domain && domains.includes(domain)) return { ok: true };

  // Local/dev convenience: allow *.local and seed admin when no policy configured
  const hasPolicy = domains.length > 0 || emails.length > 0 || process.env.ALLOW_PUBLIC_SIGNUP === "false";
  if (!hasPolicy && process.env.NODE_ENV !== "production") {
    if (domain.endsWith(".local") || normalized === String(process.env.SEED_ADMIN_EMAIL ?? "").toLowerCase()) {
      return { ok: true };
    }
  }

  return {
    ok: false,
    message: "Signup is invite-only. Ask an admin for access.",
  };
}
