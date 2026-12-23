import { Router } from "express";
import { db } from "@/lib/db.js";
import { ok } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { isDriveEnabled } from "@/lib/drive/config.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";

type SearchItem = {
  id: string;
  type: "task" | "project" | "employee" | "notification" | "file";
  title: string;
  subtitle: string;
  href: string;
};

export const searchRouter = Router();

searchRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const q = String(req.query.q ?? "").trim();
  if (q.length < 2) return ok<SearchItem[]>(res, []);

  const taskWhere =
    auth.session.role === "ADMIN"
      ? { title: { contains: q } }
      : { title: { contains: q }, visibilityUserId: auth.session.sub };

  const projectWhere =
    auth.session.role === "ADMIN"
      ? { name: { contains: q } }
      : { name: { contains: q }, visibilityUserId: auth.session.sub };

  const [tasks, projects, , employees, driveFiles] = await Promise.all([
    db.task.findMany({
      where: taskWhere,
      include: { assignee: true },
      take: 5,
      orderBy: { updatedAt: "desc" },
    }),
    db.project.findMany({
      where: projectWhere,
      take: 5,
      orderBy: { updatedAt: "desc" },
    }),
    Promise.resolve([]),
    auth.session.role === "ADMIN"
      ? db.user.findMany({
          where: {
            role: "EMPLOYEE",
            OR: [{ fullName: { contains: q } }, { email: { contains: q } }],
          },
          take: 5,
          orderBy: { createdAt: "desc" },
        })
      : Promise.resolve([]),
    isDriveEnabled()
      ? googleDriveFiles.searchVisible(auth.session.sub, auth.session.role === "ADMIN", q, 5)
      : Promise.resolve([]),
  ]);

  const items: SearchItem[] = [
    ...tasks.map((task) => ({
      id: String(task.id),
      type: "task" as const,
      title: String(task.title),
      subtitle: `Task • ${(task.assignee as { fullName?: string } | null)?.fullName ?? "Unassigned"}`,
      href: "/tasks",
    })),
    ...projects.map((project) => ({
      id: String(project.id),
      type: "project" as const,
      title: String(project.name),
      subtitle: `Project • ${String(project.clientName ?? "No client")}`,
      href: "/projects",
    })),
    ...employees.map((employee) => ({
      id: employee.id,
      type: "employee" as const,
      title: employee.fullName,
      subtitle: `Employee • ${employee.email}`,
      href: "/employees",
    })),
    ...driveFiles.map((file) => ({
      id: file.id,
      type: "file" as const,
      title: file.fileName,
      subtitle: file.projectId
        ? `File • Project`
        : file.taskId
          ? `File • Task`
          : "File",
      href: file.projectId
        ? `/projects/${file.projectId}?tab=files`
        : file.taskId
          ? `/tasks/${file.taskId}?tab=files`
          : "/files",
    })),
  ];

  return ok(res, items);
});
