import { Router } from "express";
import multer from "multer";
import { db } from "@/lib/db.js";
import { logActivity } from "@/lib/activity.js";
import { ok, fail } from "@/lib/api.js";
import { requireRole } from "@/lib/guards.js";
import { buildMonthlySeries } from "@/lib/finance-summary.js";
import { normalizePaidBy } from "@/lib/finance-partners.js";
import { parseBankStatementFile } from "@/lib/bank-statement.js";

export const financeRouter = Router();

const statementUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 12 * 1024 * 1024 },
});

financeRouter.get("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  const entries = await db.finance.findMany({ orderBy: { happenedAt: "desc" } });
  if (req.query.summary === "1") {
    return ok(res, {
      entries,
      monthlySeries: buildMonthlySeries(entries),
    });
  }
  return ok(res, entries);
});

financeRouter.post("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.type || !body.category || !body.amount || !body.happenedAt) {
      return fail(res, "type, category, amount and happenedAt are required");
    }

    const paidBy =
      body.type === "EXPENSE" ? await normalizePaidBy(body.paidBy) : "COMPANY";

    const entry = await db.finance.create({
      data: {
        type: body.type,
        category: body.category,
        amount: body.amount,
        note: body.note,
        paidBy,
        happenedAt: new Date(body.happenedAt),
        createdById: auth.session.sub,
      },
    });
    await logActivity({
      userId: auth.session.sub,
      action: `added ${String(body.type).toLowerCase()} entry "${String(body.category).slice(0, 60)}"`,
      entityType: "FINANCE",
      entityId: entry.id,
    });
    return ok(res, entry, 201);
  } catch {
    return fail(res, "Unable to create finance entry", 500);
  }
});

financeRouter.post("/parse-statement", statementUpload.single("file"), async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const file = req.file;
    if (!file?.buffer?.length) return fail(res, "Upload a PDF or CSV bank statement");
    const parsed = await parseBankStatementFile(file.buffer, file.originalname || "statement", file.mimetype);
    if (parsed.error && parsed.rows.length === 0) return fail(res, parsed.error);
    return ok(res, {
      rows: parsed.rows,
      skipped: parsed.skipped,
      warning: parsed.error || undefined,
      fileName: file.originalname || "statement",
    });
  } catch (error) {
    console.error("[finance] parse-statement failed", error);
    return fail(res, "Unable to parse bank statement", 500);
  }
});

financeRouter.post("/import", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const items = Array.isArray(req.body?.entries) ? req.body.entries : [];
    if (items.length === 0) return fail(res, "No entries to import");
    if (items.length > 500) return fail(res, "Import is limited to 500 rows at a time");

    const created = [];
    let failed = 0;
    for (const item of items) {
      const type = item.type === "INCOME" ? "INCOME" : item.type === "EXPENSE" ? "EXPENSE" : null;
      const category = String(item.category ?? "").trim();
      const amount = Number(item.amount);
      const happenedAt = String(item.happenedAt ?? "").trim();
      if (!type || !category || !Number.isFinite(amount) || amount <= 0 || !happenedAt) {
        failed++;
        continue;
      }
      try {
        const paidBy = type === "EXPENSE" ? await normalizePaidBy(item.paidBy) : "COMPANY";
        const entry = await db.finance.create({
          data: {
            type,
            category: category.slice(0, 191),
            amount,
            note: item.note ? String(item.note).slice(0, 1000) : undefined,
            paidBy,
            happenedAt: new Date(happenedAt),
            createdById: auth.session.sub,
          },
        });
        created.push(entry);
      } catch {
        failed++;
      }
    }

    if (created.length > 0) {
      await logActivity({
        userId: auth.session.sub,
        action: `imported ${created.length} finance ${created.length === 1 ? "entry" : "entries"}`,
        entityType: "FINANCE",
      });
    }
    return ok(res, { created: created.length, failed, entries: created }, 201);
  } catch {
    return fail(res, "Unable to import finance entries", 500);
  }
});

financeRouter.get("/partners", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  const { listFinancePartners } = await import("@/lib/finance-partners.js");
  return ok(res, await listFinancePartners());
});

financeRouter.patch("/partners", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  try {
    const items = Array.isArray(req.body?.partners) ? req.body.partners : [];
    const saved = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const row = await db.partner.upsert({
        id: item.id,
        name: item.label ?? item.name,
        sortOrder: i,
        active: item.active !== false,
      });
      if (row) saved.push({ id: row.id, label: row.name });
    }
    const { invalidatePartnerCache } = await import("@/lib/finance-partners.js");
    invalidatePartnerCache();
    await logActivity({
      userId: auth.session.sub,
      action: "updated finance partners",
      entityType: "FINANCE",
    });
    return ok(res, saved);
  } catch {
    return fail(res, "Unable to update partners", 500);
  }
});

financeRouter.patch("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.id) return fail(res, "Finance id is required");
    const updated = await db.finance.update({
      where: { id: body.id },
      data: {
        ...(body.type ? { type: body.type } : {}),
        ...(body.category ? { category: body.category } : {}),
        ...(body.amount ? { amount: body.amount } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
        ...(body.paidBy != null ? { paidBy: await normalizePaidBy(body.paidBy) } : {}),
        ...(body.happenedAt ? { happenedAt: new Date(body.happenedAt) } : {}),
      },
    });
    await logActivity({
      userId: auth.session.sub,
      action: "updated a finance entry",
      entityType: "FINANCE",
      entityId: String(body.id),
    });
    return ok(res, updated);
  } catch {
    return fail(res, "Unable to update finance entry", 500);
  }
});
