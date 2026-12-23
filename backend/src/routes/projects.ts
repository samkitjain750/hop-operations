import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { notifyUsers } from "@/lib/notifications/dispatch.js";
import { getPublicErrorMessage } from "@/lib/errors.js";
import type { ProjectWithRelations } from "@/lib/db/types.js";
import { fromDbStatus, toDbStatus, type UiProjectStatus } from "@/lib/projects/status.js";
import { registerProjectWorkspaceRoutes } from "@/routes/project-workspace.js";
import { filterTasksForUser } from "@/lib/projects/access.js";
import { isDriveEnabled } from "@/lib/drive/config.js";
import { syncProjectDriveFolders } from "@/lib/drive/provision.js";

/** @deprecated Use UiProjectStatus from status.ts — kept for list PATCH compatibility */
type LegacyUiStatus = "TODO" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

function legacyToUi(status: LegacyUiStatus): UiProjectStatus {
  if (status === "TODO") return "PLANNING";
  if (status === "IN_PROGRESS") return "ACTIVE";
  if (status === "COMPLETED") return "COMPLETED";
  return "ARCHIVED";
}

function normalizeProgress(value: unknown) {
  const bounded = Math.max(0, Math.min(100, Number(value) || 0));
  return Math.round(bounded / 10) * 10;
}

async function processProjectDeadlineReminders() {
  const now = new Date();
  const projects = (await db.project.findMany({
    where: {
      endDate: { not: null, gte: now },
      status: { in: ["PLANNING", "ACTIVE"] },
    },
    include: { members: true },
  })) as ProjectWithRelations[];

  for (const project of projects) {
    if (!project.endDate) continue;
    const hoursLeft = (project.endDate.getTime() - now.getTime()) / (1000 * 60 * 60);
    const recipientIds = Array.from(
      new Set([
        project.createdById,
        ...(project.members ?? []).map((m: { employee: { userId: string } }) => m.employee.userId),
      ]),
    );

    if (hoursLeft <= 48 && hoursLeft > 24 && !project.reminderTwoDaySent) {
      const claim = await db.project.updateMany({
        where: { id: project.id, reminderTwoDaySent: false },
        data: { reminderTwoDaySent: true },
      });
      if (claim.count > 0) {
        await notifyUsers(recipientIds, {
          title: "Project deadline approaching",
          message: `Project "${project.name}" is due in around 2 days.`,
          type: "WARNING",
          url: "/projects",
          category: "project",
        });
      }
    }

    if (hoursLeft <= 24 && hoursLeft >= 0 && !project.reminderOneDaySent) {
      const claim = await db.project.updateMany({
        where: { id: project.id, reminderOneDaySent: false },
        data: { reminderOneDaySent: true },
      });
      if (claim.count > 0) {
        await notifyUsers(recipientIds, {
          title: "Project due tomorrow",
          message: `Project "${project.name}" is due within 24 hours.`,
          type: "WARNING",
          url: "/projects",
          category: "project",
        });
      }
    }
  }
}

export const projectsRouter = Router();
registerProjectWorkspaceRoutes(projectsRouter);

projectsRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  await processProjectDeadlineReminders();

  const projects = await db.project.findMany({
    where:
      auth.session.role === "ADMIN"
        ? {}
        : { visibilityUserId: auth.session.sub },
    include: { tasks: true, members: true },
    orderBy: { createdAt: "desc" },
  });

  const visibleProjects = await Promise.all(
    projects.map(async (project) => {
      const tasks = await filterTasksForUser(
        (project.tasks ?? []) as Array<{
          id: string;
          assigneeId?: string | null;
          createdById: string;
          projectId?: string | null;
        }>,
        auth,
      );
      const p = project as Record<string, unknown>;
      const done = tasks.filter((t) => String((t as { status?: string }).status) === "DONE").length;
      return {
        ...project,
        tasks,
        uiStatus: fromDbStatus(project.status as "PLANNING" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED"),
        taskCount: tasks.length,
        tasksDone: done,
        memberCount: Array.isArray(project.members) ? project.members.length : 0,
        priority: String(p.priority ?? "MEDIUM"),
        color: String(p.color ?? "violet"),
        progress: Number(p.progress ?? 0),
      };
    }),
  );

  return ok(res, visibleProjects);
});

projectsRouter.post("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.name) return fail(res, "Project name is required");

    const memberUserIds = Array.isArray(body.memberUserIds) ? (body.memberUserIds as string[]) : [];
    const employees = memberUserIds.length
      ? await db.employee.findMany({
          where: { userId: { in: memberUserIds } },
        })
      : [];

    const project = await db.project.create({
      data: {
        name: body.name,
        description: body.description,
        clientName: body.clientName,
        clientEmail: body.clientEmail,
        startDate: body.startDate ? new Date(body.startDate) : null,
        endDate: body.endDate ? new Date(body.endDate) : null,
        budget: body.budget,
        status: body.status
          ? toDbStatus(
              typeof body.status === "string" && ["PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "ARCHIVED"].includes(body.status)
                ? (body.status as UiProjectStatus)
                : legacyToUi(body.status as LegacyUiStatus),
            )
          : "PLANNING",
        createdById: auth.session.sub,
        members: employees.length
          ? {
              create: employees.map((employee) => ({
                employeeId: employee.id,
              })),
            }
          : undefined,
      },
    });

    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: `created project "${project.name}"`,
        entityType: "PROJECT",
        entityId: project.id,
      },
    });

    await db.conversation.ensureProjectChannel(project.id);

    if (isDriveEnabled()) {
      void syncProjectDriveFolders(project.id, project.name);
    }

    const memberUserIdsToNotify = employees
      .map((employee) => employee.userId)
      .filter((userId) => userId !== auth.session.sub);
    if (memberUserIdsToNotify.length) {
      await notifyUsers(memberUserIdsToNotify, {
        title: "Added to project",
        message: `You have been added to project "${project.name}".`,
        type: "INFO",
        url: `/projects/${project.id}`,
        category: "project",
      });
    }

    return ok(res, project, 201);
  } catch (error) {
    console.error("[projects POST]", error);
    return fail(res, getPublicErrorMessage(error), 500);
  }
});

projectsRouter.patch("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.id) return fail(res, "Project id is required");

    const existing = await db.project.findUnique({
      where: { id: body.id },
    });
    const memberRows = existing
      ? ((await db.project.findMany({ where: { id: body.id }, include: { members: true } })) as ProjectWithRelations[])
      : [];
    const existingMembers = memberRows[0]?.members ?? [];
    if (!existing) return fail(res, "Project not found", 404);
    const isMember = existingMembers.some(
      (member: { employee: { userId: string } }) => member.employee.userId === auth.session.sub,
    );
    const canUpdate = auth.session.role === "ADMIN" || existing.createdById === auth.session.sub || isMember;
    if (!canUpdate) return fail(res, "Forbidden", 403);

    const progress = body.progress !== undefined ? normalizeProgress(body.progress) : undefined;
    const status = body.status
      ? toDbStatus(
          typeof body.status === "string" && ["PLANNING", "ACTIVE", "REVIEW", "COMPLETED", "ARCHIVED"].includes(body.status)
            ? (body.status as UiProjectStatus)
            : legacyToUi(body.status as LegacyUiStatus),
        )
      : undefined;
    const endDate = body.endDate ? new Date(body.endDate) : undefined;

    const updated = await db.project.update({
      where: { id: body.id },
      data: {
        ...(progress !== undefined ? { progress } : {}),
        ...(status ? { status } : {}),
        ...(endDate ? { endDate } : {}),
      },
    });

    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: `updated project "${updated.name}"`,
        entityType: "PROJECT",
        entityId: updated.id,
      },
    });

    return ok(res, { ...updated, uiStatus: fromDbStatus(updated.status) });
  } catch {
    return fail(res, "Unable to update project", 500);
  }
});
