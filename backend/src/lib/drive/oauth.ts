import { google } from "googleapis";
import { randomBytes } from "node:crypto";
import {
  getOAuthRedirectUri,
  isOAuthDriveConfigured,
} from "@/lib/drive/config.js";
import { loadOAuthTokens, saveOAuthTokens } from "@/lib/drive/oauth-tokens.js";
import { resetDriveClient } from "@/lib/drive/client.js";

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";

export function createOAuth2Client() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET are required");
  }
  return new google.auth.OAuth2(clientId, clientSecret, getOAuthRedirectUri());
}

export function createOAuthState(): string {
  return randomBytes(24).toString("hex");
}

export function getOAuthAuthorizationUrl(state: string): string {
  const client = createOAuth2Client();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: [DRIVE_SCOPE],
    state,
  });
}

export async function exchangeOAuthCode(code: string) {
  const client = createOAuth2Client();
  const { tokens } = await client.getToken(code);
  const existing = (await loadOAuthTokens()) ?? {};
  const merged = {
    ...existing,
    ...tokens,
    refresh_token: tokens.refresh_token ?? existing.refresh_token ?? null,
  };
  await saveOAuthTokens(merged);
  resetDriveClient();
  return merged;
}

export async function getOAuthDriveAuth() {
  if (!isOAuthDriveConfigured()) return null;
  const tokens = await loadOAuthTokens();
  if (!tokens?.refresh_token) return null;
  const client = createOAuth2Client();
  client.setCredentials({
    refresh_token: tokens.refresh_token ?? undefined,
    access_token: tokens.access_token ?? undefined,
    expiry_date: tokens.expiry_date ?? undefined,
    scope: tokens.scope ?? undefined,
    token_type: tokens.token_type ?? undefined,
  });
  return client;
}
