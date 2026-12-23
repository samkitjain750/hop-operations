import { mkdir, unlink, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Router } from "express";
import multer from "multer";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth } from "@/lib/guards.js";
import { getAvatarUrl } from "@/lib/avatar.js";
import { uploadDirs } from "@/lib/paths.js";

const PROFILE_UPLOAD_DIR = uploadDirs.profile;

const upload = multer({ storage: multer.memoryStorage() });

function getContentType(filename: string) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  return "application/octet-stream";
}

export const profileRouter = Router();

profileRouter.get("/", async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const user = await db.user.findUnique({
    where: { id: auth.session.sub },
    include: { employee: true },
  });
  if (!user) return fail(res, "User not found", 404);

  return ok(res, {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    avatarUrl: getAvatarUrl(user.avatarPath),
    employee: user.employee
      ? {
          phone: user.employee.phone,
          department: user.employee.department,
          designation: user.employee.designation,
        }
      : null,
  });
});

profileRouter.patch("/", upload.single("avatar"), async (req, res) => {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const fullName = String(req.body.fullName ?? "").trim();
    const email = String(req.body.email ?? "").trim().toLowerCase();
    const phone = String(req.body.phone ?? "").trim() || null;
    const department = String(req.body.department ?? "").trim() || null;
    const designation = String(req.body.designation ?? "").trim() || null;
    const avatarFile = req.file;

    if (!fullName || !email) return fail(res, "fullName and email are required");

    const existing = await db.user.findUnique({
      where: { id: auth.session.sub },
    });
    const existingEmployee = await db.employee.findUnique({ where: { userId: auth.session.sub } });
    if (!existing) return fail(res, "User not found", 404);

    let nextAvatarPath: string | undefined;
    if (avatarFile && avatarFile.size > 0) {
      const extFromType = avatarFile.mimetype.startsWith("image/") ? avatarFile.mimetype.replace("image/", "") : "bin";
      const extension = extFromType === "jpeg" ? "jpg" : extFromType;
      const filename = `${auth.session.sub}-${randomUUID()}.${extension}`;
      const targetPath = path.join(PROFILE_UPLOAD_DIR, filename);
      await mkdir(PROFILE_UPLOAD_DIR, { recursive: true });
      await writeFile(targetPath, avatarFile.buffer);
      nextAvatarPath = filename;

      if (existing.avatarPath) {
        const previousPath = path.join(PROFILE_UPLOAD_DIR, existing.avatarPath);
        await unlink(previousPath).catch(() => undefined);
      }
    }

    await db.user.update({
      where: { id: auth.session.sub },
      data: {
        fullName,
        email,
        ...(nextAvatarPath ? { avatarPath: nextAvatarPath } : {}),
      },
    });

    if (existingEmployee) {
      await db.employee.update({
        where: { userId: auth.session.sub },
        data: { phone, department, designation },
      });
    }

    const user = await db.user.findUnique({
      where: { id: auth.session.sub },
      include: { employee: true },
    });
    if (!user) return fail(res, "User not found", 404);

    return ok(res, {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      avatarUrl: getAvatarUrl(user.avatarPath ?? null),
      employee: user.employee
        ? {
            phone,
            department,
            designation,
          }
        : null,
    });
  } catch {
    return fail(res, "Unable to update profile", 500);
  }
});

profileRouter.get("/avatar/:filename", async (req, res) => {
  const safeFilename = path.basename(req.params.filename);
  const filePath = path.join(PROFILE_UPLOAD_DIR, safeFilename);

  try {
    const buffer = await readFile(filePath);
    res.setHeader("Content-Type", getContentType(safeFilename));
    res.setHeader("Cache-Control", "public, max-age=300");
    return res.send(buffer);
  } catch {
    return res.status(404).send("Not found");
  }
});
