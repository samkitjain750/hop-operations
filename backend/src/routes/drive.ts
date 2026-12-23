import { Router } from "express";
import multer from "multer";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { isDriveEnabled, DRIVE_MAX_FILE_BYTES, DriveSetupError, getSharedDriveId, isOAuthDriveConfigured, assertDriveUploadReady } from "@/lib/drive/config.js";
import { getDriveAuthMode, isOAuthConnected, needsOAuthConnect } from "@/lib/drive/auth-mode.js";
import { createOAuthState, exchangeOAuthCode, getOAuthAuthorizationUrl } from "@/lib/drive/oauth.js";
import { clearOAuthTokens } from "@/lib/drive/oauth-tokens.js";
import { resetDriveClient } from "@/lib/drive/client.js";
import { driveErrorMessage } from "@/lib/drive/client.js";
import {
  deleteDriveFile,
  downloadDriveFile,
  getDriveFile,
  isFolderMime,
  listDriveChildren,
  moveDriveFile,
  renameDriveFile,
} from "@/lib/drive/files.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";
import { toAttachmentShape } from "@/lib/drive/upload.js";
import { uploadProjectFile, uploadTaskFile } from "@/lib/files/upload.js";
import { deleteLocalProjectAttachment, deleteLocalTaskAttachment } from "@/lib/files/local-attachments.js";
import { taskAttachments } from "@/lib/db/taskAttachments.js";
import { projectAttachments } from "@/lib/db/projectAttachments.js";
import { getProjectDriveMeta, syncProjectDriveFolders, getTaskDriveFolder } from "@/lib/drive/provision.js";
import { getEffectiveDriveRootFolderId } from "@/lib/drive/folders.js";
import { canViewProject, getProjectAccessInfo } from "@/lib/projects/access.js";
import { getTaskForAccess, canAccessTask } from "@/lib/tasks/access.js";
import { getTaskPermissions } from "@/lib/tasks/permissions.js";
import { projectActivityLogs } from "@/lib/db/projectActivityLogs.js";
import { logTaskActivity } from "@/lib/tasks/activity.js";
import { emitToProject } from "@/lib/socket.js";
import { emitToTask } from "@/lib/socket.js";
import { queryOne } from "@/lib/db/connection.js";
import type { ProjectSubfolderKey } from "@/lib/drive/config.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: DRIVE_MAX_FILE_BYTES },
});

export const driveRouter = Router();

driveRouter.get("/status", async (_req, res) => {
  let uploadReady = false;
  let uploadIssue: string | null = null;
  const authMode = getDriveAuthMode();

  if (isDriveEnabled()) {
    try {
      assertDriveUploadReady();
      await getEffectiveDriveRootFolderId();
      uploadReady = true;
    } catch (error) {
      uploadIssue = error instanceof Error ? error.message : "Google Drive is not ready for uploads";
    }
  }

  return ok(res, {
    enabled: isDriveEnabled(),
    uploadReady,
    uploadIssue,
    authMode,
    oauthConfigured: isOAuthDriveConfigured(),
    oauthConnected: isOAuthConnected(),
    needsOAuthConnect: needsOAuthConnect(),
    sharedDriveConfigured: Boolean(getSharedDriveId()),
    maxFileMb: DRIVE_MAX_FILE_BYTES / (1024 * 1024),
  });
});

driveRouter.get("/oauth/connect", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.session.role !== "ADMIN") return fail(res, "Only admins can connect Google Drive", 403);
  if (!isOAuthDriveConfigured()) {
    return fail(res, "Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env", 503);
  }
  const state = createOAuthState();
  res.cookie("drive_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 10 * 60 * 1000,
  });
  return res.redirect(getOAuthAuthorizationUrl(state));
});

driveRouter.get("/oauth/callback", async (req, res) => {
  const frontend = process.env.FRONTEND_URL ?? "http://localhost:3022";
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const cookieState = req.cookies?.drive_oauth_state;
  res.clearCookie("drive_oauth_state");

  if (!code || !state || !cookieState || state !== cookieState) {
    return res.redirect(`${frontend}/settings?drive=error`);
  }

  try {
    await exchangeOAuthCode(code);
    return res.redirect(`${frontend}/settings?drive=connected`);
  } catch (error) {
    console.error("[drive] oauth callback failed:", error);
    return res.redirect(`${frontend}/settings?drive=error`);
  }
});

driveRouter.post("/oauth/disconnect", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (auth.session.role !== "ADMIN") return fail(res, "Only admins can disconnect Google Drive", 403);
  await clearOAuthTokens();
  resetDriveClient();
  return ok(res, { disconnected: true });
});

async function assertProjectAccess(auth: { session: { sub: string; role: string } }, projectId: string) {
  const project = await getProjectAccessInfo(projectId);
  if (!project) return { ok: false as const, status: 404, message: "Project not found" };
  if (!(await canViewProject(auth, project))) return { ok: false as const, status: 403, message: "Forbidden" };
  return { ok: true as const, project };
}

driveRouter.get("/projects/:projectId", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const projectId = String(req.params.projectId);
  const access = await assertProjectAccess(auth, projectId);
  if (!access.ok) return fail(res, access.message, access.status);

  const drive = await getProjectDriveMeta(projectId);
  const folderId = String(req.query.folderId ?? drive?.folderId ?? "");
  if (!folderId) {
    return ok(res, {
      drive,
      items: [],
      breadcrumbs: [],
      files: await googleDriveFiles.findByProjectId(projectId),
    });
  }

  let items: Awaited<ReturnType<typeof listDriveChildren>> = [];
  if (isDriveEnabled()) {
    try {
      items = await listDriveChildren(folderId);
    } catch (error) {
      return fail(res, driveErrorMessage(error), 502);
    }
  }

  const meta = drive?.meta ?? {};
  const breadcrumbs: Array<{ id: string; name: string }> = [];
  if (drive?.folderId) breadcrumbs.push({ id: drive.folderId, name: "Project root" });
  for (const [key, id] of Object.entries(meta)) {
    if (id === folderId) breadcrumbs.push({ id, name: key });
  }

  const dbFiles = await googleDriveFiles.findByProjectId(projectId);
  return ok(res, {
    drive,
    folderId,
    items: items.map((item) => ({
      googleFileId: item.id,
      name: item.name,
      mimeType: item.mimeType,
      size: Number(item.size ?? 0),
      webViewLink: item.webViewLink,
      webContentLink: item.webContentLink,
      thumbnailLink: item.thumbnailLink,
      isFolder: isFolderMime(item.mimeType),
      createdTime: item.createdTime,
      modifiedTime: item.modifiedTime,
    })),
    breadcrumbs,
    files: dbFiles.map(toAttachmentShape),
  });
});

driveRouter.post("/projects/:projectId/sync", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const projectId = String(req.params.projectId);
  const access = await assertProjectAccess(auth, projectId);
  if (!access.ok) return fail(res, access.message, access.status);
  if (!isDriveEnabled()) return fail(res, "Google Drive is not configured", 503);

  const row = await queryOne<{ name: string }>("SELECT name FROM `Project` WHERE id = ? LIMIT 1", [projectId]);
  if (!row) return fail(res, "Project not found", 404);

  const result = await syncProjectDriveFolders(projectId, String(row.name));
  if (!result) return fail(res, "Failed to sync project folders", 502);
  await projectActivityLogs.create({
    projectId,
    userId: auth.session.sub,
    action: result.created ? "created Google Drive folders" : "synced Google Drive folders",
    metadata: { folderId: result.folderId, created: result.created },
  });
  const drive = await getProjectDriveMeta(projectId);
  return ok(res, {
    drive,
    created: result.created,
    message: result.message,
    folderUrl: result.folderUrl,
  });
});

driveRouter.post(
  "/projects/:projectId/upload",
  upload.array("files", 20),
  async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const projectId = String(req.params.projectId);
    const access = await assertProjectAccess(auth, projectId);
    if (!access.ok) return fail(res, access.message, access.status);

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (!files.length) return fail(res, "No files provided");

    const subfolder = req.body?.subfolder ? (String(req.body.subfolder) as ProjectSubfolderKey) : null;
    const uploaded = [];

    try {
      for (const file of files) {
        const result = await uploadProjectFile({
          projectId,
          userId: auth.session.sub,
          buffer: file.buffer,
          originalName: file.originalname,
          mimeType: file.mimetype,
          subfolderKey: subfolder,
        });
        await projectActivityLogs.create({
          projectId,
          userId: auth.session.sub,
          action: "uploaded a file",
          metadata: { fileName: file.originalname, storage: result.storage },
        });
        uploaded.push(result.attachment);
      }
    } catch (error) {
      const status = error instanceof DriveSetupError ? 503 : 502;
      return fail(res, error instanceof Error ? error.message : "Upload failed", status);
    }

    emitToProject(projectId, "project:attachment", { projectId, attachments: uploaded });
    return ok(res, { files: uploaded }, 201);
  },
);

driveRouter.get("/tasks/:taskId", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const taskId = String(req.params.taskId);
  const task = await getTaskForAccess(taskId);
  if (!task) return fail(res, "Task not found", 404);
  if (!(await canAccessTask(auth, task, taskId))) return fail(res, "Forbidden", 403);

  try {
    const { taskAttachments } = await import("@/lib/db/taskAttachments.js");
    const legacy = await taskAttachments.findByTaskId(taskId);
    let driveFiles: ReturnType<typeof toAttachmentShape>[] = [];
    if (isDriveEnabled()) {
      try {
        driveFiles = (await googleDriveFiles.findByTaskId(taskId)).map(toAttachmentShape);
      } catch (error) {
        console.warn("[drive] list task files failed:", error);
      }
    }
    const folder = await getTaskDriveFolder(taskId);
    const merged = [
      ...driveFiles,
      ...legacy.filter(
        (l) => !driveFiles.some((d) => d.originalName === l.originalName && d.sizeBytes === l.sizeBytes),
      ),
    ];
    return ok(res, {
      folderId: folder?.folderId ?? null,
      folderUrl: folder?.folderUrl ?? null,
      files: merged,
    });
  } catch (error) {
    return fail(res, error instanceof Error ? error.message : "Failed to load files", 500);
  }
});

driveRouter.post("/tasks/:taskId/upload", upload.array("files", 20), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const taskId = String(req.params.taskId);
  const task = await getTaskForAccess(taskId);
  if (!task) return fail(res, "Task not found", 404);
  if (!(await canAccessTask(auth, task, taskId))) return fail(res, "Forbidden", 403);
  const perms = await getTaskPermissions(auth, task, taskId);
  if (!perms.canUploadFiles) return fail(res, "You cannot upload files to this task.", 403);

  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (!files.length) return fail(res, "No files provided");

  const uploaded = [];
  try {
    for (const file of files) {
      const result = await uploadTaskFile({
        taskId,
        projectId: task.projectId,
        userId: auth.session.sub,
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      });
      await logTaskActivity(taskId, auth.session.sub, "uploaded a file", {
        fileName: file.originalname,
        storage: result.storage,
      });
      uploaded.push(result.attachment);
    }
  } catch (error) {
    const status = error instanceof DriveSetupError ? 503 : 502;
    return fail(res, error instanceof Error ? error.message : "Upload failed", status);
  }
  emitToTask(taskId, "task:attachment", { taskId, attachments: uploaded });
  return ok(res, { files: uploaded }, 201);
});

driveRouter.patch("/files/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const file = await googleDriveFiles.findById(String(req.params.id));
  if (!file) return fail(res, "File not found", 404);

  const newName = String(req.body?.name ?? "").trim();
  if (!newName) return fail(res, "Name required");

  if (isDriveEnabled()) {
    try {
      await renameDriveFile(file.googleFileId, newName);
    } catch (error) {
      return fail(res, driveErrorMessage(error), 502);
    }
  }

  const updated = await googleDriveFiles.updateName(file.id, newName);
  if (file.projectId) {
    await projectActivityLogs.create({
      projectId: file.projectId,
      userId: auth.session.sub,
      action: "renamed a file",
      metadata: { from: file.fileName, to: newName },
    });
  }
  if (file.taskId) {
    await logTaskActivity(file.taskId, auth.session.sub, "renamed a file", { from: file.fileName, to: newName });
  }
  return ok(res, updated ? toAttachmentShape(updated) : null);
});

driveRouter.post("/files/:id/move", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const file = await googleDriveFiles.findById(String(req.params.id));
  if (!file) return fail(res, "File not found", 404);
  const parentFolderId = String(req.body?.parentFolderId ?? "").trim();
  if (!parentFolderId) return fail(res, "parentFolderId required");

  if (isDriveEnabled()) {
    try {
      await moveDriveFile(file.googleFileId, parentFolderId);
    } catch (error) {
      return fail(res, driveErrorMessage(error), 502);
    }
  }

  const updated = await googleDriveFiles.updateParent(file.id, parentFolderId);
  if (file.projectId) {
    await projectActivityLogs.create({
      projectId: file.projectId,
      userId: auth.session.sub,
      action: "moved a file",
      metadata: { fileName: file.fileName, parentFolderId },
    });
  }
  return ok(res, updated ? toAttachmentShape(updated) : null);
});

driveRouter.delete("/files/:id", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const fileId = String(req.params.id);

  const driveFile = await googleDriveFiles.findById(fileId);
  if (driveFile) {
    if (driveFile.taskId) {
      const task = await getTaskForAccess(driveFile.taskId);
      if (!task) return fail(res, "Task not found", 404);
      if (!(await canAccessTask(auth, task, driveFile.taskId))) return fail(res, "Forbidden", 403);
      const perms = await getTaskPermissions(auth, task, driveFile.taskId);
      if (
        !perms.canUploadFiles &&
        driveFile.uploadedBy !== auth.session.sub &&
        auth.session.role !== "ADMIN"
      ) {
        return fail(res, "You cannot delete this file.", 403);
      }
    } else if (driveFile.projectId) {
      const access = await assertProjectAccess(auth, driveFile.projectId);
      if (!access.ok) return fail(res, access.message, access.status);
    }

    if (isDriveEnabled()) {
      try {
        await deleteDriveFile(driveFile.googleFileId);
      } catch (error) {
        return fail(res, driveErrorMessage(error), 502);
      }
    }

    await googleDriveFiles.deleteById(fileId);
    if (driveFile.projectId) {
      await projectActivityLogs.create({
        projectId: driveFile.projectId,
        userId: auth.session.sub,
        action: "deleted a file",
        metadata: { fileName: driveFile.fileName },
      });
    }
    if (driveFile.taskId) {
      await logTaskActivity(driveFile.taskId, auth.session.sub, "deleted a file", {
        fileName: driveFile.fileName,
      });
      emitToTask(driveFile.taskId, "task:attachment-deleted", { taskId: driveFile.taskId, fileId });
    }
    return ok(res, { deleted: true, storage: "drive" });
  }

  const taskFile = await taskAttachments.findById(fileId);
  if (taskFile) {
    const task = await getTaskForAccess(taskFile.taskId);
    if (!task) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, task, taskFile.taskId))) return fail(res, "Forbidden", 403);
    const perms = await getTaskPermissions(auth, task, taskFile.taskId);
    if (
      !perms.canUploadFiles &&
      taskFile.userId !== auth.session.sub &&
      auth.session.role !== "ADMIN"
    ) {
      return fail(res, "You cannot delete this file.", 403);
    }

    await deleteLocalTaskAttachment(taskFile);
    await logTaskActivity(taskFile.taskId, auth.session.sub, "deleted a file", {
      fileName: taskFile.originalName,
      storage: "local",
    });
    emitToTask(taskFile.taskId, "task:attachment-deleted", { taskId: taskFile.taskId, fileId });
    return ok(res, { deleted: true, storage: "local" });
  }

  const projectFile = await projectAttachments.findById(fileId);
  if (projectFile) {
    const access = await assertProjectAccess(auth, projectFile.projectId);
    if (!access.ok) return fail(res, access.message, access.status);
    if (projectFile.userId !== auth.session.sub && auth.session.role !== "ADMIN") {
      return fail(res, "You cannot delete this file.", 403);
    }

    await deleteLocalProjectAttachment(projectFile);
    await projectActivityLogs.create({
      projectId: projectFile.projectId,
      userId: auth.session.sub,
      action: "deleted a file",
      metadata: { fileName: projectFile.originalName, storage: "local" },
    });
    emitToProject(projectFile.projectId, "project:attachment-deleted", {
      projectId: projectFile.projectId,
      fileId,
    });
    return ok(res, { deleted: true, storage: "local" });
  }

  return fail(res, "File not found", 404);
});

driveRouter.post("/files/:id/favorite", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const updated = await googleDriveFiles.toggleFavorite(String(req.params.id));
  if (!updated) return fail(res, "File not found", 404);
  return ok(res, toAttachmentShape(updated));
});

driveRouter.get("/files/:id/preview", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const file = await googleDriveFiles.findById(String(req.params.id));
  if (!file) return fail(res, "File not found", 404);
  return ok(res, {
    id: file.id,
    fileName: file.fileName,
    mimeType: file.mimeType,
    webViewLink: file.webViewLink,
    thumbnailLink: file.thumbnailLink,
    previewUrl: `/api/drive/files/${file.id}/download?inline=1`,
  });
});

driveRouter.get("/files/:id/download", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const file = await googleDriveFiles.findById(String(req.params.id));
  if (!file) return fail(res, "File not found", 404);

  if (!isDriveEnabled()) {
    if (file.downloadLink) return res.redirect(file.downloadLink);
    return fail(res, "Drive not available", 503);
  }

  try {
    const { buffer, mimeType, fileName } = await downloadDriveFile(file.googleFileId);
    const inline = req.query.inline === "1";
    res.setHeader("Content-Type", mimeType);
    res.setHeader(
      "Content-Disposition",
      `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(fileName)}"`,
    );
    return res.send(buffer);
  } catch (error) {
    if (file.downloadLink) return res.redirect(file.downloadLink);
    return fail(res, driveErrorMessage(error), 502);
  }
});

driveRouter.get("/recent", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const isAdmin = auth.session.role === "ADMIN";
  const rows = await googleDriveFiles.searchVisible(auth.session.sub, isAdmin, "", 30);
  return ok(res, rows.filter((r) => !r.isFolder).map(toAttachmentShape));
});

driveRouter.get("/favorites", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  const projectId = req.query.projectId ? String(req.query.projectId) : null;
  const files = projectId
    ? (await googleDriveFiles.findByProjectId(projectId)).filter((f) => f.isFavorite)
    : [];
  return ok(res, files.map(toAttachmentShape));
});
