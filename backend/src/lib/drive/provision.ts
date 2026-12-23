import type { RowDataPacket } from "mysql2";
import { execute, queryOne } from "@/lib/db/connection.js";
import { isDriveEnabled } from "@/lib/drive/config.js";
import { driveErrorMessage, driveRequestOptions, getDriveClient, withDriveRetry } from "@/lib/drive/client.js";
import { getSharedDriveId } from "@/lib/drive/config.js";
import {
  createDriveFolder,
  findFolderInParent,
  getDriveFolderInfo,
  getEffectiveDriveRootFolderId,
  linkOrSyncProjectDriveFolders,
} from "@/lib/drive/folders.js";
import type { DriveFolderMeta } from "@/lib/drive/config.js";
import type { DriveSyncResult } from "@/lib/drive/folders.js";

export async function syncProjectDriveFolders(projectId: string, projectName: string): Promise<DriveSyncResult | null> {
  if (!isDriveEnabled()) return null;

  const existing = await getProjectDriveMeta(projectId);

  await execute(
    `UPDATE \`Project\` SET driveSyncStatus = 'PENDING', updatedAt = ? WHERE id = ?`,
    [new Date(), projectId],
  );

  try {
    const result = await linkOrSyncProjectDriveFolders(projectName, existing?.folderId ?? null);
    await execute(
      `UPDATE \`Project\`
       SET googleDriveFolderId = ?, googleDriveFolderUrl = ?, driveFolderMeta = ?, driveSyncStatus = 'SYNCED', updatedAt = ?
       WHERE id = ?`,
      [
        result.folderId,
        result.folderUrl,
        JSON.stringify(result.meta),
        new Date(),
        projectId,
      ],
    );
    return result;
  } catch (error) {
    await execute(
      `UPDATE \`Project\` SET driveSyncStatus = 'FAILED', updatedAt = ? WHERE id = ?`,
      [new Date(), projectId],
    );
    console.error("[drive] project folder sync failed:", driveErrorMessage(error));
    return null;
  }
}

const inflight = new Map<string, Promise<unknown>>();

/** Serialises concurrent folder creation so parallel uploads never create duplicate folders. */
function once<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;
  const promise = fn().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

function cleanFolderName(name: string | null | undefined, fallback: string) {
  const cleaned = String(name ?? "")
    .replace(/[\\/\u0000-\u001f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

async function ensureFolderIn(parentId: string, name: string): Promise<{ id: string; url: string }> {
  const existing = await findFolderInParent(parentId, name);
  if (existing) return { id: existing.id, url: existing.webViewLink };
  const created = await createDriveFolder(name, parentId);
  return { id: created.id, url: created.webViewLink ?? `https://drive.google.com/drive/folders/${created.id}` };
}

/** `<root>/<Project name>` — reused when it already exists, created otherwise (no subfolders). */
async function ensureProjectFolder(projectId: string): Promise<string> {
  return once(`project:${projectId}`, async () => {
    const project = await queryOne<RowDataPacket>(
      `SELECT name, googleDriveFolderId FROM \`Project\` WHERE id = ? LIMIT 1`,
      [projectId],
    );
    if (!project) throw new Error("Project not found");

    if (project.googleDriveFolderId) {
      const info = await getDriveFolderInfo(String(project.googleDriveFolderId));
      if (info) return info.id;
    }

    const rootId = await getEffectiveDriveRootFolderId();
    const folder = await ensureFolderIn(rootId, cleanFolderName(project.name as string, "Untitled project"));
    await execute(
      `UPDATE \`Project\` SET googleDriveFolderId = ?, googleDriveFolderUrl = ?, driveSyncStatus = 'SYNCED', updatedAt = ? WHERE id = ?`,
      [folder.id, folder.url, new Date(), projectId],
    );
    return folder.id;
  });
}

let generalFolderId: string | null = null;

/** `<root>/General` — home for tasks and files that don't belong to a project. */
async function ensureGeneralFolder(): Promise<string> {
  if (generalFolderId) return generalFolderId;
  return once("general", async () => {
    const rootId = await getEffectiveDriveRootFolderId();
    const folder = await ensureFolderIn(rootId, "General");
    generalFolderId = folder.id;
    return folder.id;
  });
}

export async function ensureGeneralDriveFolder() {
  return ensureGeneralFolder();
}

/**
 * Ensures `<root>/<Project name>/<Task name>` exists (or `<root>/General/<Task name>` for tasks
 * without a project) and returns the task folder.
 */
export async function ensureTaskDriveFolder(taskId: string): Promise<{ folderId: string; folderUrl: string }> {
  return once(`task:${taskId}`, async () => {
    const task = await queryOne<RowDataPacket>(
      `SELECT title, projectId, driveFolderId FROM \`Task\` WHERE id = ? LIMIT 1`,
      [taskId],
    );
    if (!task) throw new Error("Task not found");

    if (task.driveFolderId) {
      const info = await getDriveFolderInfo(String(task.driveFolderId));
      if (info) return { folderId: info.id, folderUrl: info.webViewLink };
    }

    const parentId = task.projectId ? await ensureProjectFolder(String(task.projectId)) : await ensureGeneralFolder();
    const folder = await ensureFolderIn(parentId, cleanFolderName(task.title as string, "Untitled task"));
    await execute(
      `UPDATE \`Task\` SET driveFolderId = ?, driveFolderUrl = ?, updatedAt = ? WHERE id = ?`,
      [folder.id, folder.url, new Date(), taskId],
    );
    return { folderId: folder.id, folderUrl: folder.url };
  });
}

async function updateDriveFolder(folderId: string, patch: { name?: string; moveToParentId?: string }) {
  const drive = getDriveClient();
  const opts = driveRequestOptions(getSharedDriveId());
  const current = await withDriveRetry(() =>
    drive.files.get({ fileId: folderId, fields: "id, name, parents, trashed", ...opts }),
  );
  if (current.data.trashed) return;
  const parents = current.data.parents ?? [];
  const rename = patch.name && patch.name !== current.data.name;
  const move = patch.moveToParentId && !parents.includes(patch.moveToParentId);
  if (!rename && !move) return;
  await withDriveRetry(() =>
    drive.files.update({
      fileId: folderId,
      fields: "id",
      ...(rename ? { requestBody: { name: patch.name } } : {}),
      ...(move ? { addParents: patch.moveToParentId, removeParents: parents.join(",") } : {}),
      ...opts,
    }),
  );
}

/**
 * Keeps the Drive task folder in step with the task: renames it when the title changes and moves it
 * when the task is assigned to another project. No-op until the task has a Drive folder.
 */
export async function syncTaskDriveFolderPlacement(taskId: string): Promise<void> {
  if (!isDriveEnabled()) return;
  try {
    const task = await queryOne<RowDataPacket>(
      `SELECT title, projectId, driveFolderId FROM \`Task\` WHERE id = ? LIMIT 1`,
      [taskId],
    );
    if (!task?.driveFolderId) return;
    const parentId = task.projectId ? await ensureProjectFolder(String(task.projectId)) : await ensureGeneralFolder();
    await updateDriveFolder(String(task.driveFolderId), {
      name: cleanFolderName(task.title as string, "Untitled task"),
      moveToParentId: parentId,
    });
  } catch (error) {
    console.error("[drive] task folder rename/move failed:", driveErrorMessage(error));
  }
}

/** Renames the Drive project folder after the project is renamed. */
export async function syncProjectDriveFolderName(projectId: string): Promise<void> {
  if (!isDriveEnabled()) return;
  try {
    const project = await queryOne<RowDataPacket>(
      `SELECT name, googleDriveFolderId FROM \`Project\` WHERE id = ? LIMIT 1`,
      [projectId],
    );
    if (!project?.googleDriveFolderId) return;
    await updateDriveFolder(String(project.googleDriveFolderId), {
      name: cleanFolderName(project.name as string, "Untitled project"),
    });
  } catch (error) {
    console.error("[drive] project folder rename failed:", driveErrorMessage(error));
  }
}

export async function getProjectDriveMeta(projectId: string) {
  const row = await queryOne<RowDataPacket>(
    `SELECT googleDriveFolderId, googleDriveFolderUrl, driveFolderMeta, driveSyncStatus
     FROM \`Project\` WHERE id = ? LIMIT 1`,
    [projectId],
  );
  if (!row) return null;
  const meta =
    row.driveFolderMeta == null
      ? null
      : typeof row.driveFolderMeta === "string"
        ? (JSON.parse(row.driveFolderMeta) as DriveFolderMeta)
        : (row.driveFolderMeta as DriveFolderMeta);
  return {
    folderId: row.googleDriveFolderId ? String(row.googleDriveFolderId) : null,
    folderUrl: row.googleDriveFolderUrl ? String(row.googleDriveFolderUrl) : null,
    meta,
    syncStatus: row.driveSyncStatus ? String(row.driveSyncStatus) : null,
  };
}

export async function getTaskDriveFolder(taskId: string) {
  const row = await queryOne<RowDataPacket>(
    `SELECT driveFolderId, driveFolderUrl FROM \`Task\` WHERE id = ? LIMIT 1`,
    [taskId],
  );
  if (!row) return null;
  return {
    folderId: row.driveFolderId ? String(row.driveFolderId) : null,
    folderUrl: row.driveFolderUrl ? String(row.driveFolderUrl) : null,
  };
}

export async function resolveUploadFolder(args: {
  projectId?: string | null;
  taskId?: string | null;
  subfolderKey?: keyof DriveFolderMeta | null;
}) {
  if (args.taskId) {
    return (await ensureTaskDriveFolder(args.taskId)).folderId;
  }

  if (args.projectId) {
    const meta = await getProjectDriveMeta(args.projectId);
    if (args.subfolderKey && meta?.meta?.[args.subfolderKey]) return meta.meta[args.subfolderKey]!;
    if (meta?.folderId) return meta.folderId;
  }

  return getEffectiveDriveRootFolderId();
}
