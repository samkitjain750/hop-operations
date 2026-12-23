import { hasOAuthRefreshTokenSync } from "@/lib/drive/oauth-tokens.js";

export const PROJECT_SUBFOLDERS = [
  "Assets",
  "Designs",
  "Documents",
  "Deliverables",
  "Invoices",
  "Contracts",
  "Task Files",
] as const;

export type ProjectSubfolderKey =
  | "assets"
  | "designs"
  | "documents"
  | "deliverables"
  | "invoices"
  | "contracts"
  | "taskFiles";

export const SUBFOLDER_KEY_MAP: Record<(typeof PROJECT_SUBFOLDERS)[number], ProjectSubfolderKey> = {
  Assets: "assets",
  Designs: "designs",
  Documents: "documents",
  Deliverables: "deliverables",
  Invoices: "invoices",
  Contracts: "contracts",
  "Task Files": "taskFiles",
};

export type DriveFolderMeta = Partial<Record<ProjectSubfolderKey, string>>;

export function isOAuthDriveConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() && process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim(),
  );
}

export function getOAuthRedirectUri(): string {
  const configured = process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (configured) return configured;
  const port = process.env.PORT ?? "3023";
  return `http://localhost:${port}/api/drive/oauth/callback`;
}

export function isDriveEnabled(): boolean {
  return (
    isOAuthDriveConfigured() ||
    Boolean(
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ||
        process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim(),
    )
  );
}

export class DriveSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DriveSetupError";
  }
}

/** Uploads require OAuth (personal Gmail) or a Shared Drive (service account). */
export function assertDriveUploadReady(): void {
  if (!isDriveEnabled()) {
    throw new DriveSetupError(
      "Google Drive is not configured. Set OAuth credentials or GOOGLE_APPLICATION_CREDENTIALS in backend/.env.",
    );
  }

  if (isOAuthDriveConfigured()) {
    if (!getDriveRootFolderId()) {
      throw new DriveSetupError("Set GOOGLE_DRIVE_ROOT_FOLDER_ID to your Drive folder ID in backend/.env.");
    }
    if (!hasOAuthRefreshTokenSync()) {
      throw new DriveSetupError(
        "Connect Google Drive: open Settings → Integrations → Connect (admin), or visit /api/drive/oauth/connect while logged in as admin.",
      );
    }
    return;
  }

  if (!getDriveRootFolderId() && !getSharedDriveId()) {
    throw new DriveSetupError(
      "Set GOOGLE_DRIVE_SHARED_DRIVE_ID (Workspace) or configure Google OAuth for personal Drive.",
    );
  }
  if (!getSharedDriveId()) {
    throw new DriveSetupError(
      "Personal Gmail cannot use Shared drives. Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET to backend/.env, then connect Google Drive in Settings.",
    );
  }
}

export function isDriveUploadReady(): boolean {
  try {
    assertDriveUploadReady();
    return true;
  } catch {
    return false;
  }
}

export function getDriveRootFolderId(): string | null {
  const id = process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID?.trim();
  return id || null;
}

export function getSharedDriveId(): string | null {
  const id = process.env.GOOGLE_DRIVE_SHARED_DRIVE_ID?.trim();
  return id || null;
}

export function getDriveChatFolderId(): string | null {
  const id = process.env.GOOGLE_DRIVE_CHAT_FOLDER_ID?.trim();
  return id || null;
}

export const DRIVE_MAX_FILE_BYTES = Number(process.env.GOOGLE_DRIVE_MAX_FILE_MB ?? 50) * 1024 * 1024;
