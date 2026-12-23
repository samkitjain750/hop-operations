import { Router, type Request, type Response } from "express";
import type { RowDataPacket } from "mysql2";
import { ok, fail } from "@/lib/api.js";
import { requireAuth, requireRole } from "@/lib/guards.js";
import { db } from "@/lib/db.js";
import { query } from "@/lib/db/connection.js";
import { mapActivityLog } from "@/lib/db/rows.js";

const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 100;
/** Marker rows written by the demo seed; they are not real activity. */
const SEED_MARKER_ACTION = "hop-demo-seed";

function parseLimit(raw: unknown) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMIT;
  return Math.min(Math.floor(n), MAX_LIMIT);
}

function parseDate(raw: unknown) {
  if (typeof raw !== "string" || !raw) return null;
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? null : d;
}

function encodeCursor(createdAt: Date, id: string) {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");
}

function decodeCursor(raw: unknown) {
  if (typeof raw !== "string" || !raw) return null;
  try {
    const [iso, id] = Buffer.from(raw, "base64url").toString("utf8").split("|");
    const createdAt = new Date(iso);
    if (!id || Number.isNaN(createdAt.getTime())) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

/**
 * Admin-only, newest first, cursor paged.
 * Query: search, userId, type, from, to (ISO timestamps), limit, before (cursor from a previous page).
 */
async function handleGet(req: Request, res: Response) {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  const search = String(req.query.search ?? "").trim();
  const userId = req.query.userId ? String(req.query.userId) : null;
  const type = req.query.type ? String(req.query.type) : null;
  const from = parseDate(req.query.from);
  const to = parseDate(req.query.to);
  const cursor = decodeCursor(req.query.before);
  const limit = parseLimit(req.query.limit);

  const clauses: string[] = ["al.action <> ?"];
  const params: unknown[] = [SEED_MARKER_ACTION];

  if (userId) {
    clauses.push("al.userId = ?");
    params.push(userId);
  }
  if (type && type !== "ALL") {
    clauses.push("al.entityType = ?");
    params.push(type);
  }
  if (from) {
    clauses.push("al.createdAt >= ?");
    params.push(from);
  }
  if (to) {
    clauses.push("al.createdAt < ?");
    params.push(to);
  }
  if (search) {
    const like = `%${search}%`;
    clauses.push("(al.action LIKE ? OR al.entityType LIKE ? OR al.entityId LIKE ? OR u.fullName LIKE ?)");
    params.push(like, like, like, like);
  }
  if (cursor) {
    clauses.push("(al.createdAt < ? OR (al.createdAt = ? AND al.id < ?))");
    params.push(cursor.createdAt, cursor.createdAt, cursor.id);
  }

  const rows = await query<RowDataPacket>(
    `SELECT al.*, u.id AS u_id, u.fullName AS u_fullName, u.email AS u_email
     FROM \`ActivityLog\` al
     LEFT JOIN \`User\` u ON u.id = al.userId
     WHERE ${clauses.join(" AND ")}
     ORDER BY al.createdAt DESC, al.id DESC
     LIMIT ${limit + 1}`,
    params,
  );

  const page = rows.slice(0, limit);
  const items = page.map((row) =>
    mapActivityLog(
      row,
      row.u_id ? ({ id: row.u_id, fullName: row.u_fullName, email: row.u_email } as RowDataPacket) : null,
    ),
  );
  const last = items[items.length - 1];
  const nextCursor = rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null;

  return ok(res, { items, nextCursor });
}

async function handlePost(req: Request, res: Response) {
  const auth = await requireAuth(req, res);
  if (!auth) return;
  try {
    const body = req.body;
    const log = await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: body.action,
        entityType: body.entityType,
        entityId: body.entityId,
        metadata: body.metadata,
      },
    });
    return ok(res, log, 201);
  } catch {
    return fail(res, "Unable to create activity log", 500);
  }
}

export const activityLogsRouter = Router();
activityLogsRouter.get("/", handleGet);
activityLogsRouter.post("/", handlePost);
