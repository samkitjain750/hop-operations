import { readFile } from "node:fs/promises";
import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { logActivity } from "@/lib/activity.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { listLibraryFiles, listLibraryFolders, listLibraryTaskFolders, type FileKind } from "@/lib/files/library.js";
import { saveLocalLibraryAttachment, LIBRARY_UPLOAD_DIR } from "@/lib/files/local-attachments.js";
import { libraryAttachments } from "@/lib/db/libraryAttachments.js";
import { isDriveUploadReady } from "@/lib/drive/config.js";
import { storeFileOnDrive, toAttachmentShape } from "@/lib/drive/upload.js";
import { ensureGeneralDriveFolder } from "@/lib/drive/provision.js";

export const filesRouter = Router();

const KINDS = new Set<FileKind>(["all", "images", "videos", "docs"]);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024 } });

filesRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const rawKind = String(req.query.type ?? "all").toLowerCase();
  const kind: FileKind = KINDS.has(rawKind as FileKind) ? (rawKind as FileKind) : "all";
  const folderId = req.query.folder != null ? String(req.query.folder) : undefined;
  const search = req.query.q != null ? String(req.query.q) : undefined;
  const taskId = req.query.task != null ? String(req.query.task) : undefined;
  const looseOnly = req.query.view === "folder";

  const [folders, files, taskFolders] = await Promise.all([
    listLibraryFolders(auth),
    listLibraryFiles(auth, { kind, folderId, search, taskId, looseOnly }),
    folderId && !taskId ? listLibraryTaskFolders(auth, folderId) : Promise.resolve([]),
  ]);

  return ok(res, { folders, taskFolders, files, total: files.length });
});

/** General library upload (no task/project required). */
filesRouter.post("/", upload.single("file"), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  if (!req.file) return fail(res, "No file uploaded");

  try {
    if (isDriveUploadReady()) {
      const record = await storeFileOnDrive({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype || "application/octet-stream",
        uploadedBy: auth.session.sub,
        parentFolderId: await ensureGeneralDriveFolder(),
      });
      await logActivity({
        userId: auth.session.sub,
        action: `uploaded file "${req.file.originalname.slice(0, 80)}"`,
        entityType: "FILE",
      });
      return ok(res, { ...toAttachmentShape(record), storage: "drive" as const });
    }

    const saved = await saveLocalLibraryAttachment({
      userId: auth.session.sub,
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      mimeType: req.file.mimetype || "application/octet-stream",
    });
    if (!saved) return fail(res, "Could not save file");
    await logActivity({
      userId: auth.session.sub,
      action: `uploaded file "${saved.originalName.slice(0, 80)}"`,
      entityType: "FILE",
      entityId: saved.id,
    });
    return ok(res, {
      id: saved.id,
      fileName: saved.fileName,
      originalName: saved.originalName,
      mimeType: saved.mimeType,
      sizeBytes: saved.sizeBytes,
      url: `/api/files/attachments/${saved.fileName}`,
      storage: "local" as const,
    });
  } catch (error) {
    return fail(res, error instanceof Error ? error.message : "Upload failed", 502);
  }
});

filesRouter.get("/attachments/:filename", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const fileName = path.basename(String(req.params.filename));
  const row = await libraryAttachments.findByFileName(fileName);
  if (!row) return fail(res, "Not found", 404);
  if (auth.session.role !== "ADMIN" && row.userId !== auth.session.sub) {
    return fail(res, "Forbidden", 403);
  }

  try {
    const buffer = await readFile(path.join(LIBRARY_UPLOAD_DIR, fileName));
    res.setHeader("Content-Type", row.mimeType || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(row.originalName)}"`);
    return res.send(buffer);
  } catch {
    return fail(res, "File missing", 404);
  }
});
