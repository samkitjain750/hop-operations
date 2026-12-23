import type { drive_v3 } from "googleapis";
import { Readable } from "node:stream";
import { getSharedDriveId } from "@/lib/drive/config.js";
import { driveRequestOptions, getDriveClient, withDriveRetry } from "@/lib/drive/client.js";

export type DriveUploadInput = {
  name: string;
  mimeType: string;
  buffer: Buffer;
  parentFolderId: string;
};

export type DriveFileInfo = {
  googleFileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  webViewLink: string;
  downloadLink: string | null;
  thumbnailLink: string | null;
};

function mapDriveFile(file: drive_v3.Schema$File): DriveFileInfo {
  if (!file.id || !file.name) throw new Error("Invalid Drive file response");
  return {
    googleFileId: file.id,
    fileName: file.name,
    mimeType: file.mimeType ?? "application/octet-stream",
    fileSize: Number(file.size ?? 0),
    webViewLink: file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`,
    downloadLink: file.webContentLink ?? null,
    thumbnailLink: file.thumbnailLink ?? null,
  };
}

export async function uploadToDrive(input: DriveUploadInput): Promise<DriveFileInfo> {
  const drive = getDriveClient();
  const sharedDriveId = getSharedDriveId();
  const opts = driveRequestOptions(sharedDriveId);

  const res = await withDriveRetry(() =>
    drive.files.create({
      requestBody: {
        name: input.name,
        parents: [input.parentFolderId],
      },
      media: {
        mimeType: input.mimeType,
        body: Readable.from(input.buffer),
      },
      fields: "id, name, mimeType, size, webViewLink, webContentLink, thumbnailLink",
      ...opts,
    }),
  );

  return mapDriveFile(res.data);
}

export async function renameDriveFile(googleFileId: string, newName: string): Promise<DriveFileInfo> {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const res = await withDriveRetry(() =>
    drive.files.update({
      fileId: googleFileId,
      requestBody: { name: newName },
      fields: "id, name, mimeType, size, webViewLink, webContentLink, thumbnailLink",
      ...opts,
    }),
  );
  return mapDriveFile(res.data);
}

export async function moveDriveFile(googleFileId: string, newParentId: string): Promise<void> {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const current = await withDriveRetry(() =>
    drive.files.get({ fileId: googleFileId, fields: "parents", ...opts }),
  );
  const previousParents = (current.data.parents ?? []).join(",");
  await withDriveRetry(() =>
    drive.files.update({
      fileId: googleFileId,
      addParents: newParentId,
      removeParents: previousParents,
      fields: "id",
      ...opts,
    }),
  );
}

export async function deleteDriveFile(googleFileId: string): Promise<void> {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  await withDriveRetry(() => drive.files.delete({ fileId: googleFileId, ...opts }));
}

export async function getDriveFile(googleFileId: string): Promise<DriveFileInfo> {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const res = await withDriveRetry(() =>
    drive.files.get({
      fileId: googleFileId,
      fields: "id, name, mimeType, size, webViewLink, webContentLink, thumbnailLink",
      ...opts,
    }),
  );
  return mapDriveFile(res.data);
}

export async function downloadDriveFile(googleFileId: string): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const meta = await getDriveFile(googleFileId);
  const res = await withDriveRetry(() =>
    drive.files.get({ fileId: googleFileId, alt: "media", ...opts }, { responseType: "arraybuffer" }),
  );
  return {
    buffer: Buffer.from(res.data as ArrayBuffer),
    mimeType: meta.mimeType,
    fileName: meta.fileName,
  };
}

export function isFolderMime(mimeType: string | null | undefined) {
  return mimeType === "application/vnd.google-apps.folder";
}

export { listDriveChildren } from "@/lib/drive/folders.js";
