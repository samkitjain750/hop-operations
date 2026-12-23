import crypto from "node:crypto";
import { db } from "@/lib/db/index.js";
import { sendVerificationCodeEmail } from "@/lib/email.js";
import type { VerificationPurpose } from "@/lib/db/emailVerificationCodes.js";

export type { VerificationPurpose };

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function hashCode(code: string) {
  const pepper = process.env.VERIFICATION_CODE_PEPPER ?? process.env.JWT_SECRET ?? "dev-pepper";
  return crypto.createHash("sha256").update(`${pepper}:${code}`).digest("hex");
}

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export async function issueVerificationCode(email: string, purpose: VerificationPurpose) {
  const normalized = normalizeEmail(email);

  const latest = await db.emailVerificationCode.findLatest({ email: normalized, purpose });
  if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const waitSec = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - latest.createdAt.getTime())) / 1000);
    throw new VerificationError(`Please wait ${waitSec}s before requesting another code`, 429);
  }

  const code = generateCode();
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);

  await db.emailVerificationCode.create({
    email: normalized,
    purpose,
    codeHash: hashCode(code),
    expiresAt,
  });

  const mail = await sendVerificationCodeEmail({ to: normalized, code, purpose });

  return { expiresInSec: Math.floor(CODE_TTL_MS / 1000), devMode: mail.devMode };
}

export async function verifyCode(
  email: string,
  purpose: VerificationPurpose,
  code: string,
  options?: { purposes?: VerificationPurpose[]; consume?: boolean },
) {
  const normalized = normalizeEmail(email);
  const purposes = options?.purposes ?? [purpose];
  const row = await db.emailVerificationCode.findLatestValid({ email: normalized, purposes });
  if (!row) {
    throw new VerificationError("Invalid or expired verification code. Tap Send code to get a new one.", 401);
  }
  const trimmed = code.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    throw new VerificationError("Enter the 6-digit code from your email", 400);
  }
  if (row.codeHash !== hashCode(trimmed)) {
    throw new VerificationError("Incorrect verification code", 401);
  }
  if (options?.consume !== false) {
    await db.emailVerificationCode.markUsed(row.id);
  }
  return true;
}

export class VerificationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
