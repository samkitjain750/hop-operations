import type { drive_v3 } from "googleapis";
import {
  PROJECT_SUBFOLDERS,
  SUBFOLDER_KEY_MAP,
  type DriveFolderMeta,
  getDriveRootFolderId,
  getSharedDriveId,
} from "@/lib/drive/config.js";
import { driveRequestOptions, getDriveClient, withDriveRetry } from "@/lib/drive/client.js";
import { usesPersonalDriveOAuth } from "@/lib/drive/auth-mode.js";

let cachedEffectiveRootFolderId: string | null = null;

export type DriveFolderResult = {
  folderId: string;
  folderUrl: string;
  meta: DriveFolderMeta;
};

export type DriveSyncResult = DriveFolderResult & {
  created: boolean;
  message: string;
};

function folderUrl(folderId: string) {
  return `https://drive.google.com/drive/folders/${folderId}`;
}

function escapeDriveQuery(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

export async function createDriveFolder(name: string, parentId: string): Promise<{ id: string; webViewLink?: string | null }> {
  const drive = getDriveClient();
  const sharedDriveId = getSharedDriveId();
  const opts = driveRequestOptions(sharedDriveId);

  const res = await withDriveRetry(() =>
    drive.files.create({
      requestBody: {
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      },
      fields: "id, webViewLink",
      ...opts,
    }),
  );
  if (!res.data.id) throw new Error("Drive folder creation returned no id");
  return { id: res.data.id, webViewLink: res.data.webViewLink };
}

export async function getDriveFolderInfo(folderId: string) {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  try {
    const res = await withDriveRetry(() =>
      drive.files.get({
        fileId: folderId,
        fields: "id, name, mimeType, webViewLink, trashed, driveId",
        ...opts,
      }),
    );
    if (res.data.trashed || res.data.mimeType !== "application/vnd.google-apps.folder" || !res.data.id) {
      return null;
    }
    return {
      id: res.data.id,
      name: res.data.name ?? "",
      webViewLink: res.data.webViewLink ?? folderUrl(res.data.id),
      driveId: res.data.driveId ? String(res.data.driveId) : null,
    };
  } catch {
    return null;
  }
}

/** True when the ID is a Shared Drive root (not a regular folder). */
export async function isSharedDriveRootId(id: string): Promise<boolean> {
  try {
    const drive = getDriveClient();
    await withDriveRetry(() => drive.drives.get({ driveId: id }));
    return true;
  } catch {
    return false;
  }
}

/** Ensures uploads target a writable folder. OAuth → personal Drive OK; service account → Shared Drive only. */
export async function validateWritableDriveParent(parentId: string): Promise<void> {
  if (usesPersonalDriveOAuth()) {
    const info = await getDriveFolderInfo(parentId);
    if (!info) {
      throw new Error(
        "GOOGLE_DRIVE_ROOT_FOLDER_ID was not found. Check the folder ID in backend/.env matches your Drive folder.",
      );
    }
    return;
  }

  if (await isSharedDriveRootId(parentId)) return;

  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const res = await withDriveRetry(() =>
    drive.files.get({
      fileId: parentId,
      fields: "id, mimeType, driveId, trashed",
      ...opts,
    }),
  );
  if (res.data.trashed) {
    throw new Error("The configured Google Drive folder is in trash.");
  }
  if (!res.data.driveId) {
    throw new Error(
      "The configured folder is in personal Google Drive. Service accounts cannot upload there even when the folder is shared. " +
        "Create a Shared Drive (requires Google Workspace), add the service account as Content manager, and set GOOGLE_DRIVE_SHARED_DRIVE_ID to that drive’s ID. " +
        "If the root folder and Shared Drive use the same ID, set both env vars to that Shared Drive ID.",
    );
  }
}

export async function findFolderInParent(parentId: string, name: string) {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const safeName = escapeDriveQuery(name.trim());
  const res = await withDriveRetry(() =>
    drive.files.list({
      q: `'${parentId}' in parents and name = '${safeName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
      fields: "files(id, name, webViewLink)",
      pageSize: 1,
      ...opts,
    }),
  );
  const file = res.data.files?.[0];
  if (!file?.id) return null;
  return { id: file.id, name: file.name ?? name, webViewLink: file.webViewLink ?? folderUrl(file.id) };
}

async function syncSubfolders(projectFolderId: string): Promise<DriveFolderMeta> {
  const children = await listDriveChildren(projectFolderId);
  const folderChildren = children.filter((c) => c.mimeType === "application/vnd.google-apps.folder");
  const meta: DriveFolderMeta = {};

  for (const label of PROJECT_SUBFOLDERS) {
    const key = SUBFOLDER_KEY_MAP[label];
    const existing = folderChildren.find((c) => c.name === label);
    if (existing?.id) {
      meta[key] = existing.id;
    } else {
      const sub = await createDriveFolder(label, projectFolderId);
      meta[key] = sub.id;
    }
  }
  return meta;
}

/** Reuse existing project folder when possible; only create when none exists. */
export async function linkOrSyncProjectDriveFolders(
  projectName: string,
  existingFolderId: string | null,
): Promise<DriveSyncResult> {
  const rootId = await getEffectiveDriveRootFolderId();
  if (!rootId) throw new Error("GOOGLE_DRIVE_ROOT_FOLDER_ID is required");

  const trimmedName = projectName.trim();
  let projectFolderId: string | null = null;
  let projectFolderUrl = "";
  let createdProjectFolder = false;

  if (existingFolderId) {
    const info = await getDriveFolderInfo(existingFolderId);
    if (info) {
      projectFolderId = info.id;
      projectFolderUrl = info.webViewLink;
    }
  }

  if (!projectFolderId) {
    const byName = await findFolderInParent(rootId, trimmedName);
    if (byName) {
      projectFolderId = byName.id;
      projectFolderUrl = byName.webViewLink;
    }
  }

  if (!projectFolderId) {
    const created = await createDriveFolder(trimmedName, rootId);
    projectFolderId = created.id;
    projectFolderUrl = created.webViewLink ?? folderUrl(created.id);
    createdProjectFolder = true;
  }

  const meta = await syncSubfolders(projectFolderId);

  return {
    folderId: projectFolderId,
    folderUrl: projectFolderUrl,
    meta,
    created: createdProjectFolder,
    message: createdProjectFolder
      ? `Created Google Drive folder "${trimmedName}"`
      : `Synced with existing Google Drive folder "${trimmedName}"`,
  };
}

export async function provisionProjectDriveFolders(projectName: string): Promise<DriveFolderResult> {
  const { created: _c, message: _m, ...result } = await linkOrSyncProjectDriveFolders(projectName, null);
  return result;
}

export async function provisionTaskDriveFolder(taskTitle: string, taskFilesParentId: string): Promise<{ folderId: string; folderUrl: string }> {
  const folder = await createDriveFolder(taskTitle.trim(), taskFilesParentId);
  return {
    folderId: folder.id,
    folderUrl: folder.webViewLink ?? folderUrl(folder.id),
  };
}

export async function listDriveChildren(folderId: string) {
  const drive = getDriveClient();
  const sharedDriveId = getSharedDriveId();
  const opts = driveRequestOptions(sharedDriveId);

  const items: drive_v3.Schema$File[] = [];
  let pageToken: string | undefined;

  do {
    const res = await withDriveRetry(() =>
      drive.files.list({
        q: `'${folderId}' in parents and trashed = false`,
        fields: "nextPageToken, files(id, name, mimeType, size, webViewLink, webContentLink, thumbnailLink, iconLink, createdTime, modifiedTime, owners)",
        orderBy: "folder,name",
        pageSize: 100,
        pageToken,
        ...opts,
      }),
    );
    if (res.data.files?.length) items.push(...res.data.files);
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);

  return items;
}

const DEFAULT_ROOT_FOLDER_NAME = "HOP Operations";

/** Resolve a writable root folder inside the configured Shared Drive. */
export async function getEffectiveDriveRootFolderId(): Promise<string> {
  if (cachedEffectiveRootFolderId) return cachedEffectiveRootFolderId;

  if (usesPersonalDriveOAuth()) {
    const rootId = getDriveRootFolderId();
    if (!rootId) {
      throw new Error("GOOGLE_DRIVE_ROOT_FOLDER_ID is required for personal Google Drive uploads");
    }
    await validateWritableDriveParent(rootId);
    cachedEffectiveRootFolderId = rootId;
    return rootId;
  }

  const sharedDriveId = getSharedDriveId();
  if (!sharedDriveId) {
    throw new Error("GOOGLE_DRIVE_SHARED_DRIVE_ID is required for Google Drive uploads");
  }

  const configuredRoot = getDriveRootFolderId();
  const useId = configuredRoot && configuredRoot === sharedDriveId ? sharedDriveId : configuredRoot;

  if (useId) {
    if (await isSharedDriveRootId(useId)) {
      cachedEffectiveRootFolderId = useId;
      return useId;
    }
    const info = await getDriveFolderInfo(useId);
    if (info) {
      await validateWritableDriveParent(useId);
      cachedEffectiveRootFolderId = useId;
      return useId;
    }
  }

  if (await isSharedDriveRootId(sharedDriveId)) {
    cachedEffectiveRootFolderId = sharedDriveId;
    return sharedDriveId;
  }

  const folderName = process.env.GOOGLE_DRIVE_ROOT_FOLDER_NAME?.trim() || DEFAULT_ROOT_FOLDER_NAME;
  const existing = await findFolderInParent(sharedDriveId, folderName);
  if (existing) {
    await validateWritableDriveParent(existing.id);
    cachedEffectiveRootFolderId = existing.id;
    return existing.id;
  }

  const created = await createDriveFolder(folderName, sharedDriveId);
  cachedEffectiveRootFolderId = created.id;
  return created.id;
}
