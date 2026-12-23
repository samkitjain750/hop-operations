import fs from "node:fs";
import { google, type drive_v3 } from "googleapis";
import { GaxiosError } from "gaxios";
import { isDriveEnabled, isOAuthDriveConfigured } from "@/lib/drive/config.js";
import { loadOAuthTokensSync } from "@/lib/drive/oauth-tokens.js";
import { createOAuth2Client } from "@/lib/drive/oauth.js";

let driveClient: drive_v3.Drive | null = null;

export function resetDriveClient() {
  driveClient = null;
}

function loadServiceAccountCredentials(): Record<string, unknown> | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
  if (raw) {
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON");
    }
  }
  return null;
}

function buildOAuthDriveClient(): drive_v3.Drive | null {
  if (!isOAuthDriveConfigured()) return null;
  const tokens = loadOAuthTokensSync();
  if (!tokens?.refresh_token) return null;
  const oauth2 = createOAuth2Client();
  oauth2.setCredentials({
    refresh_token: tokens.refresh_token ?? undefined,
    access_token: tokens.access_token ?? undefined,
    expiry_date: tokens.expiry_date ?? undefined,
    scope: tokens.scope ?? undefined,
    token_type: tokens.token_type ?? undefined,
  });
  return google.drive({ version: "v3", auth: oauth2 });
}

function buildServiceAccountDriveClient(): drive_v3.Drive {
  const credentials = loadServiceAccountCredentials();
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
  if (!credentials && !(keyFile && fs.existsSync(keyFile))) {
    throw new Error("Google Drive service account is not configured");
  }
  const auth = new google.auth.GoogleAuth({
    ...(credentials ? { credentials } : {}),
    ...(keyFile ? { keyFile } : {}),
    scopes: ["https://www.googleapis.com/auth/drive"],
  });
  return google.drive({ version: "v3", auth });
}

export function getDriveClient(): drive_v3.Drive {
  if (!isDriveEnabled()) {
    throw new Error("Google Drive is not configured");
  }
  if (driveClient) return driveClient;

  driveClient = buildOAuthDriveClient() ?? buildServiceAccountDriveClient();
  return driveClient;
}

export function driveRequestOptions(sharedDriveId?: string | null) {
  if (!sharedDriveId) return { supportsAllDrives: true };
  return { supportsAllDrives: true, includeItemsFromAllDrives: true };
}

export async function withDriveRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      const status = error instanceof GaxiosError ? error.response?.status : undefined;
      const retryable = status === 429 || status === 500 || status === 503 || status === 408;
      if (!retryable || i === attempts - 1) break;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
  throw lastError;
}

export function driveErrorMessage(error: unknown): string {
  if (error instanceof GaxiosError) {
    const msg = error.response?.data as { error?: { message?: string } } | undefined;
    return msg?.error?.message ?? error.message;
  }
  if (error instanceof Error) return error.message;
  return "Google Drive request failed";
}
