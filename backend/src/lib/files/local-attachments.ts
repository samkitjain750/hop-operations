import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { taskAttachments } from "@/lib/db/taskAttachments.js";
import { projectAttachments } from "@/lib/db/projectAttachments.js";
import { libraryAttachments } from "@/lib/db/libraryAttachments.js";
import { uploadDirs } from "@/lib/paths.js";

export const TASK_UPLOAD_DIR = uploadDirs.tasks;
export const PROJECT_UPLOAD_DIR = uploadDirs.projects;
export const LIBRARY_UPLOAD_DIR = uploadDirs.library;

export async function saveLocalTaskAttachment(args: {
  taskId: string;
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}) {
  await mkdir(TASK_UPLOAD_DIR, { recursive: true });
  const ext = args.originalName.includes(".") ? args.originalName.split(".").pop() : "bin";
  const fileName = `${randomUUID()}.${ext}`;
  await writeFile(path.join(TASK_UPLOAD_DIR, fileName), args.buffer);
  return taskAttachments.create({
    taskId: args.taskId,
    userId: args.userId,
    fileName,
    originalName: args.originalName,
    mimeType: args.mimeType,
    sizeBytes: args.buffer.length,
  });
}

export async function saveLocalProjectAttachment(args: {
  projectId: string;
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}) {
  await mkdir(PROJECT_UPLOAD_DIR, { recursive: true });
  const ext = args.originalName.includes(".") ? args.originalName.split(".").pop() : "bin";
  const fileName = `${randomUUID()}.${ext}`;
  await writeFile(path.join(PROJECT_UPLOAD_DIR, fileName), args.buffer);
  return projectAttachments.create({
    projectId: args.projectId,
    userId: args.userId,
    fileName,
    originalName: args.originalName,
    mimeType: args.mimeType,
    sizeBytes: args.buffer.length,
  });
}

export async function deleteLocalTaskAttachment(attachment: { id: string; fileName: string }) {
  await taskAttachments.deleteById(attachment.id);
  try {
    await unlink(path.join(TASK_UPLOAD_DIR, attachment.fileName));
  } catch {
    /* file may already be missing */
  }
}

export async function deleteLocalProjectAttachment(attachment: { id: string; fileName: string }) {
  await projectAttachments.deleteById(attachment.id);
  try {
    await unlink(path.join(PROJECT_UPLOAD_DIR, attachment.fileName));
  } catch {
    /* file may already be missing */
  }
}

export async function saveLocalLibraryAttachment(args: {
  userId: string;
  buffer: Buffer;
  originalName: string;
  mimeType: string;
}) {
  await mkdir(LIBRARY_UPLOAD_DIR, { recursive: true });
  const ext = args.originalName.includes(".") ? args.originalName.split(".").pop() : "bin";
  const fileName = `${randomUUID()}.${ext}`;
  await writeFile(path.join(LIBRARY_UPLOAD_DIR, fileName), args.buffer);
  return libraryAttachments.create({
    userId: args.userId,
    fileName,
    originalName: args.originalName,
    mimeType: args.mimeType,
    sizeBytes: args.buffer.length,
  });
}
