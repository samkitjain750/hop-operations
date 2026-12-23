import {
  getDriveRootFolderId,
  getSharedDriveId,
  isOAuthDriveConfigured,
} from "@/lib/drive/config.js";
import { hasOAuthRefreshTokenSync } from "@/lib/drive/oauth-tokens.js";

export type DriveAuthMode = "oauth" | "service_account" | "none";

export function getDriveAuthMode(): DriveAuthMode {
  if (isOAuthDriveConfigured() && hasOAuthRefreshTokenSync()) return "oauth";
  if (getSharedDriveId()) return "service_account";
  return "none";
}

export function usesPersonalDriveOAuth(): boolean {
  return getDriveAuthMode() === "oauth";
}

export function isOAuthConnected(): boolean {
  return hasOAuthRefreshTokenSync();
}

export function needsOAuthConnect(): boolean {
  return isOAuthDriveConfigured() && Boolean(getDriveRootFolderId()) && !isOAuthConnected();
}
