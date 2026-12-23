import nodemailer from "nodemailer";

function smtpConfig() {
  const user = process.env.EMAIL_USER?.trim();
  const pass = process.env.EMAIL_PASS?.replace(/\s/g, "");
  if (!user || !pass) return null;

  return {
    host: process.env.SMTP_HOST ?? "smtp.gmail.com",
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: false,
    auth: { user, pass },
  };
}

let transporter: nodemailer.Transporter | null = null;

function getTransporter() {
  const config = smtpConfig();
  if (!config) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport(config);
  }
  return transporter;
}

export function isEmailConfigured() {
  return Boolean(smtpConfig());
}

/** Fake/local seed addresses cannot receive mail — log codes for developers. */
export function isUndeliverableDevEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return normalized.endsWith("@hop.local") || normalized.endsWith(".local");
}

export function shouldExposeCodeInConsole(email: string) {
  return (
    process.env.NODE_ENV !== "production" ||
    isUndeliverableDevEmail(email) ||
    process.env.LOG_VERIFICATION_CODES === "true"
  );
}

export function getEmailFrom() {
  return process.env.EMAIL_FROM ?? process.env.EMAIL_USER ?? "HOP Management";
}

function appBaseUrl() {
  return (process.env.FRONTEND_URL ?? "http://localhost:3022").replace(/\/$/, "");
}

const typeAccent: Record<string, string> = {
  INFO: "#7c3aed",
  SUCCESS: "#10b981",
  WARNING: "#f59e0b",
  ERROR: "#ef4444",
};

async function deliverMail(args: { to: string; subject: string; text: string; html: string }) {
  const transport = getTransporter();
  if (!transport) {
    console.warn(`[email] SMTP not configured. Notification for ${args.to}: ${args.subject}`);
    return { devMode: true };
  }
  await transport.sendMail({ from: getEmailFrom(), to: args.to, subject: args.subject, text: args.text, html: args.html });
  return { devMode: false };
}

export async function sendNotificationEmail(args: {
  to: string;
  title: string;
  message: string;
  type?: string;
  url?: string;
}) {
  const accent = typeAccent[args.type ?? "INFO"] ?? typeAccent.INFO;
  const link = args.url?.startsWith("http") ? args.url : `${appBaseUrl()}${args.url ?? "/notifications"}`;
  const subject = args.title;
  const text = `${args.message}\n\nOpen: ${link}\n\n— HOP Management`;
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;">
      <p style="color:#64748b;font-size:13px;margin:0 0 8px;">HOP Management</p>
      <div style="border-left:4px solid ${accent};padding-left:16px;margin:16px 0;">
        <h1 style="font-size:20px;color:#0f172a;margin:0 0 8px;">${args.title}</h1>
        <p style="color:#334155;font-size:15px;line-height:1.5;margin:0;">${args.message}</p>
      </div>
      <a href="${link}" style="display:inline-block;margin-top:16px;padding:10px 18px;background:${accent};color:#fff;text-decoration:none;border-radius:8px;font-size:14px;">View in app</a>
    </div>
  `;
  return deliverMail({ to: args.to, subject, text, html });
}

const purposeLabels: Record<string, string> = {
  LOGIN: "sign in",
  SIGNUP: "create your account",
  RESET_PASSWORD: "reset your password",
};

export async function sendVerificationCodeEmail(args: { to: string; code: string; purpose: string }) {
  const from = process.env.EMAIL_FROM ?? process.env.EMAIL_USER ?? "HOP Management";
  const label = purposeLabels[args.purpose] ?? "verify your account";
  const subject = `Your verification code — ${args.code}`;
  const text = `Your HOP Management verification code is ${args.code}.\n\nUse this code to ${label}. It expires in 10 minutes.\n\nIf you did not request this, you can ignore this email.`;
  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;">
      <p style="color:#64748b;font-size:14px;">HOP Management</p>
      <h1 style="font-size:22px;color:#0f172a;">Verification code</h1>
      <p style="color:#334155;">Use this code to <strong>${label}</strong>:</p>
      <p style="font-size:32px;font-weight:700;letter-spacing:8px;color:#7c3aed;margin:24px 0;">${args.code}</p>
      <p style="color:#64748b;font-size:13px;">This code expires in 10 minutes.</p>
    </div>
  `;

  const transport = getTransporter();
  if (!transport) {
    console.warn(`[email] SMTP not configured. Verification code for ${args.to}: ${args.code}`);
    return { devMode: true };
  }

  if (isUndeliverableDevEmail(args.to)) {
    console.warn(
      `[email] ${args.to} cannot receive mail. Verification code: ${args.code}`,
    );
  } else if (shouldExposeCodeInConsole(args.to)) {
    console.warn(`[email] Dev — verification code for ${args.to}: ${args.code}`);
  }

  try {
    await transport.sendMail({ from, to: args.to, subject, text, html });
  } catch (error) {
    console.error(`[email] Failed to send to ${args.to}:`, error);
    if (shouldExposeCodeInConsole(args.to)) {
      console.warn(`[email] Use verification code: ${args.code}`);
      return { devMode: true };
    }
    throw error;
  }

  return {
    devMode: shouldExposeCodeInConsole(args.to) || isUndeliverableDevEmail(args.to),
  };
}
