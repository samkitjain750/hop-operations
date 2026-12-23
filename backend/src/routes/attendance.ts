import { Router, type Request, type Response } from "express";
import { db } from "@/lib/db.js";
import { ok, fail } from "@/lib/api.js";
import { requireAuth, requireRole } from "@/lib/guards.js";
import {
  applySundayHolidays,
  computeMonthAttendanceStats,
  formatDayKey as formatAttendanceDayKey,
} from "@/lib/attendance/calendar.js";
import {
  effectiveSessionEnd,
  ensureAttendanceAutoClosed,
} from "@/lib/attendance/auto-close.js";

const LATE_THRESHOLD_MINUTES = 11 * 60 + 15;

function isLateCheckIn(date: Date) {
  return date.getHours() * 60 + date.getMinutes() >= LATE_THRESHOLD_MINUTES;
}

type AttendanceAction = "CHECK_IN" | "CHECK_OUT" | "START_BREAK" | "END_BREAK" | "MARK_ABSENT";

function getMonthRange(month?: string | null) {
  if (!month) return null;
  const start = new Date(`${month}-01T00:00:00.000Z`);
  const end = new Date(start.getUTCFullYear(), start.getUTCMonth() + 1, 1);
  return { start, end };
}

function getDayBounds(input: Date) {
  const start = new Date(input);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function durationMinutes(start?: Date | null, end?: Date | null) {
  if (!start || !end || end < start) return 0;
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
}

function resolveBreakMinutes(
  breakStartAt?: Date | null,
  breakEndAt?: Date | null,
  referenceEnd?: Date | null
) {
  if (!breakStartAt) return 0;
  const resolvedEnd = breakEndAt ?? referenceEnd ?? null;
  return durationMinutes(breakStartAt, resolvedEnd);
}

const formatDayKey = formatAttendanceDayKey;

const CALENDAR_STATUS_RANK: Record<string, number> = {
  PRESENT: 5,
  LATE: 4,
  ON_BREAK: 3,
  ABSENT: 2,
  HOLIDAY: 1,
};

function pickCalendarStatus(current: string | undefined, next: string) {
  if (!current) return next;
  return (CALENDAR_STATUS_RANK[next] ?? 0) >= (CALENDAR_STATUS_RANK[current] ?? 0) ? next : current;
}

async function handleGet(req: Request, res: Response) {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  const now = new Date();
  const month = req.query.month ? String(req.query.month) : null;
  const userId = req.query.userId ? String(req.query.userId) : null;
  const search = String(req.query.search ?? "").trim().toLowerCase();
  const statusFilter = req.query.status ? String(req.query.status) : null;
  const dateFrom = req.query.dateFrom ? String(req.query.dateFrom) : null;
  const dateTo = req.query.dateTo ? String(req.query.dateTo) : null;
  const allHistory = String(req.query.allHistory ?? "") === "1";
  const sortBy = String(req.query.sortBy ?? "latest");
  const page = Math.max(1, Number(req.query.page ?? 1));
  const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 10)));
  const monthRange = getMonthRange(month);
  const monthStart = monthRange?.start ?? new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = monthRange?.end ?? new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const from = dateFrom ? new Date(`${dateFrom}T00:00:00.000Z`) : allHistory ? new Date(0) : monthStart;
  const to = dateTo
    ? new Date(`${dateTo}T23:59:59.999Z`)
    : allHistory
      ? new Date(now.getTime() + 24 * 60 * 60 * 1000)
      : monthEnd;
  const { start: todayStart, end: todayEnd } = getDayBounds(now);

  const where =
    auth.session.role === "ADMIN"
      ? {
          ...(userId ? { employee: { userId } } : {}),
          checkInAt: { gte: from, lt: to },
          ...(statusFilter && statusFilter !== "ALL" ? { status: statusFilter } : {}),
          ...(search
            ? {
                OR: [
                  { employee: { user: { fullName: { contains: search } } } },
                  { employee: { user: { email: { contains: search } } } },
                  { location: { contains: search } },
                ],
              }
            : {}),
        }
      : {
          employee: { userId: auth.session.sub },
          checkInAt: { gte: from, lt: to },
          ...(statusFilter && statusFilter !== "ALL" ? { status: statusFilter } : {}),
        };

  const allRows = await db.attendance.findMany({
    where,
    include: {
      employee: {
        include: {
          user: { select: { id: true, fullName: true, email: true } },
        },
      },
    },
    orderBy: sortBy === "oldest" ? { checkInAt: "asc" } : { checkInAt: "desc" },
  });

  const sortedRows =
    sortBy === "hours_desc"
      ? [...allRows].sort((a, b) => (b.totalMinutes ?? 0) - (a.totalMinutes ?? 0))
      : sortBy === "hours_asc"
        ? [...allRows].sort((a, b) => (a.totalMinutes ?? 0) - (b.totalMinutes ?? 0))
        : allRows;
  const totalRecords = sortedRows.length;
  const paginatedRows = sortedRows.slice((page - 1) * limit, page * limit);

  const summary = allRows.reduce(
    (acc, row) => {
      const sessionEnd = effectiveSessionEnd(row.checkInAt, row.checkOutAt, now);
      const breakMinutes = resolveBreakMinutes(row.breakStartAt, row.breakEndAt, sessionEnd);
      const minutes =
        row.totalMinutes ??
        Math.max(0, durationMinutes(row.checkInAt, sessionEnd) - breakMinutes);
      acc.totalMinutes += minutes;
      acc.totalBreakMinutes += breakMinutes;
      acc.overtimeHours += row.overtimeHours ?? 0;
      acc.days += 1;
      if (row.status === "LATE") acc.lateArrivals += 1;
      return acc;
    },
    { totalMinutes: 0, totalBreakMinutes: 0, overtimeHours: 0, days: 0, lateArrivals: 0 }
  );

  const presentToday = await db.attendance.count({
    where: {
      ...(auth.session.role === "ADMIN" ? (userId ? { employee: { userId } } : {}) : { employee: { userId: auth.session.sub } }),
      checkInAt: { gte: todayStart, lt: todayEnd },
      status: { in: ["PRESENT", "LATE", "ON_BREAK"] },
    },
  });

  const [todayRows, openRows] = await Promise.all([
    db.attendance.findMany({
      where: {
        ...(auth.session.role === "ADMIN" ? {} : { employee: { userId: auth.session.sub } }),
        checkInAt: { gte: todayStart, lt: todayEnd },
      },
      include: {
        employee: {
          include: {
            user: { select: { id: true, fullName: true } },
          },
        },
      },
      orderBy: { checkInAt: "desc" },
    }),
    db.attendance.findMany({
      where: {
        ...(auth.session.role === "ADMIN" ? {} : { employee: { userId: auth.session.sub } }),
        checkOutAt: null,
      },
      include: {
        employee: {
          include: {
            user: { select: { id: true, fullName: true } },
          },
        },
      },
      orderBy: { checkInAt: "desc" },
    }),
  ]);

  const seen = new Set<string>();
  const liveEmployees = [...openRows, ...todayRows]
    .filter((row) => {
      if (row.checkOutAt) return false;
      if (row.status === "ABSENT") return false;
      if (seen.has(row.employeeId)) return false;
      seen.add(row.employeeId);
      return true;
    })
    .map((row) => ({
      id: row.employee?.user?.id ?? "",
      fullName: row.employee?.user?.fullName ?? "",
      status: row.status,
      activeSince: row.checkInAt,
      workDurationMinutes:
        row.totalMinutes ??
        durationMinutes(row.checkInAt, effectiveSessionEnd(row.checkInAt, row.checkOutAt, now)),
    }));

  const liveStatus = {
    online: liveEmployees.filter((e) => e.status === "PRESENT" || e.status === "LATE").length,
    onBreak: liveEmployees.filter((e) => e.status === "ON_BREAK").length,
    offline: Math.max(0, (auth.session.role === "ADMIN" ? await db.employee.count() : 1) - liveEmployees.length),
    employees: liveEmployees,
  };

  const history = paginatedRows.map((row) => {
    const sessionEnd = effectiveSessionEnd(row.checkInAt, row.checkOutAt, now);
    const breakMinutes = resolveBreakMinutes(row.breakStartAt, row.breakEndAt, sessionEnd);
    const computedMinutes =
      row.totalMinutes ??
      Math.max(0, durationMinutes(row.checkInAt, sessionEnd) - breakMinutes);

    return {
      ...row,
      totalMinutes: computedMinutes,
      breakMinutes,
      totalHours: Number((computedMinutes / 60).toFixed(2)),
    };
  });

  const dailyMap = new Map<string, { present: number; hours: number }>();
  for (const row of allRows) {
    const key = formatDayKey(row.checkInAt);
    const current = dailyMap.get(key) ?? { present: 0, hours: 0 };
    current.present += 1;
    current.hours += (row.totalMinutes ?? 0) / 60;
    dailyMap.set(key, current);
  }
  const weeklyAttendance = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-7)
    .map(([date, data]) => ({
      date,
      present: data.present,
      hours: Number(data.hours.toFixed(1)),
    }));

  const monthlyHoursMap = new Map<string, number>();
  for (const row of allRows) {
    const key = `${row.checkInAt.getFullYear()}-${String(row.checkInAt.getMonth() + 1).padStart(2, "0")}`;
    monthlyHoursMap.set(key, (monthlyHoursMap.get(key) ?? 0) + (row.totalMinutes ?? 0) / 60);
  }
  const monthlyHours = Array.from(monthlyHoursMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-6)
    .map(([monthKey, hours]) => ({ month: monthKey, hours: Number(hours.toFixed(1)) }));

  const activityFeed = allRows.slice(0, 15).map((row) => ({
    id: row.id,
    employeeName: row.employee?.user?.fullName ?? "Unknown",
    timestamp: row.updatedAt,
    type: row.checkOutAt ? "CHECK_OUT" : row.status === "ON_BREAK" ? "START_BREAK" : "CHECK_IN",
    status: row.status,
  }));

  const monthRows = await db.attendance.findMany({
    where: {
      ...(auth.session.role === "ADMIN"
        ? userId
          ? { employee: { userId } }
          : {}
        : { employee: { userId: auth.session.sub } }),
      checkInAt: { gte: monthStart, lt: monthEnd },
    },
  });
  const calendarByDay = new Map<string, string>();
  for (const row of monthRows) {
    const day = formatDayKey(row.checkInAt);
    calendarByDay.set(day, pickCalendarStatus(calendarByDay.get(day), row.status));
  }
  applySundayHolidays(calendarByDay, monthStart, monthEnd);
  const calendar = Array.from(calendarByDay.entries()).map(([day, status]) => ({ day, status }));

  const monthMinutes = monthRows.reduce((acc, row) => {
    const sessionEnd = effectiveSessionEnd(row.checkInAt, row.checkOutAt, now);
    const breakMinutes = resolveBreakMinutes(row.breakStartAt, row.breakEndAt, sessionEnd);
    const minutes =
      row.totalMinutes ??
      Math.max(0, durationMinutes(row.checkInAt, sessionEnd) - breakMinutes);
    return acc + minutes;
  }, 0);

  const monthStats = computeMonthAttendanceStats(calendarByDay, now);

  return ok(res, {
    summary: {
      totalWorkingDays: summary.days,
      totalHoursThisMonth: Number((monthMinutes / 60).toFixed(2)),
      presentToday,
      lateArrivals: summary.lateArrivals,
      avgWorkHours: summary.days ? Number((summary.totalMinutes / 60 / summary.days).toFixed(2)) : 0,
      overtimeHours: Number(summary.overtimeHours.toFixed(2)),
      breakHours: Number((summary.totalBreakMinutes / 60).toFixed(2)),
      monthStats,
    },
    pagination: {
      page,
      limit,
      totalRecords,
      totalPages: Math.max(1, Math.ceil(totalRecords / limit)),
    },
    records: history,
    liveStatus,
    analytics: {
      weeklyAttendance,
      monthlyHours,
      productivity: weeklyAttendance.map((entry) => ({
        date: entry.date,
        productivity: Number(Math.min(100, (entry.hours / 8) * 100).toFixed(1)),
      })),
      attendancePercentage: weeklyAttendance.map((entry) => ({
        date: entry.date,
        percentage: Number(Math.min(100, entry.present * 10).toFixed(1)),
      })),
    },
    calendar,
    activityFeed,
  });
}

async function handlePost(req: Request, res: Response) {
  const auth = await requireAuth(req, res);
  if (!auth) return;

  try {
    const body = req.body;
    const rawAction = body.action == null || body.action === "" ? "CHECK_IN" : String(body.action);
    const allowedActions: AttendanceAction[] = [
      "CHECK_IN",
      "CHECK_OUT",
      "START_BREAK",
      "END_BREAK",
      "MARK_ABSENT",
    ];
    if (!allowedActions.includes(rawAction as AttendanceAction)) {
      return fail(res, "Invalid attendance action", 400);
    }
    const action = rawAction as AttendanceAction;
    const now = new Date();
    await ensureAttendanceAutoClosed(now);
    const checkInAt = body.checkInAt ? new Date(body.checkInAt) : now;
    const checkOutAt = body.checkOutAt ? new Date(body.checkOutAt) : null;
    const location = body.location ? String(body.location).trim() : null;
    const notes = body.notes ? String(body.notes).trim() : null;

    const targetUserId = auth.session.role === "ADMIN" && body.userId ? body.userId : auth.session.sub;
    const employee = await db.employee.findUnique({ where: { userId: targetUserId } });
    if (!employee) return fail(res, "Employee profile not found", 404);

    const { start: todayStart, end: todayEnd } = getDayBounds(now);
    const todayLatest = await db.attendance.findFirst({
      where: {
        employeeId: employee.id,
        checkInAt: { gte: todayStart, lt: todayEnd },
      },
      orderBy: { checkInAt: "desc" },
    });
    // Overnight sessions (e.g. 11pm → 3am) may have started on the previous calendar day.
    const openSession = await db.attendance.findFirst({
      where: {
        employeeId: employee.id,
        checkOutAt: null,
      },
      orderBy: { checkInAt: "desc" },
    });
    const activeSession = openSession ?? todayLatest;

    if (action !== "CHECK_IN" && action !== "MARK_ABSENT" && !activeSession) {
      return fail(res, "No active attendance record found", 404);
    }

    if (action === "MARK_ABSENT") {
      if (todayLatest) return fail(res, "Attendance already recorded for today", 400);
      const created = await db.attendance.create({
        data: {
          employeeId: employee.id,
          checkInAt: now,
          checkOutAt: now,
          status: "ABSENT",
          totalMinutes: 0,
          location,
          notes,
        },
      });
      await db.activityLog.create({
        data: {
          userId: auth.session.sub,
          action: "marked absent",
          entityType: "ATTENDANCE",
          entityId: created.id,
        },
      });
      return ok(res, created, 201);
    }

    if (action === "CHECK_IN") {
      if (todayLatest && !todayLatest.checkOutAt) return fail(res, "Already checked in for today");
      if (openSession) return fail(res, "Already checked in — check out first");
      if (todayLatest?.status === "ABSENT") return fail(res, "Already marked absent for today");
      const status = isLateCheckIn(checkInAt) ? "LATE" : "PRESENT";
      const created = await db.attendance.create({
        data: {
          employeeId: employee.id,
          checkInAt,
          status,
          location,
          notes,
        },
      });
      await db.activityLog.create({
        data: {
          userId: auth.session.sub,
          action: "checked in",
          entityType: "ATTENDANCE",
          entityId: created.id,
        },
      });
      return ok(res, created, 201);
    }

    if (!activeSession || activeSession.checkOutAt) {
      return fail(res, "No open attendance session", 404);
    }

    if (action === "START_BREAK") {
      const updated = await db.attendance.update({
        where: { id: activeSession.id },
        data: {
          breakStartAt: now,
          status: "ON_BREAK",
          ...(notes ? { notes } : {}),
        },
      });
      await db.activityLog.create({
        data: {
          userId: auth.session.sub,
          action: "started a break",
          entityType: "ATTENDANCE",
          entityId: updated.id,
        },
      });
      return ok(res, updated);
    }

    if (action === "END_BREAK") {
      const restoredStatus = isLateCheckIn(activeSession.checkInAt) ? "LATE" : "PRESENT";
      const updated = await db.attendance.update({
        where: { id: activeSession.id },
        data: {
          breakEndAt: now,
          status: restoredStatus,
        },
      });
      await db.activityLog.create({
        data: {
          userId: auth.session.sub,
          action: "ended a break",
          entityType: "ATTENDANCE",
          entityId: updated.id,
        },
      });
      return ok(res, updated);
    }

    const resolvedCheckOutAt = checkOutAt ?? now;
    const breakMinutes = resolveBreakMinutes(activeSession.breakStartAt, activeSession.breakEndAt, resolvedCheckOutAt);
    const totalMinutes =
      resolvedCheckOutAt >= activeSession.checkInAt
        ? Math.max(0, Math.round((resolvedCheckOutAt.getTime() - activeSession.checkInAt.getTime()) / 60000) - breakMinutes)
        : null;
    const overtimeHours = totalMinutes ? Math.max(0, totalMinutes / 60 - 8) : 0;

    const updated = await db.attendance.update({
      where: { id: activeSession.id },
      data: {
        checkOutAt: resolvedCheckOutAt,
        totalMinutes,
        overtimeHours,
        status: isLateCheckIn(activeSession.checkInAt) ? "LATE" : "PRESENT",
        ...(location ? { location } : {}),
        ...(notes ? { notes } : {}),
      },
    });
    await db.activityLog.create({
      data: {
        userId: auth.session.sub,
        action: "checked out",
        entityType: "ATTENDANCE",
        entityId: updated.id,
      },
    });
    return ok(res, updated);
  } catch {
    return fail(res, "Unable to add attendance", 500);
  }
}

async function handlePatch(req: Request, res: Response) {
  const auth = await requireRole(req, res, ["ADMIN"]);
  if (!auth) return;
  try {
    const body = req.body;
    if (!body.id) return fail(res, "Attendance id is required");
    const checkInAt = body.checkInAt ? new Date(body.checkInAt) : undefined;
    const checkOutAt = body.checkOutAt ? new Date(body.checkOutAt) : undefined;
    const breakStartAt = body.breakStartAt ? new Date(body.breakStartAt) : undefined;
    const breakEndAt = body.breakEndAt ? new Date(body.breakEndAt) : undefined;
    const totalMinutes =
      checkInAt && checkOutAt && checkOutAt >= checkInAt ? Math.round((checkOutAt.getTime() - checkInAt.getTime()) / 60000) : undefined;
    const overtimeHours = totalMinutes !== undefined ? Math.max(0, totalMinutes / 60 - 8) : undefined;

    const updated = await db.attendance.update({
      where: { id: body.id },
      data: {
        ...(checkInAt ? { checkInAt } : {}),
        ...(checkOutAt ? { checkOutAt } : {}),
        ...(breakStartAt ? { breakStartAt } : {}),
        ...(breakEndAt ? { breakEndAt } : {}),
        ...(totalMinutes !== undefined ? { totalMinutes } : {}),
        ...(overtimeHours !== undefined ? { overtimeHours } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.location !== undefined ? { location: body.location } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });
    return ok(res, updated);
  } catch {
    return fail(res, "Unable to update attendance", 500);
  }
}

export const attendanceRouter = Router();
attendanceRouter.get("/", handleGet);
attendanceRouter.post("/", handlePost);
attendanceRouter.patch("/", handlePatch);
