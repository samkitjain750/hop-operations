import fs from "node:fs";
import { oauthTokenPath } from "@/lib/paths.js";

const TOKEN_PATH = oauthTokenPath;

export type StoredOAuthTokens = {
  refresh_token?: string | null;
  access_token?: string | null;
  expiry_date?: number | null;
  scope?: string | null;
  token_type?: string | null;
};

export function getOAuthTokenPath() {
  return TOKEN_PATH;
}

export function loadOAuthTokensSync(): StoredOAuthTokens | null {
  try {
    if (!fs.existsSync(TOKEN_PATH)) return null;
    return JSON.parse(fs.readFileSync(TOKEN_PATH, "utf8")) as StoredOAuthTokens;
  } catch {
    return null;
  }
}

export async function loadOAuthTokens(): Promise<StoredOAuthTokens | null> {
  return loadOAuthTokensSync();
}

export async function saveOAuthTokens(tokens: StoredOAuthTokens): Promise<void> {
  fs.writeFileSync(TOKEN_PATH, JSON.stringify(tokens, null, 2), "utf8");
}

export async function clearOAuthTokens(): Promise<void> {
  if (fs.existsSync(TOKEN_PATH)) fs.unlinkSync(TOKEN_PATH);
}

export function hasOAuthRefreshTokenSync(): boolean {
  return Boolean(loadOAuthTokensSync()?.refresh_token);
}
