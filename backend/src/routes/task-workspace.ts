import { readFile } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import { canAccessTask, getTaskForAccess } from "@/lib/tasks/access.js";
import { getProjectAccessLevel } from "@/lib/projects/permissions.js";
import { taskCollaborators, type CollaboratorRole } from "@/lib/db/taskCollaborators.js";
import { taskComments } from "@/lib/db/taskComments.js";
import { taskActivityLogs } from "@/lib/db/taskActivityLogs.js";
import { taskAttachments } from "@/lib/db/taskAttachments.js";
import { emitToTask, getOnlineUserIdsForTask } from "@/lib/socket.js";
import { logTaskActivity } from "@/lib/tasks/activity.js";
import { getTaskPermissions } from "@/lib/tasks/permissions.js";
import {
  notifyTaskAssigned,
  notifyTaskCollaboratorsAdded,
  notifyTaskCompleted,
  notifyTaskMentioned,
  notifyTaskParticipants,
} from "@/lib/tasks/notifications.js";
import { isDriveEnabled, DriveSetupError } from "@/lib/drive/config.js";
import { getTaskDriveFolder, syncTaskDriveFolderPlacement } from "@/lib/drive/provision.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";
import { toAttachmentShape } from "@/lib/drive/upload.js";
import { uploadTaskFile } from "@/lib/files/upload.js";
import { uploadDirs } from "@/lib/paths.js";

const TASK_UPLOAD_DIR = uploadDirs.tasks;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

function mapCollaborator(c: Awaited<ReturnType<typeof taskCollaborators.findByTaskId>>[number]) {
  return {
    id: c.id,
    userId: c.userId,
    role: c.role,
    sortOrder: c.sortOrder,
    user: {
      id: c.userId,
      fullName: c.fullName,
      email: c.email,
      avatarUrl: getAvatarUrl(c.avatarPath),
    },
  };
}

function nestComments(comments: Awaited<ReturnType<typeof taskComments.findByTaskId>>) {
  const roots = comments.filter((c) => !c.parentId);
  const byParent = new Map<string, typeof comments>();
  for (const c of comments) {
    if (!c.parentId) continue;
    const list = byParent.get(c.parentId) ?? [];
    list.push(c);
    byParent.set(c.parentId, list);
  }
  return roots.map((c) => ({ ...c, replies: byParent.get(c.id) ?? [] }));
}

async function notifyCollaborators(
  taskId: string,
  actorId: string,
  title: string,
  message: string,
  excludeIds: string[] = [],
) {
  await notifyTaskParticipants(taskId, actorId, { title, message }, excludeIds);
}

function normalizeHandle(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function parseMentionUserIds(body: string, users: Array<{ id: string; fullName: string; email?: string }>) {
  const mentioned = new Set<string>();
  const tokens = [...body.matchAll(/(^|\s)@([a-zA-Z0-9._-]{2,64})/g)].map((m) => normalizeHandle(m[2] ?? ""));
  if (!tokens.length) return [];
  const tokenSet = new Set(tokens.filter(Boolean));
  for (const user of users) {
    const first = user.fullName.split(" ")[0] ?? "";
    const aliases = new Set<string>([
      normalizeHandle(first),
      normalizeHandle(user.fullName),
      normalizeHandle(user.fullName.replace(/\s+/g, ".")),
      normalizeHandle(user.fullName.replace(/\s+/g, "_")),
      normalizeHandle(user.email?.split("@")[0] ?? ""),
    ]);
    for (const alias of aliases) {
      if (alias && tokenSet.has(alias)) {
        mentioned.add(user.id);
        break;
      }
    }
  }
  return [...mentioned];
}

export function registerTaskWorkspaceRoutes(router: Router) {
  router.get("/attachments/:filename", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    try {
      const filePath = path.join(TASK_UPLOAD_DIR, path.basename(String(req.params.filename)));
      const buffer = await readFile(filePath);
      const lower = filePath.toLowerCase();
      const type = lower.endsWith(".png")
        ? "image/png"
        : lower.endsWith(".jpg") || lower.endsWith(".jpeg")
          ? "image/jpeg"
          : lower.endsWith(".webp")
            ? "image/webp"
            : lower.endsWith(".gif")
              ? "image/gif"
              : lower.endsWith(".pdf")
                ? "application/pdf"
                : "application/octet-stream";
      res.setHeader("Content-Type", type);
      if (req.query.inline === "1") {
        res.setHeader("Content-Disposition", "inline");
      }
      return res.send(buffer);
    } catch {
      return fail(res, "File not found", 404);
    }
  });

  router.get("/:id/chat-links", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);
    const rows = await db.taskChatLink.findByTaskId(taskId);
    return ok(
      res,
      rows.map((r) => ({
        id: r.id,
        conversationId: r.conversationId,
        conversationName: r.conversationName,
        conversationType: r.conversationType,
        messageId: r.messageId,
        sourceMessageId: r.sourceMessageId,
        createdAt: r.createdAt.toISOString(),
        chatUrl: `/chat?c=${encodeURIComponent(r.conversationId)}&m=${encodeURIComponent(r.messageId)}`,
      })),
    );
  });

  router.get("/:id/workspace", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    try {
      const existing = await getTaskForAccess(taskId);
      if (!existing) return fail(res, "Task not found", 404);
      if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);

      const projectAccessLevel = existing.projectId
        ? await getProjectAccessLevel(auth, existing.projectId)
        : null;
      const permissions = await getTaskPermissions(auth, existing, taskId, projectAccessLevel);

      const task = await db.task.findUnique({
        where: { id: taskId },
        include: { assignee: true, project: true, subtasks: true },
      });
      const collaborators = await taskCollaborators.findByTaskId(taskId);
      const comments = nestComments(await taskComments.findByTaskId(taskId));
      const activity = await taskActivityLogs.findByTaskId(taskId);
      const legacyAttachments = await taskAttachments.findByTaskId(taskId);
      let driveAttachments: ReturnType<typeof toAttachmentShape>[] = [];
      if (isDriveEnabled()) {
        try {
          driveAttachments = (await googleDriveFiles.findByTaskId(taskId)).map(toAttachmentShape);
        } catch (error) {
          console.warn("[drive] failed to load task drive files:", error);
        }
      }
      const attachments = [...driveAttachments, ...legacyAttachments.filter(
        (legacy) => !driveAttachments.some((d) => d.originalName === legacy.originalName && d.sizeBytes === legacy.sizeBytes),
      )];
      const driveFolder = await getTaskDriveFolder(taskId);
      const chatLinks = await db.taskChatLink.findByTaskId(taskId);

      const row = task as Record<string, unknown>;
      let tags: unknown[] = [];
      if (row.tags) {
        try {
          tags = typeof row.tags === "string" ? JSON.parse(row.tags) : (row.tags as unknown[]);
        } catch {
          tags = [];
        }
      }

      return ok(res, {
        task: {
          ...task,
          tags,
          progress: Number(row.progress ?? 0),
          recurringRule: row.recurringRule != null ? String(row.recurringRule) : null,
        },
        collaborators: collaborators.map(mapCollaborator),
        watchers: collaborators.filter((c) => c.role === "WATCHER").map(mapCollaborator),
        contributors: collaborators.filter((c) => c.role !== "WATCHER").map(mapCollaborator),
        comments,
        activity,
        attachments,
        drive: driveFolder,
        linkedTasks: chatLinks.map((r) => ({
          id: r.id,
          conversationId: r.conversationId,
          conversationName: r.conversationName,
          conversationType: r.conversationType,
          messageId: r.messageId,
          sourceMessageId: r.sourceMessageId,
          createdAt: r.createdAt.toISOString(),
          chatUrl: `/chat?c=${encodeURIComponent(r.conversationId)}&m=${encodeURIComponent(r.messageId)}`,
        })),
        onlineUserIds: getOnlineUserIdsForTask(taskId),
        permissions,
      });
    } catch (error) {
      console.error("[task workspace GET]", error);
      return fail(res, error instanceof Error ? error.message : "Failed to load workspace", 500);
    }
  });

  router.patch("/:id/workspace", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);

    const projectAccessLevel = existing.projectId
      ? await getProjectAccessLevel(auth, existing.projectId)
      : null;
    const permissions = await getTaskPermissions(auth, existing, taskId, projectAccessLevel);

    const privilegedPatchKeys = [
      "title",
      "description",
      "status",
      "priority",
      "dueDate",
      "estimatedHours",
      "progress",
      "tags",
      "recurringRule",
      "projectId",
      "assigneeId",
      "collaborators",
      "watcherIds",
    ];
    if (!permissions.canManageTask && privilegedPatchKeys.some((key) => key in (req.body ?? {}))) {
      return fail(res, "Collaborators can only add subtasks, files, and discussion.", 403);
    }
    if (req.body?.assigneeId !== undefined && !permissions.canChangeAssignee) {
      return fail(res, "You cannot change the assignee.", 403);
    }
    if (Array.isArray(req.body?.collaborators) && !permissions.canManageCollaborators) {
      return fail(res, "You cannot manage collaborators.", 403);
    }

    try {
      const body = req.body ?? {};
      const previousStatusRow = await db.task.findUnique({ where: { id: taskId }, select: { status: true, title: true } });
      const updateData: Record<string, unknown> = {};
      if (body.title !== undefined) updateData.title = String(body.title).trim();
      if (body.description !== undefined) updateData.description = body.description || null;
      if (body.status) updateData.status = body.status;
      if (body.priority) updateData.priority = body.priority;
      if (body.dueDate !== undefined) updateData.dueDate = body.dueDate ? new Date(body.dueDate) : null;
      if (body.estimatedHours !== undefined) updateData.estimatedHours = body.estimatedHours != null ? Number(body.estimatedHours) : null;
      if (body.progress !== undefined) updateData.progress = Math.max(0, Math.min(100, Number(body.progress) || 0));
      if (body.tags !== undefined) updateData.tags = JSON.stringify(body.tags ?? []);
      if (body.recurringRule !== undefined) updateData.recurringRule = body.recurringRule || null;
      if (body.projectId !== undefined) updateData.projectId = body.projectId || null;
      if (body.assigneeId !== undefined) updateData.assigneeId = body.assigneeId || null;

      if (Object.keys(updateData).length) {
        if (body.status === "DONE") updateData.completedAt = new Date();
        if (body.status && body.status !== "DONE") updateData.completedAt = null;
        await db.task.update({ where: { id: taskId }, data: updateData });
        if ("title" in updateData || "projectId" in updateData) void syncTaskDriveFolderPlacement(taskId);
        await logTaskActivity(taskId, auth.session.sub, "updated task details", { fields: Object.keys(updateData) });
        if (body.status === "DONE" && previousStatusRow && String(previousStatusRow.status) !== "DONE") {
          const title =
            previousStatusRow && typeof previousStatusRow === "object" && "title" in previousStatusRow
              ? String((previousStatusRow as { title: string }).title)
              : "Task";
          await notifyTaskCompleted(taskId, title, auth.session.sub);
        }
        if (body.assigneeId !== undefined && body.assigneeId && body.assigneeId !== existing.assigneeId) {
          const titleRow = await db.task.findUnique({ where: { id: taskId }, select: { title: true } });
          const taskTitle =
            titleRow && typeof titleRow === "object" ? String((titleRow as { title: string }).title) : "Task";
          await notifyTaskAssigned(taskId, taskTitle, String(body.assigneeId), auth.session.sub);
        }
      }

      if (Array.isArray(body.collaborators)) {
        const existingCollaborators = await taskCollaborators.findByTaskId(taskId);
        const existingIds = new Set(existingCollaborators.map((c) => c.userId));
        const members = (body.collaborators as Array<{ userId: string; role?: CollaboratorRole; sortOrder?: number }>).map(
          (m, i) => ({
            userId: String(m.userId),
            role: (m.role ?? "CONTRIBUTOR") as CollaboratorRole,
            sortOrder: m.sortOrder ?? i,
          }),
        );
        await taskCollaborators.replaceForTask(taskId, members);
        await logTaskActivity(taskId, auth.session.sub, "updated collaborators", { count: members.length });
        const addedIds = [...new Set(members.map((m) => m.userId))].filter((id) => !existingIds.has(id));
        const titleRow = await db.task.findUnique({ where: { id: taskId }, select: { title: true } });
        const taskTitle = titleRow && typeof titleRow === "object" && "title" in titleRow ? String(titleRow.title) : "Task";
        if (addedIds.length) {
          await notifyTaskCollaboratorsAdded(taskId, taskTitle, addedIds, auth.session.sub);
        }
      }

      if (Array.isArray(body.watcherIds)) {
        for (const userId of body.watcherIds as string[]) {
          await taskCollaborators.upsertWatcher(taskId, String(userId));
        }
      }

      const task = await db.task.findUnique({
        where: { id: taskId },
        include: { assignee: true, project: true, subtasks: true },
      });
      const collaborators = await taskCollaborators.findByTaskId(taskId);
      emitToTask(taskId, "task:updated", { taskId, task, collaborators });

      return ok(res, {
        task,
        collaborators: collaborators.map(mapCollaborator),
      });
    } catch (error) {
      console.error("[task workspace PATCH]", error);
      return fail(res, getPublicErrorMessage(error), 500);
    }
  });

  router.post("/:id/comments", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);
    const perms = await getTaskPermissions(auth, existing, taskId);
    if (!perms.canComment) return fail(res, "You cannot comment on this task.", 403);

    const bodyText = String(req.body?.body ?? "").trim();
    if (!bodyText) return fail(res, "Comment body is required");
    const parentId = req.body?.parentId ? String(req.body.parentId) : null;

    const author = await db.user.findUnique({
      where: { id: auth.session.sub },
      select: { fullName: true },
    });
    const comment = await taskComments.create({
      taskId,
      userId: auth.session.sub,
      body: bodyText,
      parentId,
    });
    await logTaskActivity(taskId, auth.session.sub, "commented", { commentId: comment.id });

    const allUsers = await db.user.findMany({
      select: { id: true, fullName: true, email: true },
    });
    const mentioned = parseMentionUserIds(
      bodyText,
      allUsers as Array<{ id: string; fullName: string; email?: string }>,
    );
    const taskRow = await db.task.findUnique({ where: { id: taskId }, select: { title: true } });
    const title = taskRow && typeof taskRow === "object" ? String((taskRow as { title: string }).title) : "Task";
    await notifyCollaborators(
      taskId,
      auth.session.sub,
      `${author && typeof author === "object" ? (author as { fullName: string }).fullName : "Someone"} commented`,
      bodyText.slice(0, 120),
      mentioned,
    );
    for (const userId of mentioned) {
      await notifyTaskMentioned(taskId, [userId], bodyText, auth.session.sub);
    }

    emitToTask(taskId, "task:comment", { taskId, comment });
    return ok(res, comment, 201);
  });

  router.post("/:id/comments/:commentId/reactions", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const commentId = String(req.params.commentId);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);

    const emoji = String(req.body?.emoji ?? "👍").slice(0, 8);
    const result = await taskComments.toggleReaction(commentId, auth.session.sub, emoji);
    emitToTask(taskId, "task:reaction", { taskId, commentId, emoji, userId: auth.session.sub, added: result.added });
    return ok(res, result);
  });

  router.patch("/:id/comments/:commentId/pin", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const commentId = String(req.params.commentId);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);

    await taskComments.setPinned(commentId, Boolean(req.body?.isPinned));
    emitToTask(taskId, "task:comment-pin", { taskId, commentId, isPinned: Boolean(req.body?.isPinned) });
    return ok(res, { pinned: Boolean(req.body?.isPinned) });
  });

  router.post("/:id/attachments", upload.single("file"), async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const taskId = String(req.params.id);
    const existing = await getTaskForAccess(taskId);
    if (!existing) return fail(res, "Task not found", 404);
    if (!(await canAccessTask(auth, existing, taskId))) return fail(res, "Forbidden", 403);
    const perms = await getTaskPermissions(auth, existing, taskId);
    if (!perms.canUploadFiles) return fail(res, "You cannot upload files to this task.", 403);

    const file = req.file;
    if (!file?.size) return fail(res, "File is required");

    try {
      const { attachment, storage } = await uploadTaskFile({
        taskId,
        projectId: existing.projectId,
        userId: auth.session.sub,
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      });

      await logTaskActivity(taskId, auth.session.sub, "uploaded a file", {
        fileName: file.originalname,
        storage,
      });
      emitToTask(taskId, "task:attachment", { taskId, attachment });
      return ok(res, { ...attachment, storage }, 201);
    } catch (error) {
      const status = error instanceof DriveSetupError ? 503 : 502;
      return fail(res, error instanceof Error ? error.message : "Upload failed", status);
    }
  });
}
