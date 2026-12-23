import { DRIVE_MAX_FILE_BYTES, assertDriveUploadReady, isDriveEnabled } from "@/lib/drive/config.js";
import { driveErrorMessage } from "@/lib/drive/client.js";
import { uploadToDrive } from "@/lib/drive/files.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";
import { resolveUploadFolder } from "@/lib/drive/provision.js";
import { validateWritableDriveParent } from "@/lib/drive/folders.js";

export type StoredDriveFile = NonNullable<Awaited<ReturnType<typeof googleDriveFiles.create>>>;

export async function storeFileOnDrive(args: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  uploadedBy: string;
  projectId?: string | null;
  taskId?: string | null;
  messageId?: string | null;
  subfolderKey?: "assets" | "designs" | "documents" | "deliverables" | "invoices" | "contracts" | "taskFiles" | null;
  parentFolderId?: string | null;
}): Promise<StoredDriveFile> {
  if (!isDriveEnabled()) {
    throw new Error("Google Drive is not configured");
  }
  assertDriveUploadReady();
  if (args.buffer.length > DRIVE_MAX_FILE_BYTES) {
    throw new Error(`File exceeds maximum size of ${DRIVE_MAX_FILE_BYTES / (1024 * 1024)}MB`);
  }

  const parentFolderId =
    args.parentFolderId ??
    (await resolveUploadFolder({
      projectId: args.projectId,
      taskId: args.taskId,
      subfolderKey: args.subfolderKey ?? (args.taskId ? null : "documents"),
    }));

  if (!parentFolderId) {
    throw new Error("No Google Drive folder available for upload");
  }

  await validateWritableDriveParent(parentFolderId);

  try {
    const uploaded = await uploadToDrive({
      name: args.originalName,
      mimeType: args.mimeType || "application/octet-stream",
      buffer: args.buffer,
      parentFolderId,
    });

    const record = await googleDriveFiles.create({
      projectId: args.projectId ?? null,
      taskId: args.taskId ?? null,
      messageId: args.messageId ?? null,
      googleFileId: uploaded.googleFileId,
      parentFolderId,
      fileName: uploaded.fileName,
      mimeType: uploaded.mimeType,
      fileSize: uploaded.fileSize,
      webViewLink: uploaded.webViewLink,
      downloadLink: uploaded.downloadLink,
      thumbnailLink: uploaded.thumbnailLink,
      uploadedBy: args.uploadedBy,
    });

    if (!record) throw new Error("Failed to save file metadata");
    return record;
  } catch (error) {
    throw new Error(driveErrorMessage(error));
  }
}

export function toAttachmentShape(file: StoredDriveFile) {
  return {
    id: file.id,
    projectId: file.projectId,
    taskId: file.taskId,
    userId: file.uploadedBy,
    fileName: file.googleFileId,
    originalName: file.fileName,
    mimeType: file.mimeType,
    sizeBytes: file.fileSize,
    url: `/api/drive/files/${file.id}/download`,
    webViewLink: file.webViewLink,
    downloadLink: file.downloadLink,
    thumbnailLink: file.thumbnailLink,
    googleFileId: file.googleFileId,
    isDrive: true,
    fullName: file.fullName ?? null,
    createdAt: file.createdAt,
  };
}
