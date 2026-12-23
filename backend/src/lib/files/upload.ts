import { assertDriveUploadReady, DriveSetupError } from "@/lib/drive/config.js";
import { driveErrorMessage } from "@/lib/drive/client.js";
import { storeFileOnDrive, toAttachmentShape } from "@/lib/drive/upload.js";
import { ensureTaskDriveFolder } from "@/lib/drive/provision.js";

export type UploadAttachment = {
  id: string;
  userId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: Date;
  taskId?: string;
  projectId?: string;
  fullName?: string | null;
};

export type UploadResult = {
  attachment: UploadAttachment;
  storage: "drive";
};

export async function uploadTaskFile(args: {
  taskId: string;
  projectId?: string | null;
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}): Promise<UploadResult> {
  assertDriveUploadReady();
  await ensureTaskDriveFolder(args.taskId);

  try {
    const record = await storeFileOnDrive({
      buffer: args.buffer,
      originalName: args.originalName,
      mimeType: args.mimeType,
      uploadedBy: args.userId,
      taskId: args.taskId,
      projectId: args.projectId ?? null,
    });
    const shaped = toAttachmentShape(record);
    return {
      attachment: {
        id: shaped.id,
        taskId: args.taskId,
        userId: args.userId,
        fileName: shaped.fileName,
        originalName: shaped.originalName,
        mimeType: shaped.mimeType,
        sizeBytes: shaped.sizeBytes,
        url: shaped.url,
        createdAt: shaped.createdAt instanceof Date ? shaped.createdAt : new Date(shaped.createdAt),
        fullName: shaped.fullName,
      },
      storage: "drive",
    };
  } catch (error) {
    if (error instanceof DriveSetupError) throw error;
    throw new Error(driveErrorMessage(error));
  }
}

export async function uploadProjectFile(args: {
  projectId: string;
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  subfolderKey?: "assets" | "designs" | "documents" | "deliverables" | "invoices" | "contracts" | "taskFiles" | null;
}): Promise<UploadResult> {
  assertDriveUploadReady();

  try {
    const record = await storeFileOnDrive({
      buffer: args.buffer,
      originalName: args.originalName,
      mimeType: args.mimeType,
      uploadedBy: args.userId,
      projectId: args.projectId,
      subfolderKey: args.subfolderKey ?? "documents",
    });
    const shaped = toAttachmentShape(record);
    return {
      attachment: {
        id: shaped.id,
        projectId: args.projectId,
        userId: args.userId,
        fileName: shaped.fileName,
        originalName: shaped.originalName,
        mimeType: shaped.mimeType,
        sizeBytes: shaped.sizeBytes,
        url: shaped.url,
        createdAt: shaped.createdAt,
      },
      storage: "drive",
    };
  } catch (error) {
    if (error instanceof DriveSetupError) throw error;
    throw new Error(driveErrorMessage(error));
  }
}
