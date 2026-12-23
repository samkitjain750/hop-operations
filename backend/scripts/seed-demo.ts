/**
 * Seeds rich demo data for design previews / screenshots.
 * Safe to re-run: removes prior @hop.demo users and demo-tagged entities first.
 */
import "./load-env.js";
import { ensureDatabase } from "./ensure-database.js";
import { createId, execute, getPool, query, queryOne } from "../src/lib/db/connection.js";
import { hashPassword } from "../src/lib/auth/password.js";

const DEMO_MARKER = "hop-demo-seed";
const DEMO_PASSWORD = "demo123456";

type DemoUser = { id: string; email: string; fullName: string; role: "ADMIN" | "EMPLOYEE"; dept: string; designation: string };

const DEMO_USERS: Omit<DemoUser, "id">[] = [
  { email: "priya.sharma@hop.demo", fullName: "Priya Sharma", role: "EMPLOYEE", dept: "Design", designation: "Senior Designer" },
  { email: "arjun.patel@hop.demo", fullName: "Arjun Patel", role: "EMPLOYEE", dept: "Engineering", designation: "Full Stack Developer" },
  { email: "neha.gupta@hop.demo", fullName: "Neha Gupta", role: "EMPLOYEE", dept: "Marketing", designation: "Growth Lead" },
  { email: "rahul.singh@hop.demo", fullName: "Rahul Singh", role: "EMPLOYEE", dept: "Operations", designation: "Project Coordinator" },
  { email: "ananya.iyer@hop.demo", fullName: "Ananya Iyer", role: "EMPLOYEE", dept: "Finance", designation: "Analyst" },
];

async function clearDemoData() {
  const demoUsers = await query<{ id: string }>("SELECT id FROM `User` WHERE email LIKE '%@hop.demo'");
  const demoIds = demoUsers.map((u) => u.id);
  if (!demoIds.length) return;

  const ph = demoIds.map(() => "?").join(",");
  await execute(`DELETE FROM \`Notification\` WHERE userId IN (${ph})`, demoIds);
  await execute(`DELETE FROM \`ChatMessage\` WHERE senderId IN (${ph}) OR recipientId IN (${ph})`, [...demoIds, ...demoIds]);
  await execute(`DELETE FROM \`Task\` WHERE createdById IN (${ph}) OR assigneeId IN (${ph})`, [...demoIds, ...demoIds]);
  await execute(`DELETE FROM \`Project\` WHERE name LIKE '[Demo]%'`);
  await execute(`DELETE FROM \`Finance\` WHERE note = ?`, [DEMO_MARKER]);
  await execute(`DELETE FROM \`ActivityLog\` WHERE action = ?`, [DEMO_MARKER]);
  await execute(`DELETE FROM \`LeaveRequest\` WHERE reason LIKE '[Demo]%'`);
  await execute(`DELETE FROM \`Employee\` WHERE userId IN (${ph})`, demoIds);
  await execute(`DELETE FROM \`User\` WHERE id IN (${ph})`, demoIds);
}

async function ensureAdmin(): Promise<string> {
  const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@hop.local").toLowerCase();
  const existing = await queryOne<{ id: string }>("SELECT id FROM `User` WHERE email = ? LIMIT 1", [email]);
  if (existing) return existing.id;

  if (!process.env.SEED_ADMIN_PASSWORD) throw new Error("Set SEED_ADMIN_PASSWORD in backend/.env before seeding.");
  const passwordHash = await hashPassword(process.env.SEED_ADMIN_PASSWORD ?? "");
  const userId = createId();
  const employeeId = createId();
  const now = new Date();
  await execute(
    "INSERT INTO `User` (id, email, passwordHash, fullName, role, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [userId, email, passwordHash, process.env.SEED_ADMIN_NAME ?? "Admin User", "ADMIN", now, now],
  );
  await execute(
    "INSERT INTO `Employee` (id, userId, department, designation, joiningDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [employeeId, userId, "Operations", "Administrator", now, now, now],
  );
  return userId;
}

async function main() {
  await ensureDatabase();
  await clearDemoData();

  const adminId = await ensureAdmin();
  const adminEmployee = await queryOne<{ id: string }>("SELECT id FROM `Employee` WHERE userId = ? LIMIT 1", [adminId]);
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const now = new Date();
  const createdUsers: DemoUser[] = [];

  for (const u of DEMO_USERS) {
    const userId = createId();
    const employeeId = createId();
    await execute(
      "INSERT INTO `User` (id, email, passwordHash, fullName, role, isActive, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
      [userId, u.email, passwordHash, u.fullName, u.role, now, now],
    );
    await execute(
      "INSERT INTO `Employee` (id, userId, phone, department, designation, joiningDate, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [employeeId, userId, "+91 98" + String(Math.floor(10000000 + Math.random() * 89999999)), u.dept, u.designation, now, now, now],
    );
    createdUsers.push({ ...u, id: userId });
  }

  const [priya, arjun, neha, rahul] = createdUsers;

  const projects = [
    {
      id: createId(),
      name: "[Demo] TechNova Rebrand",
      client: "TechNova Inc.",
      status: "ACTIVE",
      priority: "HIGH",
      progress: 62,
      budget: 185000,
    },
    {
      id: createId(),
      name: "[Demo] FlexBrand Social Campaign",
      client: "FlexBrand",
      status: "ACTIVE",
      priority: "MEDIUM",
      progress: 38,
      budget: 92000,
    },
    {
      id: createId(),
      name: "[Demo] UrbanTrend Launch",
      client: "UrbanTrend",
      status: "PLANNING",
      priority: "URGENT",
      progress: 12,
      budget: 240000,
    },
  ];

  const dueSoon = new Date();
  dueSoon.setDate(dueSoon.getDate() + 3);
  const dueOverdue = new Date();
  dueOverdue.setDate(dueOverdue.getDate() - 2);

  for (const p of projects) {
    const end = new Date();
    end.setDate(end.getDate() + 14 + Math.floor(Math.random() * 20));
    await execute(
      `INSERT INTO \`Project\` (id, name, description, clientName, clientEmail, startDate, endDate, progress, status, paymentStatus, budget, priority, tags, color, visibility, createdById, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'PARTIAL', ?, ?, ?, 'violet', 'TEAM', ?, ?, ?)`,
      [
        p.id,
        p.name,
        "Demo project for stakeholder preview.",
        p.client,
        `${p.client.toLowerCase().replace(/\s+/g, "")}@client.com`,
        now,
        end,
        p.progress,
        p.status,
        p.budget,
        p.priority,
        JSON.stringify(["branding", "campaign"]),
        adminId,
        now,
        now,
      ],
    );
    if (adminEmployee) {
      await execute(
        "INSERT INTO `ProjectMember` (id, projectId, employeeId, role, sortOrder, createdAt) VALUES (?, ?, ?, 'OWNER', 0, ?)",
        [createId(), p.id, adminEmployee.id, now],
      );
    }
    for (const u of createdUsers.slice(0, 3)) {
      const emp = await queryOne<{ id: string }>("SELECT id FROM `Employee` WHERE userId = ? LIMIT 1", [u.id]);
      if (!emp) continue;
      await execute(
        "INSERT IGNORE INTO `ProjectMember` (id, projectId, employeeId, role, sortOrder, createdAt) VALUES (?, ?, ?, 'CONTRIBUTOR', 1, ?)",
        [createId(), p.id, emp.id, now],
      );
    }
  }

  const taskDefs = [
    { title: "[Demo] Homepage hero redesign", status: "IN_PROGRESS", priority: "HIGH", assignee: priya.id, project: projects[0].id, due: dueSoon },
    { title: "[Demo] API integration sprint", status: "REVIEW", priority: "URGENT", assignee: arjun.id, project: projects[0].id, due: dueSoon },
    { title: "[Demo] Q2 content calendar", status: "TODO", priority: "MEDIUM", assignee: neha.id, project: projects[1].id, due: dueOverdue },
    { title: "[Demo] Client approval deck", status: "DONE", priority: "LOW", assignee: rahul.id, project: projects[1].id, due: dueOverdue },
    { title: "[Demo] Launch checklist", status: "IN_PROGRESS", priority: "HIGH", assignee: arjun.id, project: projects[2].id, due: dueSoon },
    { title: "[Demo] Weekly standup notes", status: "TODO", priority: "MEDIUM", assignee: priya.id, project: null, due: dueSoon },
  ];

  const taskIds: string[] = [];
  for (const t of taskDefs) {
    const taskId = createId();
    taskIds.push(taskId);
    await execute(
      `INSERT INTO \`Task\` (id, title, description, status, priority, timeTakenMinutes, dueDate, projectId, assigneeId, createdById, createdAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        taskId,
        t.title,
        "Seeded task for design demo.",
        t.status,
        t.priority,
        t.status === "DONE" ? 240 : 90,
        t.due,
        t.project,
        t.assignee,
        adminId,
        now,
        now,
      ],
    );
    await execute(
      "INSERT INTO `TaskSubtask` (id, taskId, title, isDone, timeTakenMinutes, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 0, ?, ?)",
      [createId(), taskId, "Review wireframes", t.status !== "TODO", 45, now, now],
    );
    await execute(
      "INSERT INTO `TaskSubtask` (id, taskId, title, isDone, timeTakenMinutes, sortOrder, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 1, ?, ?)",
      [createId(), taskId, "Ship to staging", t.status === "DONE", 30, now, now],
    );
  }

  if (adminEmployee) {
    for (let d = 0; d < 18; d++) {
      const day = new Date();
      day.setDate(day.getDate() - d);
      if (day.getDay() === 0) continue;
      const checkIn = new Date(day);
      checkIn.setHours(9, 15 + (d % 3) * 5, 0, 0);
      const checkOut = new Date(day);
      checkOut.setHours(18, 30, 0, 0);
      const mins = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000) - 45;
      await execute(
        `INSERT INTO \`Attendance\` (id, employeeId, checkInAt, checkOutAt, totalMinutes, status, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [createId(), adminEmployee.id, checkIn, checkOut, mins, d % 7 === 5 ? "REMOTE" : "PRESENT", now, now],
      );
    }
    for (const u of createdUsers.slice(0, 2)) {
      const emp = await queryOne<{ id: string }>("SELECT id FROM `Employee` WHERE userId = ? LIMIT 1", [u.id]);
      if (!emp) continue;
      const checkIn = new Date();
      checkIn.setHours(9, 30, 0, 0);
      await execute(
        `INSERT INTO \`Attendance\` (id, employeeId, checkInAt, status, createdAt, updatedAt) VALUES (?, ?, ?, 'PRESENT', ?, ?)`,
        [createId(), emp.id, checkIn, now, now],
      );
    }
  }

  const financeRows = [
    { type: "INCOME", category: "Client Retainer", amount: 125000 },
    { type: "INCOME", category: "Project Milestone", amount: 85000 },
    { type: "EXPENSE", category: "Software Licenses", amount: 12400 },
    { type: "EXPENSE", category: "Team Offsite", amount: 32000 },
    { type: "INCOME", category: "Consulting", amount: 45000 },
    { type: "EXPENSE", category: "Paid Ads", amount: 18750 },
  ];
  for (let i = 0; i < financeRows.length; i++) {
    const f = financeRows[i];
    const happened = new Date();
    happened.setDate(happened.getDate() - i * 5);
    await execute(
      "INSERT INTO `Finance` (id, type, category, amount, note, happenedAt, createdById, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [createId(), f.type, f.category, f.amount, DEMO_MARKER, happened, adminId, now],
    );
  }

  const notifs = [
    {
      title: "Task assigned",
      message: "Homepage hero redesign assigned to you",
      type: "INFO",
      taskId: taskIds[0] ?? null,
    },
    {
      title: "Deadline approaching",
      message: "API integration sprint due in 3 days",
      type: "WARNING",
      taskId: taskIds[1] ?? null,
    },
    {
      title: "Project update",
      message: "TechNova Rebrand reached 62% progress",
      type: "SUCCESS",
      taskId: null,
    },
    {
      title: "Leave approved",
      message: "Your leave request was approved",
      type: "SUCCESS",
      taskId: null,
    },
  ];
  for (const n of notifs) {
    await execute(
      "INSERT INTO `Notification` (id, userId, taskId, title, message, type, isRead, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [createId(), adminId, n.taskId, n.title, n.message, n.type, false, now],
    );
  }

  await execute(
    "INSERT INTO `LeaveRequest` (id, userId, fromDate, toDate, reason, status, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, 'PENDING', ?, ?)",
    [
      createId(),
      priya.id,
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 10),
      new Date(now.getFullYear(), now.getMonth(), now.getDate() + 12),
      "[Demo] Family event",
      now,
      now,
    ],
  );

  const team = await queryOne<{ id: string }>("SELECT id FROM `ChatConversation` WHERE slug = 'team' LIMIT 1");
  const teamId = team?.id;
  const chatLines = [
    { sender: adminId, body: "Good morning team — sprint planning at 10 AM." },
    { sender: priya.id, body: "Design mocks for TechNova are ready for review." },
    { sender: arjun.id, body: "API endpoints deployed to staging." },
    { sender: neha.id, body: "Campaign metrics look strong this week." },
  ];
  for (const line of chatLines) {
    await execute(
      `INSERT INTO \`ChatMessage\` (id, senderId, recipientId, body, conversationId, messageType, createdAt)
       VALUES (?, ?, NULL, ?, ?, 'TEXT', ?)`,
      [createId(), line.sender, line.body, teamId ?? null, now],
    );
  }
  await execute(
    `INSERT INTO \`ChatMessage\` (id, senderId, recipientId, body, messageType, createdAt) VALUES (?, ?, ?, ?, 'TEXT', ?)`,
    [createId(), arjun.id, adminId, "Can we sync on the launch checklist?", now],
  );

  for (const u of createdUsers) {
    await execute(
      "INSERT INTO `ActivityLog` (id, userId, action, entityType, entityId, metadata, createdAt) VALUES (?, ?, ?, 'Task', ?, ?, ?)",
      [createId(), u.id, DEMO_MARKER, taskIds[0], JSON.stringify({ demo: true }), now],
    );
  }

  console.log("Demo seed complete.");
  console.log(`  Admin login: ${process.env.SEED_ADMIN_EMAIL ?? "admin@hop.local"}`);
  console.log(`  Demo employees: ${DEMO_USERS.map((u) => u.email).join(", ")}`);
  console.log(`  Demo password (employees): ${DEMO_PASSWORD}`);
  console.log(`  Projects: ${projects.length}, Tasks: ${taskIds.length}`);

  await getPool().end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
