import { syncProjectDriveFolderName } from "@/lib/drive/provision.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import { toDbStatus, fromDbStatus, type UiProjectStatus } from "@/lib/projects/status.js";
import { projectMembers, type ProjectMemberRole } from "@/lib/db/projectMembers.js";
import { projectComments } from "@/lib/db/projectComments.js";
import { projectActivityLogs } from "@/lib/db/projectActivityLogs.js";
import { projectAttachments } from "@/lib/db/projectAttachments.js";
import { emitToProject, getOnlineUserIdsForProject } from "@/lib/socket.js";
import type { RowDataPacket } from "mysql2";
import { execute, queryOne } from "@/lib/db/connection.js";
import { createId } from "@/lib/db/connection.js";
import {
  canViewProject,
  filterTasksForUser,
  getProjectAccessInfo,
} from "@/lib/projects/access.js";
import {
  canManageProject,
  canManageProjectMembers,
  getMappedProjectRole,
  getProjectAccessLevel,
  mapProjectMemberRole,
} from "@/lib/projects/permissions.js";
import { isDriveEnabled, DriveSetupError } from "@/lib/drive/config.js";
import { syncProjectDriveFolders, getProjectDriveMeta } from "@/lib/drive/provision.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";
import { uploadProjectFile } from "@/lib/files/upload.js";
import { toAttachmentShape } from "@/lib/drive/upload.js";
import { uploadDirs } from "@/lib/paths.js";

const PROJECT_UPLOAD_DIR = uploadDirs.projects;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

function mapMember(m: Awaited<ReturnType<typeof projectMembers.findByProjectId>>[number]) {
  return {
    id: m.id,
    userId: m.userId,
    role: m.role,
    sortOrder: m.sortOrder,
    user: {
      id: m.userId,
      fullName: m.fullName,
      avatarUrl: getAvatarUrl(m.avatarPath),
    },
  };
}

async function canAccessProject(auth: { session: { sub: string; role: string } }, projectId: string) {
  const project = await getProjectAccessInfo(projectId);
  if (!project) return false;
  return canViewProject(auth, project);
}

async function logProjectActivity(
  projectId: string,
  userId: string,
  action: string,
  metadata?: Record<string, unknown>,
) {
  const id = await projectActivityLogs.create({ projectId, userId, action, metadata: metadata ?? null });
  const payload = { id, projectId, userId, action, metadata, createdAt: new Date().toISOString() };
  emitToProject(projectId, "project:activity", payload);
  return payload;
}

function nestComments(comments: Awaited<ReturnType<typeof projectComments.findByProjectId>>) {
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

export function registerProjectWorkspaceRoutes(router: Router) {
  router.get("/attachments/:filename", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    try {
      const buffer = await readFile(path.join(PROJECT_UPLOAD_DIR, path.basename(String(req.params.filename))));
      return res.send(buffer);
    } catch {
      return fail(res, "File not found", 404);
    }
  });

  router.post("/workspace", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;

    try {
      const body = req.body ?? {};
      if (!body.name?.trim()) return fail(res, "Project name is required");

      const id = createId();
      const now = new Date();
      const status = body.status ? toDbStatus(body.status as UiProjectStatus) : "PLANNING";
      const tags = body.tags ? JSON.stringify(body.tags) : null;

      await execute(
        `INSERT INTO \`Project\` (id, name, description, clientName, clientEmail, startDate, endDate, budget, status, paymentStatus,
          priority, tags, color, icon, visibility, estimatedTimeline, createdById, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          String(body.name).trim(),
          body.description || null,
          body.clientName || null,
          body.clientEmail || null,
          body.startDate ? new Date(body.startDate) : null,
          body.endDate ? new Date(body.endDate) : null,
          body.budget != null ? Number(body.budget) : null,
          status,
          body.priority ?? "MEDIUM",
          tags,
          body.color ?? "violet",
          body.icon ?? null,
          body.visibility ?? "TEAM",
          body.estimatedTimeline || null,
          auth.session.sub,
          now,
          now,
        ],
      );

      const memberPayload = Array.isArray(body.members)
        ? (body.members as Array<{ userId: string; role?: ProjectMemberRole; sortOrder?: number }>)
        : [];
      const memberSet = new Map<string, { userId: string; role: ProjectMemberRole; sortOrder: number }>();
      memberSet.set(auth.session.sub, { userId: auth.session.sub, role: "OWNER", sortOrder: 0 });
      memberPayload.forEach((m, i) => {
        if (!m.userId || m.userId === auth.session.sub) return;
        memberSet.set(m.userId, {
          userId: m.userId,
          role: (m.role ?? "CONTRIBUTOR") as ProjectMemberRole,
          sortOrder: m.sortOrder ?? i + 1,
        });
      });
      await projectMembers.replaceForProject(id, [...memberSet.values()]);

      if (Array.isArray(body.linkedTaskIds)) {
        for (const taskId of body.linkedTaskIds as string[]) {
          await execute("UPDATE `Task` SET projectId = ? WHERE id = ?", [id, String(taskId)]);
        }
      }

      await logProjectActivity(id, auth.session.sub, "created the project");
      await db.conversation.ensureProjectChannel(id);

      if (isDriveEnabled()) {
        void syncProjectDriveFolders(id, String(body.name).trim()).then(async (result) => {
          if (result) {
            await logProjectActivity(id, auth.session.sub, "created Google Drive folders", {
              folderId: result.folderId,
            });
          }
        });
      }

      await db.activityLog.create({
        data: {
          userId: auth.session.sub,
          action: `created project "${body.name}"`,
          entityType: "PROJECT",
          entityId: id,
        },
      });

      const notifyIds = [...memberSet.keys()].filter((uid) => uid !== auth.session.sub);
      if (notifyIds.length) {
        const creator = await db.user.findUnique({ where: { id: auth.session.sub }, select: { fullName: true } });
        const name = creator && typeof creator === "object" ? String((creator as { fullName: string }).fullName) : "Someone";
        await notifyUsers(notifyIds, {
          title: `${name} added you to a project`,
          message: `You were added to "${String(body.name).trim()}".`,
          type: "INFO",
          url: `/projects/${id}`,
          category: "project",
        });
      }

      const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [id]);
      const members = await projectMembers.findByProjectId(id);
      const chatChannel = await db.conversation.findByProjectId(id);

      return ok(
        res,
        {
          project: {
            ...row,
            uiStatus: fromDbStatus(String(row?.status ?? "PLANNING")),
            tags: tags ? JSON.parse(tags) : [],
          },
          members: members.map(mapMember),
          chatChannelId: chatChannel?.id ?? null,
        },
        201,
      );
    } catch (error) {
      console.error("[project workspace POST]", error);
      return fail(res, getPublicErrorMessage(error), 500);
    }
  });

  router.patch("/:id/workspace", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const projectId = String(req.params.id);
    const accessLevel = await getProjectAccessLevel(auth, projectId);
    if (accessLevel === "NONE") return fail(res, "Forbidden", 403);
    if (accessLevel === "TASK_ONLY") {
      return fail(res, "Task-only access: you cannot edit project settings.", 403);
    }

    const projectRole = await getMappedProjectRole(projectId, auth.session.sub);
    if (!canManageProject(projectRole, auth.session.role === "ADMIN")) {
      return fail(res, "You do not have permission to edit this project.", 403);
    }
    if (Array.isArray(req.body?.members) && !canManageProjectMembers(projectRole, auth.session.role === "ADMIN")) {
      return fail(res, "You cannot manage project members.", 403);
    }

    try {
      const body = req.body ?? {};
      const sets: string[] = [];
      const params: unknown[] = [];

      if (body.name !== undefined) {
        sets.push("name = ?");
        params.push(String(body.name).trim());
      }
      if (body.description !== undefined) {
        sets.push("description = ?");
        params.push(body.description ? String(body.description) : null);
      }
      if (body.clientName !== undefined) {
        sets.push("clientName = ?");
        params.push(body.clientName ? String(body.clientName) : null);
      }
      if (body.clientEmail !== undefined) {
        sets.push("clientEmail = ?");
        params.push(body.clientEmail ? String(body.clientEmail) : null);
      }
      if (body.endDate !== undefined) {
        sets.push("endDate = ?");
        params.push(body.endDate ? new Date(body.endDate) : null);
      }
      if (body.status !== undefined) {
        sets.push("status = ?");
        params.push(toDbStatus(body.status as UiProjectStatus));
      }
      if (body.priority !== undefined) {
        sets.push("priority = ?");
        params.push(String(body.priority));
      }
      if (body.tags !== undefined) {
        sets.push("tags = ?");
        params.push(JSON.stringify(body.tags ?? []));
      }
      if (body.estimatedTimeline !== undefined) {
        sets.push("estimatedTimeline = ?");
        params.push(body.estimatedTimeline ? String(body.estimatedTimeline) : null);
      }

      if (sets.length) {
        sets.push("updatedAt = ?");
        params.push(new Date());
        params.push(projectId);
        await execute(`UPDATE \`Project\` SET ${sets.join(", ")} WHERE id = ?`, params);
        await logProjectActivity(projectId, auth.session.sub, "updated project details");
        if (body.name !== undefined) void syncProjectDriveFolderName(projectId);
      }

      if (Array.isArray(body.members)) {
        const members = (body.members as Array<{ userId: string; role?: ProjectMemberRole; sortOrder?: number }>).map(
          (m, i) => ({
            userId: String(m.userId),
            role: (m.role ?? "CONTRIBUTOR") as ProjectMemberRole,
            sortOrder: m.sortOrder ?? i,
          }),
        );
        await projectMembers.replaceForProject(projectId, members);
        await logProjectActivity(projectId, auth.session.sub, "updated collaborators");
      }

      const chatChannel = await db.conversation.ensureProjectChannel(projectId);

      const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [projectId]);
      const members = await projectMembers.findByProjectId(projectId);
      return ok(res, {
        project: {
          ...row,
          uiStatus: fromDbStatus(String(row?.status ?? "PLANNING")),
          tags: row?.tags ? (typeof row.tags === "string" ? JSON.parse(row.tags) : row.tags) : [],
        },
        members: members.map(mapMember),
        chatChannelId: chatChannel?.id ?? null,
      });
    } catch (error) {
      console.error("[project workspace PATCH]", error);
      return fail(res, getPublicErrorMessage(error), 500);
    }
  });

  router.get("/:id/workspace", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const projectId = String(req.params.id);
    const row = await queryOne<RowDataPacket>("SELECT * FROM `Project` WHERE id = ?", [projectId]);
    if (!row) return fail(res, "Project not found", 404);

    const accessLevel = await getProjectAccessLevel(auth, projectId);
    if (accessLevel === "NONE") return fail(res, "Forbidden", 403);

    const taskRows = (await db.task.findMany({
      where: { projectId },
      include: { assignee: false, project: false, subtasks: true },
      orderBy: { createdAt: "desc" },
    })) as Array<{
      id: string;
      title: string;
      status: string;
      priority?: string;
      dueDate?: Date | null;
      timeTakenMinutes?: number;
      createdById: string;
      assigneeId?: string | null;
      projectId?: string | null;
      subtasks?: Array<{ id: string; title: string; isDone: boolean; timeTakenMinutes?: number }>;
    }>;
    const linkedTasks = (await filterTasksForUser(taskRows, auth))
      .filter((t) => String(t.projectId ?? "") === projectId)
      .map((t) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        projectId,
        dueDate: t.dueDate ? new Date(t.dueDate).toISOString() : null,
        timeTakenMinutes: t.timeTakenMinutes ?? 0,
        subtasks: (t.subtasks ?? []).map((st) => ({
          id: st.id,
          title: st.title,
          isDone: st.isDone,
          timeTakenMinutes: st.timeTakenMinutes ?? 0,
        })),
      }));

    const rawMemberRole = await projectMembers.findByProjectId(projectId).then(
      (ms) => ms.find((m) => m.userId === auth.session.sub)?.role ?? null,
    );
    const projectRole = rawMemberRole
      ? mapProjectMemberRole(rawMemberRole)
      : await getMappedProjectRole(projectId, auth.session.sub);
    const permissions = {
      accessLevel,
      projectRole: accessLevel === "TASK_ONLY" ? "GUEST" : projectRole,
      canManageProject: canManageProject(projectRole, auth.session.role === "ADMIN"),
      canManageMembers: canManageProjectMembers(projectRole, auth.session.role === "ADMIN"),
    };

    if (accessLevel === "TASK_ONLY") {
      return ok(res, {
        accessLevel,
        permissions,
        project: {
          id: String(row.id),
          name: String(row.name),
        },
        members: [],
        comments: [],
        activity: [],
        attachments: [],
        linkedTasks,
        onlineUserIds: [],
        chatChannelId: null,
      });
    }

    const members = await projectMembers.findByProjectId(projectId);
    const chatChannel = await db.conversation.ensureProjectChannel(projectId);
    const driveMeta = await getProjectDriveMeta(projectId);
    const legacyAttachments = await projectAttachments.findByProjectId(projectId);
    const driveAttachments = isDriveEnabled()
      ? (await googleDriveFiles.findByProjectId(projectId)).map(toAttachmentShape)
      : [];
    const attachments = driveAttachments.length ? driveAttachments : legacyAttachments;

    return ok(res, {
      accessLevel,
      permissions,
      drive: driveMeta,
      project: {
        ...row,
        uiStatus: fromDbStatus(String(row.status)),
        priority: row.priority != null ? String(row.priority) : "MEDIUM",
        tags: row.tags ? (typeof row.tags === "string" ? JSON.parse(row.tags) : row.tags) : [],
        estimatedTimeline: row.estimatedTimeline != null ? String(row.estimatedTimeline) : null,
      },
      members: members.map(mapMember),
      comments: nestComments(await projectComments.findByProjectId(projectId)),
      activity: await projectActivityLogs.findByProjectId(projectId),
      attachments,
      linkedTasks,
      onlineUserIds: getOnlineUserIdsForProject(projectId),
      chatChannelId: chatChannel?.id ?? null,
    });
  });

  router.post("/:id/comments", async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const projectId = String(req.params.id);
    const row = await queryOne("SELECT createdById, name FROM `Project` WHERE id = ?", [projectId]);
    if (!row) return fail(res, "Project not found", 404);
    if (!(await canAccessProject(auth, projectId))) return fail(res, "Forbidden", 403);

    const bodyText = String(req.body?.body ?? "").trim();
    if (!bodyText) return fail(res, "Comment required");

    const comment = await projectComments.create({
      projectId,
      userId: auth.session.sub,
      body: bodyText,
      parentId: req.body?.parentId ? String(req.body.parentId) : null,
    });
    await logProjectActivity(projectId, auth.session.sub, "commented on the project");
    emitToProject(projectId, "project:comment", { projectId, comment });
    return ok(res, comment, 201);
  });

  router.post("/:id/attachments", upload.single("file"), async (req, res) => {
    const auth = await requireAuth(req, res);
    if (!auth) return;
    const projectId = String(req.params.id);
    const row = await queryOne("SELECT createdById FROM `Project` WHERE id = ?", [projectId]);
    if (!row) return fail(res, "Project not found", 404);
    if (!(await canAccessProject(auth, projectId))) return fail(res, "Forbidden", 403);

    const file = req.file;
    if (!file?.size) return fail(res, "File required");

    try {
      const { attachment, storage } = await uploadProjectFile({
        projectId,
        userId: auth.session.sub,
        buffer: file.buffer,
        originalName: file.originalname,
        mimeType: file.mimetype,
      });

      await logProjectActivity(projectId, auth.session.sub, "uploaded a file", {
        fileName: file.originalname,
        storage,
      });
      emitToProject(projectId, "project:attachment", { projectId, attachment });
      return ok(res, { ...attachment, storage }, 201);
    } catch (error) {
      const status = error instanceof DriveSetupError ? 503 : 502;
      return fail(res, error instanceof Error ? error.message : "Upload failed", status);
    }
  });
}
