import { Router } from "express";
import { db } from "@/lib/db.js";
import { logActivity } from "@/lib/activity.js";
import { ok, fail } from "@/lib/api.js";
import { requireRole } from "@/lib/guards.js";

export const employeesRouter = Router();

employeesRouter.get("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  const employees = await db.employee.findMany({
    include: { user: true },
    orderBy: { createdAt: "desc" },
  });
  return ok(res, employees);
});

employeesRouter.post("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.userId || !body.joiningDate) return fail(res, "userId and joiningDate are required");

    const employee = await db.employee.create({
      data: {
        userId: body.userId,
        phone: body.phone,
        department: body.department,
        designation: body.designation,
        joiningDate: new Date(body.joiningDate),
      },
    });
    await logActivity({
      userId: auth.session.sub,
      action: "added an employee profile",
      entityType: "EMPLOYEE",
      entityId: employee.id,
    });
    return ok(res, employee, 201);
  } catch {
    return fail(res, "Unable to create employee", 500);
  }
});

employeesRouter.patch("/", async (req, res) => {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;

  try {
    const body = req.body;
    if (!body.userId || typeof body.isActive !== "boolean") {
      return fail(res, "userId and isActive are required");
    }
    const updated = await db.user.update({
      where: { id: body.userId },
      data: { isActive: body.isActive },
      select: { id: true, email: true, fullName: true, role: true, isActive: true },
    });
    if (!updated) return fail(res, "Employee not found", 404);
    await logActivity({
      userId: auth.session.sub,
      action: `${body.isActive ? "unblocked" : "blocked"} ${updated.fullName}`,
      entityType: "EMPLOYEE",
      entityId: updated.id,
    });
    return ok(res, updated);
  } catch {
    return fail(res, "Unable to update employee status", 500);
  }
});
