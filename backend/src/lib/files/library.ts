import type { RowDataPacket } from "mysql2";
import { query } from "@/lib/db/connection.js";
import { projectVisibilityWhereSql, taskVisibilityWhereSql } from "@/lib/projects/access.js";
import { isDriveEnabled } from "@/lib/drive/config.js";
import { googleDriveFiles } from "@/lib/db/googleDriveFiles.js";
import { libraryAttachments } from "@/lib/db/libraryAttachments.js";

export type FileKind = "all" | "images" | "videos" | "docs";

export type LibraryFile = {
  id: string;
  source: "task" | "project" | "library";
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  createdAt: string;
  uploadedByName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  projectId: string | null;
  projectName: string | null;
  clientName: string | null;
};

export type LibraryFolder = {
  id: string;
  name: string;
  clientName: string | null;
  fileCount: number;
};

function mimeFilter(kind: FileKind): { sql: string; params: unknown[] } {
  if (kind === "images") {
    return { sql: "AND mimeType LIKE 'image/%'", params: [] };
  }
  if (kind === "videos") {
    return { sql: "AND mimeType LIKE 'video/%'", params: [] };
  }
  if (kind === "docs") {
    return {
      sql: `AND (
        mimeType LIKE 'application/pdf%'
        OR mimeType LIKE 'application/msword%'
        OR mimeType LIKE 'application/vnd.%document%'
        OR mimeType LIKE 'application/vnd.%sheet%'
        OR mimeType LIKE 'text/%'
      )`,
      params: [],
    };
  }
  return { sql: "", params: [] };
}

function folderFilter(folderId: string | undefined): { sql: string; params: unknown[] } {
  if (!folderId || folderId === "all") return { sql: "", params: [] };
  if (folderId === "general") {
    return {
      sql: `AND (
        projectId IS NULL
        OR LOWER(COALESCE(projectName, '')) IN ('', 'general', 'untitled')
      )`,
      params: [],
    };
  }
  return { sql: "AND projectId = ?", params: [folderId] };
}

function isGeneralFolderFile(file: {
  projectId: string | null;
  projectName: string | null;
}): boolean {
  if (!file.projectId) return true;
  const name = (file.projectName ?? "").trim().toLowerCase();
  return !name || name === "general" || name === "untitled";
}

function mapRow(row: RowDataPacket, source: "task" | "project"): LibraryFile {
  const fileName = String(row.fileName);
  const base = source === "task" ? "/api/tasks/attachments" : "/api/projects/attachments";
  return {
    id: String(row.id),
    source,
    originalName: String(row.originalName),
    mimeType: String(row.mimeType),
    sizeBytes: Number(row.sizeBytes),
    url: `${base}/${fileName}`,
    createdAt: new Date(row.createdAt).toISOString(),
    uploadedByName: row.uploadedByName != null ? String(row.uploadedByName) : null,
    taskId: row.taskId != null ? String(row.taskId) : null,
    taskTitle: row.taskTitle != null ? String(row.taskTitle) : null,
    projectId: row.projectId != null ? String(row.projectId) : null,
    projectName: row.projectName != null ? String(row.projectName) : null,
    clientName: row.clientName != null ? String(row.clientName) : null,
  };
}

export async function listLibraryFiles(
  auth: { session: { sub: string; role: string } },
  opts: { kind?: FileKind; folderId?: string; search?: string; limit?: number; taskId?: string; looseOnly?: boolean } = {},
): Promise<LibraryFile[]> {
  const kind = opts.kind ?? "all";
  const limit = Math.min(Math.max(opts.limit ?? 200, 1), 500);
  const search = opts.search?.trim();
  const folderId = opts.folderId;
  const { sql: mimeSql, params: mimeParams } = mimeFilter(kind);
  const { sql: folderSql, params: folderParams } = folderFilter(opts.folderId);

  const searchSql = search ? "AND originalName LIKE ?" : "";
  const searchParams = search ? [`%${search}%`] : [];

  const isAdmin = auth.session.role === "ADMIN";
  const taskVis = isAdmin ? { sql: "1=1", params: [] as string[] } : taskVisibilityWhereSql(auth.session.sub);
  const projectVis = isAdmin ? { sql: "1=1", params: [] as string[] } : projectVisibilityWhereSql(auth.session.sub);

  const sql = `
    SELECT * FROM (
      SELECT
        a.id,
        a.fileName,
        a.originalName,
        a.mimeType,
        a.sizeBytes,
        a.createdAt,
        u.fullName AS uploadedByName,
        t.id AS taskId,
        t.title AS taskTitle,
        p.id AS projectId,
        p.name AS projectName,
        p.clientName AS clientName
      FROM \`TaskAttachment\` a
      INNER JOIN \`Task\` t ON t.id = a.taskId
      LEFT JOIN \`Project\` p ON p.id = t.projectId
      LEFT JOIN \`User\` u ON u.id = a.userId
      WHERE ${taskVis.sql}

      UNION ALL

      SELECT
        a.id,
        a.fileName,
        a.originalName,
        a.mimeType,
        a.sizeBytes,
        a.createdAt,
        u.fullName AS uploadedByName,
        NULL AS taskId,
        NULL AS taskTitle,
        p.id AS projectId,
        p.name AS projectName,
        p.clientName AS clientName
      FROM \`ProjectAttachment\` a
      INNER JOIN \`Project\` p ON p.id = a.projectId
      LEFT JOIN \`User\` u ON u.id = a.userId
      WHERE ${projectVis.sql}
    ) AS file_library
    WHERE 1=1
    ${mimeSql}
    ${folderSql}
    ${searchSql}
    ORDER BY createdAt DESC
    LIMIT ${limit}
  `;

  const params = [
    ...taskVis.params,
    ...projectVis.params,
    ...mimeParams,
    ...folderParams,
    ...searchParams,
  ];

  const rows = await query<RowDataPacket>(sql, params);

  const legacy = rows.map((row) => {
    const source: "task" | "project" = row.taskId != null ? "task" : "project";
    return mapRow(row, source);
  });

  let driveFiles: LibraryFile[] = [];
  if (isDriveEnabled()) {
    const driveRows = await googleDriveFiles.searchVisible(
      auth.session.sub,
      isAdmin,
      search ?? "",
      limit,
    );
    const projectIds = [
      ...new Set(driveRows.map((f) => f.projectId).filter((id): id is string => Boolean(id))),
    ];
    const projectNameById = new Map<string, string>();
    if (projectIds.length) {
      const placeholders = projectIds.map(() => "?").join(", ");
      const projectRows = await query<RowDataPacket>(
        `SELECT id, name FROM \`Project\` WHERE id IN (${placeholders})`,
        projectIds,
      );
      for (const row of projectRows) {
        projectNameById.set(String(row.id), String(row.name));
      }
    }

    const taskIds = [
      ...new Set(driveRows.map((f) => f.taskId).filter((id): id is string => Boolean(id))),
    ];
    const taskById = new Map<string, { title: string; projectId: string | null }>();
    if (taskIds.length) {
      const placeholders = taskIds.map(() => "?").join(", ");
      const taskRows = await query<RowDataPacket>(
        `SELECT id, title, projectId FROM \`Task\` WHERE id IN (${placeholders})`,
        taskIds,
      );
      for (const row of taskRows) {
        taskById.set(String(row.id), {
          title: String(row.title),
          projectId: row.projectId != null ? String(row.projectId) : null,
        });
      }
      const missingProjectIds = [...taskById.values()]
        .map((t) => t.projectId)
        .filter((id): id is string => Boolean(id) && !projectNameById.has(id as string));
      if (missingProjectIds.length) {
        const ph = missingProjectIds.map(() => "?").join(", ");
        const extra = await query<RowDataPacket>(`SELECT id, name FROM \`Project\` WHERE id IN (${ph})`, missingProjectIds);
        for (const row of extra) projectNameById.set(String(row.id), String(row.name));
      }
    }

    driveFiles = driveRows
      .filter((f) => !f.isFolder && !f.messageId)
      .filter((f) => {
        if (kind === "images") return f.mimeType.startsWith("image/");
        if (kind === "videos") return f.mimeType.startsWith("video/");
        if (kind === "docs") {
          return (
            f.mimeType.includes("pdf") ||
            f.mimeType.includes("document") ||
            f.mimeType.includes("sheet") ||
            f.mimeType.startsWith("text/")
          );
        }
        return true;
      })
      .map((f) => {
        const task = f.taskId ? taskById.get(f.taskId) : undefined;
        const projectId = f.projectId ?? task?.projectId ?? null;
        const projectName = projectId ? (projectNameById.get(projectId) ?? null) : "General";
        const mapped: LibraryFile = {
          id: f.id,
          source: f.taskId
            ? ("task" as const)
            : f.projectId
              ? ("project" as const)
              : ("library" as const),
          originalName: f.fileName,
          mimeType: f.mimeType,
          sizeBytes: f.fileSize,
          url: `/api/drive/files/${f.id}/download`,
          createdAt: f.createdAt.toISOString(),
          uploadedByName: f.fullName ?? null,
          taskId: f.taskId,
          taskTitle: task?.title ?? null,
          projectId,
          projectName,
          clientName: null,
        };
        if (isGeneralFolderFile(mapped)) {
          mapped.projectId = null;
          mapped.projectName = "General";
          if (!mapped.taskId) mapped.source = "library";
        }
        return mapped;
      })
      .filter((f) => {
        if (!folderId || folderId === "all") return true;
        if (folderId === "general") return isGeneralFolderFile(f);
        return f.projectId === folderId;
      });
  }

  const generalRows = await libraryAttachments.listVisible(auth.session.sub, isAdmin);
  const generalFiles: LibraryFile[] = generalRows
    .filter((f) => {
      if (kind === "images") return f.mimeType.startsWith("image/");
      if (kind === "videos") return f.mimeType.startsWith("video/");
      if (kind === "docs") {
        return (
          f.mimeType.includes("pdf") ||
          f.mimeType.includes("document") ||
          f.mimeType.includes("sheet") ||
          f.mimeType.startsWith("text/")
        );
      }
      return true;
    })
    .filter(() => !folderId || folderId === "all" || folderId === "general")
    .filter((f) => {
      if (!search) return true;
      return f.originalName.toLowerCase().includes(search.toLowerCase());
    })
    .map((f) => ({
      id: f.id,
      source: "library" as const,
      originalName: f.originalName,
      mimeType: f.mimeType,
      sizeBytes: f.sizeBytes,
      url: `/api/files/attachments/${f.fileName}`,
      createdAt: f.createdAt.toISOString(),
      uploadedByName: f.fullName ?? null,
      taskId: null,
      taskTitle: null,
      projectId: null,
      projectName: "General",
      clientName: null,
    }));

  let merged = [...driveFiles, ...legacy, ...generalFiles];
  if (opts.taskId) merged = merged.filter((f) => f.taskId === opts.taskId);
  else if (opts.looseOnly) merged = merged.filter((f) => !f.taskId);
  merged.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return merged.slice(0, limit);
}

export async function listLibraryFolders(
  auth: { session: { sub: string; role: string } },
): Promise<LibraryFolder[]> {
  const files = await listLibraryFiles(auth, { limit: 500 });
  const byFolder = new Map<string, LibraryFolder>();

  byFolder.set("general", {
    id: "general",
    name: "General",
    clientName: null,
    fileCount: 0,
  });

  for (const f of files) {
    const id = isGeneralFolderFile(f) ? "general" : String(f.projectId);
    const name = id === "general" ? "General" : (f.projectName ?? "Untitled");
    const existing = byFolder.get(id);
    if (existing) {
      existing.fileCount += 1;
      if (!existing.clientName && f.clientName) existing.clientName = f.clientName;
    } else {
      byFolder.set(id, {
        id,
        name,
        clientName: f.clientName,
        fileCount: 1,
      });
    }
  }

  return [...byFolder.values()].sort((a, b) => {
    if (a.id === "general") return -1;
    if (b.id === "general") return 1;
    return b.fileCount - a.fileCount || a.name.localeCompare(b.name);
  });
}

/** Task folders (project → task) inside a project / General folder. */
export async function listLibraryTaskFolders(
  auth: { session: { sub: string; role: string } },
  folderId: string,
): Promise<LibraryFolder[]> {
  const files = await listLibraryFiles(auth, { folderId, limit: 500 });
  const byTask = new Map<string, LibraryFolder>();
  for (const f of files) {
    if (!f.taskId) continue;
    const existing = byTask.get(f.taskId);
    if (existing) existing.fileCount += 1;
    else {
      byTask.set(f.taskId, {
        id: f.taskId,
        name: f.taskTitle ?? "Untitled task",
        clientName: null,
        fileCount: 1,
      });
    }
  }
  return [...byTask.values()].sort((a, b) => a.name.localeCompare(b.name));
}
