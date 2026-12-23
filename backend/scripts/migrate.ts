import "./load-env.js";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getPool } from "../src/lib/db/connection.js";
import { ensureDatabase } from "./ensure-database.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function main() {
  await ensureDatabase();
  const schemaPath = path.join(__dirname, "../database/schema.sql");
  const sql = await readFile(schemaPath, "utf8");
  // Strip full-line SQL comments before splitting so a leading `--` does not
  // discard the first CREATE TABLE (e.g. User).
  const withoutLineComments = sql
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith("--")) return "";
      return line;
    })
    .join("\n");
  const statements = withoutLineComments
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const pool = getPool();
  for (const statement of statements) {
    await pool.query(statement);
  }

  await applyTaskSubtaskPatches(pool);
  await applyTaskCollaborationPatches(pool);
  await applyProjectCollaborationPatches(pool);
  await applyChatV2Patches(pool);
  await applyChatStatusPatches(pool);
  await applyTaskChatLinkPatches(pool);
  await applyProjectChatChannelPatches(pool);
  await applyChatAdminModerationPatches(pool);
  await applyChatRichMessageTypePatches(pool);
  await applyChatMessageLifecyclePatches(pool);
  await applyInboxNotificationBackfill(pool);
  await applyTaskOverdueReminderPatch(pool);
  await applyInboxDuplicateAlertCleanup(pool);
  await applyGoogleDrivePatches(pool);
  await applyPartnerAndJobSpecPatches(pool);
  await applyLibraryAttachmentPatch(pool);

  console.log("Database schema applied.");
  await pool.end();
}

async function columnExists(pool: ReturnType<typeof getPool>, table: string, column: string) {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ? LIMIT 1`,
    [table, column],
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function tableExists(pool: ReturnType<typeof getPool>, table: string) {
  const [rows] = await pool.query(
    `SELECT 1 FROM INFORMATION_SCHEMA.TABLES
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1`,
    [table],
  );
  return Array.isArray(rows) && rows.length > 0;
}

async function applyTaskSubtaskPatches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "TaskSubtask"))) {
    await pool.query(`
      CREATE TABLE \`TaskSubtask\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`title\` VARCHAR(191) NOT NULL,
        \`isDone\` BOOLEAN NOT NULL DEFAULT false,
        \`timeTakenMinutes\` INT NOT NULL DEFAULT 0,
        \`sortOrder\` INT NOT NULL DEFAULT 0,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`TaskSubtask_taskId_idx\` (\`taskId\`),
        CONSTRAINT \`TaskSubtask_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    console.log("Created TaskSubtask table.");
  }

  if (!(await columnExists(pool, "Task", "timeTakenMinutes"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `timeTakenMinutes` INT NOT NULL DEFAULT 0");
    console.log("Added Task.timeTakenMinutes.");
  }

  if (await columnExists(pool, "Task", "progress")) {
    await pool.query("ALTER TABLE `Task` DROP COLUMN `progress`");
    console.log("Removed Task.progress.");
  }

  if (!(await columnExists(pool, "TaskSubtask", "createdById"))) {
    await pool.query("ALTER TABLE `TaskSubtask` ADD COLUMN `createdById` VARCHAR(191) NULL");
    try {
      await pool.query(`
        ALTER TABLE \`TaskSubtask\`
        ADD CONSTRAINT \`TaskSubtask_createdById_fkey\`
        FOREIGN KEY (\`createdById\`) REFERENCES \`User\` (\`id\`) ON DELETE SET NULL
      `);
    } catch {
      /* constraint may already exist */
    }
    console.log("Added TaskSubtask.createdById.");
    const [backfill] = await pool.query<{ affectedRows: number }>(
      `UPDATE \`TaskSubtask\` s
       INNER JOIN \`Task\` t ON t.id = s.taskId
       SET s.createdById = t.createdById
       WHERE s.createdById IS NULL AND t.createdById IS NOT NULL`,
    );
    const n = (backfill as { affectedRows?: number }).affectedRows ?? 0;
    if (n > 0) console.log(`Backfilled createdById on ${n} subtask(s).`);
  }

  if (await columnExists(pool, "TaskSubtask", "createdById")) {
    const [backfill] = await pool.query<{ affectedRows: number }>(
      `UPDATE \`TaskSubtask\` s
       INNER JOIN \`Task\` t ON t.id = s.taskId
       SET s.createdById = t.createdById
       WHERE s.createdById IS NULL AND t.createdById IS NOT NULL`,
    );
    const n = (backfill as { affectedRows?: number }).affectedRows ?? 0;
    if (n > 0) console.log(`Backfilled createdById on ${n} subtask(s).`);
  }

  await ensureTimestampDefaults(pool, "Task", ["createdAt", "updatedAt"]);
  await ensureTimestampDefaults(pool, "TaskSubtask", ["createdAt", "updatedAt"]);
  await ensureTimestampDefaults(pool, "Project", ["createdAt", "updatedAt"]);
}

async function ensureTimestampDefaults(pool: ReturnType<typeof getPool>, table: string, columns: string[]) {
  for (const col of columns) {
    if (!(await columnExists(pool, table, col))) continue;
    try {
      await pool.query(
        `ALTER TABLE \`${table}\` MODIFY COLUMN \`${col}\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)${col === "updatedAt" ? " ON UPDATE CURRENT_TIMESTAMP(3)" : ""}`,
      );
    } catch {
      /* ignore if already correct */
    }
  }
}

async function applyTaskCollaborationPatches(pool: ReturnType<typeof getPool>) {
  if (!(await columnExists(pool, "Task", "tags"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `tags` JSON NULL");
    console.log("Added Task.tags.");
  }
  if (!(await columnExists(pool, "Task", "progress"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `progress` INT NOT NULL DEFAULT 0");
    console.log("Added Task.progress.");
  }
  if (!(await columnExists(pool, "Task", "recurringRule"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `recurringRule` VARCHAR(191) NULL");
    console.log("Added Task.recurringRule.");
  }
  try {
    await pool.query("ALTER TABLE `Task` MODIFY COLUMN `description` TEXT NULL");
  } catch {
    /* ignore */
  }

  if (!(await tableExists(pool, "TaskCollaborator"))) {
    await pool.query(`
      CREATE TABLE \`TaskCollaborator\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`role\` ENUM('OWNER','CONTRIBUTOR','WATCHER') NOT NULL DEFAULT 'CONTRIBUTOR',
        \`sortOrder\` INT NOT NULL DEFAULT 0,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`TaskCollaborator_task_user_key\` (\`taskId\`, \`userId\`),
        KEY \`TaskCollaborator_taskId_idx\` (\`taskId\`),
        CONSTRAINT \`TaskCollaborator_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskCollaborator_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskCollaborator table.");
  }

  if (!(await tableExists(pool, "TaskComment"))) {
    await pool.query(`
      CREATE TABLE \`TaskComment\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`parentId\` VARCHAR(191) NULL,
        \`body\` TEXT NOT NULL,
        \`isPinned\` BOOLEAN NOT NULL DEFAULT false,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`TaskComment_taskId_idx\` (\`taskId\`),
        CONSTRAINT \`TaskComment_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskComment_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskComment_parentId_fkey\` FOREIGN KEY (\`parentId\`) REFERENCES \`TaskComment\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskComment table.");
  }

  if (!(await tableExists(pool, "TaskCommentReaction"))) {
    await pool.query(`
      CREATE TABLE \`TaskCommentReaction\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`commentId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`emoji\` VARCHAR(32) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`TaskCommentReaction_unique\` (\`commentId\`, \`userId\`, \`emoji\`),
        CONSTRAINT \`TaskCommentReaction_commentId_fkey\` FOREIGN KEY (\`commentId\`) REFERENCES \`TaskComment\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskCommentReaction_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskCommentReaction table.");
  }

  if (!(await tableExists(pool, "TaskActivityLog"))) {
    await pool.query(`
      CREATE TABLE \`TaskActivityLog\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NULL,
        \`action\` VARCHAR(191) NOT NULL,
        \`metadata\` JSON NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`TaskActivityLog_taskId_idx\` (\`taskId\`),
        CONSTRAINT \`TaskActivityLog_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskActivityLog_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE SET NULL
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskActivityLog table.");
  }

  if (!(await tableExists(pool, "TaskAttachment"))) {
    await pool.query(`
      CREATE TABLE \`TaskAttachment\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`fileName\` VARCHAR(191) NOT NULL,
        \`originalName\` VARCHAR(191) NOT NULL,
        \`mimeType\` VARCHAR(128) NOT NULL,
        \`sizeBytes\` INT NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`TaskAttachment_taskId_idx\` (\`taskId\`),
        CONSTRAINT \`TaskAttachment_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskAttachment_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskAttachment table.");
  }
}

async function applyProjectCollaborationPatches(pool: ReturnType<typeof getPool>) {
  const projectCols: Array<[string, string]> = [
    ["priority", "ENUM('LOW','MEDIUM','HIGH','URGENT') NOT NULL DEFAULT 'MEDIUM'"],
    ["tags", "JSON NULL"],
    ["color", "VARCHAR(32) NOT NULL DEFAULT 'violet'"],
    ["icon", "VARCHAR(32) NULL"],
    ["visibility", "ENUM('PRIVATE','TEAM','PUBLIC') NOT NULL DEFAULT 'TEAM'"],
    ["estimatedTimeline", "VARCHAR(191) NULL"],
  ];
  for (const [col, def] of projectCols) {
    if (!(await columnExists(pool, "Project", col))) {
      await pool.query(`ALTER TABLE \`Project\` ADD COLUMN \`${col}\` ${def}`);
      console.log(`Added Project.${col}.`);
    }
  }
  try {
    await pool.query("ALTER TABLE `Project` MODIFY COLUMN `description` TEXT NULL");
  } catch {
    /* ignore */
  }
  if (!(await columnExists(pool, "ProjectMember", "role"))) {
    await pool.query(
      "ALTER TABLE `ProjectMember` ADD COLUMN `role` ENUM('OWNER','ADMIN','CONTRIBUTOR','VIEWER') NOT NULL DEFAULT 'CONTRIBUTOR'",
    );
    console.log("Added ProjectMember.role.");
  }
  if (!(await columnExists(pool, "ProjectMember", "sortOrder"))) {
    await pool.query("ALTER TABLE `ProjectMember` ADD COLUMN `sortOrder` INT NOT NULL DEFAULT 0");
    console.log("Added ProjectMember.sortOrder.");
  }

  if (!(await tableExists(pool, "ProjectComment"))) {
    await pool.query(`
      CREATE TABLE \`ProjectComment\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`projectId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`parentId\` VARCHAR(191) NULL,
        \`body\` TEXT NOT NULL,
        \`isPinned\` BOOLEAN NOT NULL DEFAULT false,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ProjectComment_projectId_idx\` (\`projectId\`),
        CONSTRAINT \`ProjectComment_projectId_fkey\` FOREIGN KEY (\`projectId\`) REFERENCES \`Project\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ProjectComment_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ProjectComment table.");
  }

  if (!(await tableExists(pool, "ProjectActivityLog"))) {
    await pool.query(`
      CREATE TABLE \`ProjectActivityLog\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`projectId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NULL,
        \`action\` VARCHAR(191) NOT NULL,
        \`metadata\` JSON NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ProjectActivityLog_projectId_idx\` (\`projectId\`),
        CONSTRAINT \`ProjectActivityLog_projectId_fkey\` FOREIGN KEY (\`projectId\`) REFERENCES \`Project\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ProjectActivityLog table.");
  }

  if (!(await tableExists(pool, "ProjectAttachment"))) {
    await pool.query(`
      CREATE TABLE \`ProjectAttachment\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`projectId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`fileName\` VARCHAR(191) NOT NULL,
        \`originalName\` VARCHAR(191) NOT NULL,
        \`mimeType\` VARCHAR(128) NOT NULL,
        \`sizeBytes\` INT NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ProjectAttachment_projectId_idx\` (\`projectId\`),
        CONSTRAINT \`ProjectAttachment_projectId_fkey\` FOREIGN KEY (\`projectId\`) REFERENCES \`Project\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ProjectAttachment_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ProjectAttachment table.");
  }
}

async function applyChatV2Patches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "ChatConversation"))) {
    await pool.query(`
      CREATE TABLE \`ChatConversation\` (
        \`id\` VARCHAR(191) NOT NULL, \`type\` ENUM('CHANNEL','DM','INBOX') NOT NULL,
        \`slug\` VARCHAR(191) NULL, \`name\` VARCHAR(191) NOT NULL,
        \`description\` VARCHAR(500) NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`), UNIQUE KEY \`ChatConversation_slug_key\` (\`slug\`)
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  if (!(await tableExists(pool, "ChatConversationMember"))) {
    await pool.query(`
      CREATE TABLE \`ChatConversationMember\` (
        \`conversationId\` VARCHAR(191) NOT NULL, \`userId\` VARCHAR(191) NOT NULL,
        \`lastReadAt\` DATETIME(3) NULL, \`joinedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`conversationId\`, \`userId\`),
        CONSTRAINT \`ChatConversationMember_conversationId_fkey\` FOREIGN KEY (\`conversationId\`) REFERENCES \`ChatConversation\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatConversationMember_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  if (!(await tableExists(pool, "ChatReaction"))) {
    await pool.query(`
      CREATE TABLE \`ChatReaction\` (
        \`id\` VARCHAR(191) NOT NULL, \`messageId\` VARCHAR(191) NOT NULL, \`userId\` VARCHAR(191) NOT NULL,
        \`emoji\` VARCHAR(32) NOT NULL, \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`), UNIQUE KEY \`ChatReaction_message_user_key\` (\`messageId\`, \`userId\`),
        CONSTRAINT \`ChatReaction_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatReaction_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  if (!(await tableExists(pool, "ChatMessageReceipt"))) {
    await pool.query(`
      CREATE TABLE \`ChatMessageReceipt\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`messageId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`deliveredAt\` DATETIME(3) NULL,
        \`seenAt\` DATETIME(3) NULL,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`ChatMessageReceipt_message_user_key\` (\`messageId\`, \`userId\`),
        KEY \`ChatMessageReceipt_userId_idx\` (\`userId\`),
        CONSTRAINT \`ChatMessageReceipt_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatMessageReceipt_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  if (!(await tableExists(pool, "ChatMessageStar"))) {
    await pool.query(`
      CREATE TABLE \`ChatMessageStar\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`messageId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`ChatMessageStar_message_user_key\` (\`messageId\`, \`userId\`),
        CONSTRAINT \`ChatMessageStar_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatMessageStar_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  for (const [col, def] of [
    ["createdById", "VARCHAR(191) NULL"],
    ["iconPath", "VARCHAR(500) NULL"],
    ["bannerPath", "VARCHAR(500) NULL"],
  ] as const) {
    if (!(await columnExists(pool, "ChatConversation", col))) {
      await pool.query(`ALTER TABLE \`ChatConversation\` ADD COLUMN \`${col}\` ${def}`);
    }
  }
  if (!(await columnExists(pool, "ChatConversationMember", "memberRole"))) {
    await pool.query(
      `ALTER TABLE \`ChatConversationMember\` ADD COLUMN \`memberRole\` ENUM('MEMBER','ADMIN','OWNER') NOT NULL DEFAULT 'MEMBER'`,
    );
    await pool.query(`UPDATE \`ChatConversationMember\` cm
      INNER JOIN \`ChatConversation\` c ON c.id = cm.conversationId
      SET cm.memberRole = 'OWNER'
      WHERE c.slug = 'team' AND cm.userId IN (SELECT id FROM \`User\` WHERE role = 'ADMIN')`);
  }
  for (const [col, def] of [
    ["isPinned", "BOOLEAN NOT NULL DEFAULT false"],
    ["isArchived", "BOOLEAN NOT NULL DEFAULT false"],
    ["mutedUntil", "DATETIME(3) NULL"],
  ] as const) {
    if (!(await columnExists(pool, "ChatConversationMember", col))) {
      await pool.query(`ALTER TABLE \`ChatConversationMember\` ADD COLUMN \`${col}\` ${def}`);
    }
  }
  if (!(await tableExists(pool, "ChatAttachment"))) {
    await pool.query(`
      CREATE TABLE \`ChatAttachment\` (
        \`id\` VARCHAR(191) NOT NULL, \`messageId\` VARCHAR(191) NOT NULL,
        \`fileName\` VARCHAR(191) NOT NULL, \`mimeType\` VARCHAR(128) NOT NULL,
        \`sizeBytes\` INT NOT NULL, \`storagePath\` VARCHAR(500) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        CONSTRAINT \`ChatAttachment_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  }
  for (const [col, def] of [
    ["conversationId", "VARCHAR(191) NULL"],
    ["messageType", "ENUM('TEXT','SYSTEM','FILE','VOICE') NOT NULL DEFAULT 'TEXT'"],
    ["replyToId", "VARCHAR(191) NULL"],
    ["threadRootId", "VARCHAR(191) NULL"],
    ["editedAt", "DATETIME(3) NULL"],
    ["deletedAt", "DATETIME(3) NULL"],
    ["isPinned", "BOOLEAN NOT NULL DEFAULT false"],
    ["metadata", "JSON NULL"],
  ] as const) {
    if (!(await columnExists(pool, "ChatMessage", col))) {
      await pool.query(`ALTER TABLE \`ChatMessage\` ADD COLUMN \`${col}\` ${def}`);
    }
  }
  const [teamRows] = await pool.query(`SELECT id FROM \`ChatConversation\` WHERE slug = 'team' LIMIT 1`);
  let teamId = Array.isArray(teamRows) && teamRows[0] ? String((teamRows[0] as { id: string }).id) : null;
  if (!teamId) {
    teamId = `team_${Date.now()}`;
    await pool.query(`INSERT INTO \`ChatConversation\` (id, type, slug, name) VALUES (?, 'CHANNEL', 'team', 'Team')`, [teamId]);
    const [users] = await pool.query(`SELECT id FROM \`User\` WHERE isActive = 1`);
    for (const u of users as Array<{ id: string }>) {
      await pool.query(`INSERT IGNORE INTO \`ChatConversationMember\` (conversationId, userId) VALUES (?, ?)`, [teamId, u.id]);
    }
  }
  await pool.query(`UPDATE \`ChatMessage\` SET conversationId = ? WHERE recipientId IS NULL AND conversationId IS NULL`, [teamId]);
  if (await tableExists(pool, "ChatMessageReceipt")) {
    await pool.query(`
      INSERT IGNORE INTO \`ChatMessageReceipt\` (id, messageId, userId)
      SELECT CONCAT('rcpt_', REPLACE(UUID(), '-', '')), m.id, cm.userId
      FROM \`ChatMessage\` m
      INNER JOIN \`ChatConversationMember\` cm ON cm.conversationId = m.conversationId AND cm.userId != m.senderId
      WHERE m.conversationId IS NOT NULL AND m.deletedAt IS NULL`);
  }
  const [users] = await pool.query(`SELECT id FROM \`User\` WHERE isActive = 1`);
  for (const u of users as Array<{ id: string }>) {
    const slug = `inbox:${u.id}`;
    const [inboxRows] = await pool.query(`SELECT id FROM \`ChatConversation\` WHERE slug = ? LIMIT 1`, [slug]);
    let inboxId = Array.isArray(inboxRows) && inboxRows[0] ? String((inboxRows[0] as { id: string }).id) : null;
    if (!inboxId) {
      inboxId = `inbox_${u.id}`;
      await pool.query(`INSERT INTO \`ChatConversation\` (id, type, slug, name) VALUES (?, 'INBOX', ?, 'Inbox')`, [inboxId, slug]);
      await pool.query(`INSERT IGNORE INTO \`ChatConversationMember\` (conversationId, userId) VALUES (?, ?)`, [inboxId, u.id]);
    }
  }
}

async function applyTaskChatLinkPatches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "TaskChatLink"))) {
    await pool.query(`
      CREATE TABLE \`TaskChatLink\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`taskId\` VARCHAR(191) NOT NULL,
        \`messageId\` VARCHAR(191) NOT NULL,
        \`sourceMessageId\` VARCHAR(191) NULL,
        \`conversationId\` VARCHAR(191) NOT NULL,
        \`createdById\` VARCHAR(191) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`TaskChatLink_taskId_idx\` (\`taskId\`),
        KEY \`TaskChatLink_messageId_idx\` (\`messageId\`),
        UNIQUE KEY \`TaskChatLink_messageId_key\` (\`messageId\`),
        CONSTRAINT \`TaskChatLink_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskChatLink_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskChatLink_sourceMessageId_fkey\` FOREIGN KEY (\`sourceMessageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`TaskChatLink_conversationId_fkey\` FOREIGN KEY (\`conversationId\`) REFERENCES \`ChatConversation\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`TaskChatLink_createdById_fkey\` FOREIGN KEY (\`createdById\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created TaskChatLink table.");
  }
  try {
    await pool.query(
      "ALTER TABLE `ChatMessage` MODIFY COLUMN `messageType` ENUM('TEXT','SYSTEM','FILE','VOICE','TASK_CARD') NOT NULL DEFAULT 'TEXT'",
    );
  } catch {
    /* already includes TASK_CARD */
  }
}

async function applyProjectChatChannelPatches(pool: ReturnType<typeof getPool>) {
  if (!(await columnExists(pool, "ChatConversation", "projectId"))) {
    await pool.query(`
      ALTER TABLE \`ChatConversation\`
      ADD COLUMN \`projectId\` VARCHAR(191) NULL,
      ADD UNIQUE KEY \`ChatConversation_projectId_key\` (\`projectId\`),
      ADD CONSTRAINT \`ChatConversation_projectId_fkey\` FOREIGN KEY (\`projectId\`) REFERENCES \`Project\` (\`id\`) ON DELETE CASCADE
    `);
    console.log("Added ChatConversation.projectId.");
  }
}

async function applyChatAdminModerationPatches(pool: ReturnType<typeof getPool>) {
  if (!(await columnExists(pool, "ChatConversation", "postPolicy"))) {
    await pool.query(`
      ALTER TABLE \`ChatConversation\`
      ADD COLUMN \`postPolicy\` ENUM('OPEN','ADMINS_ONLY','ANNOUNCEMENTS') NOT NULL DEFAULT 'OPEN'
    `);
    console.log("Added ChatConversation.postPolicy.");
  }
  if (!(await tableExists(pool, "ChatModerationLog"))) {
    await pool.query(`
      CREATE TABLE \`ChatModerationLog\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`actorId\` VARCHAR(191) NOT NULL,
        \`action\` VARCHAR(120) NOT NULL,
        \`conversationId\` VARCHAR(191) NULL,
        \`messageId\` VARCHAR(191) NULL,
        \`targetUserId\` VARCHAR(191) NULL,
        \`metadata\` JSON NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ChatModerationLog_createdAt_idx\` (\`createdAt\`),
        KEY \`ChatModerationLog_conversationId_idx\` (\`conversationId\`),
        CONSTRAINT \`ChatModerationLog_actorId_fkey\` FOREIGN KEY (\`actorId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatModerationLog.");
  }
}

async function applyChatRichMessageTypePatches(pool: ReturnType<typeof getPool>) {
  if (!(await columnExists(pool, "ChatMessage", "messageType"))) return;
  try {
    await pool.query(`
      ALTER TABLE \`ChatMessage\`
      MODIFY COLUMN \`messageType\` ENUM(
        'TEXT','SYSTEM','FILE','VOICE','TASK_CARD',
        'POLL','STICKER','REMINDER_CARD','PROJECT_CARD'
      ) NOT NULL DEFAULT 'TEXT'
    `);
    console.log("Extended ChatMessage.messageType for rich cards.");
  } catch {
    /* enum already extended */
  }
}

async function applyTaskOverdueReminderPatch(pool: ReturnType<typeof getPool>) {
  if (!(await columnExists(pool, "Task", "reminderOverdueSent"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `reminderOverdueSent` BOOLEAN NOT NULL DEFAULT false");
    console.log("Added Task.reminderOverdueSent.");
  }
  await pool.query(
    "UPDATE `Task` SET reminderOverdueSent = true WHERE dueDate IS NOT NULL AND dueDate < NOW() AND status <> 'DONE'",
  );
}

async function applyInboxDuplicateAlertCleanup(pool: ReturnType<typeof getPool>) {
  const [result] = await pool.query<{ affectedRows: number }>(
    `DELETE m FROM \`ChatMessage\` m
     INNER JOIN \`ChatMessage\` m2
       ON m.conversationId = m2.conversationId
       AND m.messageType = 'SYSTEM'
       AND m2.messageType = 'SYSTEM'
       AND m.deletedAt IS NULL
       AND m2.deletedAt IS NULL
       AND JSON_UNQUOTE(JSON_EXTRACT(m.metadata, '$.title')) = JSON_UNQUOTE(JSON_EXTRACT(m2.metadata, '$.title'))
       AND JSON_UNQUOTE(JSON_EXTRACT(m.metadata, '$.taskId')) = JSON_UNQUOTE(JSON_EXTRACT(m2.metadata, '$.taskId'))
       AND JSON_EXTRACT(m.metadata, '$.taskId') IS NOT NULL
       AND m.createdAt > m2.createdAt`,
  );
  const removed = (result as { affectedRows?: number }).affectedRows ?? 0;
  if (removed > 0) console.log(`Removed ${removed} duplicate inbox alert(s).`);
}

async function applyInboxNotificationBackfill(pool: ReturnType<typeof getPool>) {
  const { syncInboxFromNotifications } = await import("../src/lib/chat/inbox.js");
  const [rows] = await pool.query<Array<{ userId: string }>>(
    "SELECT DISTINCT userId FROM `Notification`",
  );
  for (const row of rows) {
    await syncInboxFromNotifications(String(row.userId));
  }
  if (rows.length) {
    console.log(`Backfilled chat inbox messages for ${rows.length} user(s) from Notification.`);
  }
}

async function applyChatStatusPatches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "ChatStatus"))) {
    await pool.query(`
      CREATE TABLE \`ChatStatus\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`type\` ENUM('TEXT','IMAGE','VIDEO') NOT NULL,
        \`body\` TEXT NULL,
        \`mediaPath\` VARCHAR(191) NULL,
        \`bgColor\` VARCHAR(32) NULL,
        \`expiresAt\` DATETIME(3) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ChatStatus_user_expires_idx\` (\`userId\`, \`expiresAt\`),
        CONSTRAINT \`ChatStatus_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatStatus table.");
  }
  if (!(await tableExists(pool, "ChatStatusView"))) {
    await pool.query(`
      CREATE TABLE \`ChatStatusView\` (
        \`statusId\` VARCHAR(191) NOT NULL,
        \`viewerId\` VARCHAR(191) NOT NULL,
        \`viewedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`statusId\`, \`viewerId\`),
        CONSTRAINT \`ChatStatusView_statusId_fkey\` FOREIGN KEY (\`statusId\`) REFERENCES \`ChatStatus\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatStatusView_viewerId_fkey\` FOREIGN KEY (\`viewerId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatStatusView table.");
  }
  if (!(await tableExists(pool, "ChatStatusReaction"))) {
    await pool.query(`
      CREATE TABLE \`ChatStatusReaction\` (
        \`statusId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`emoji\` VARCHAR(16) NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`statusId\`, \`userId\`),
        CONSTRAINT \`ChatStatusReaction_statusId_fkey\` FOREIGN KEY (\`statusId\`) REFERENCES \`ChatStatus\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatStatusReaction_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatStatusReaction table.");
  }
}

async function applyChatMessageLifecyclePatches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "ChatMessageEdit"))) {
    await pool.query(`
      CREATE TABLE \`ChatMessageEdit\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`messageId\` VARCHAR(191) NOT NULL,
        \`editorUserId\` VARCHAR(191) NOT NULL,
        \`beforeBody\` TEXT NOT NULL,
        \`afterBody\` TEXT NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`ChatMessageEdit_messageId_idx\` (\`messageId\`),
        CONSTRAINT \`ChatMessageEdit_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatMessageEdit_editorUserId_fkey\` FOREIGN KEY (\`editorUserId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatMessageEdit table.");
  }
  if (!(await tableExists(pool, "ChatMessageDelete"))) {
    await pool.query(`
      CREATE TABLE \`ChatMessageDelete\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`messageId\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`scope\` ENUM('ME','EVERYONE') NOT NULL DEFAULT 'ME',
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`ChatMessageDelete_message_user_scope_key\` (\`messageId\`, \`userId\`, \`scope\`),
        KEY \`ChatMessageDelete_messageId_idx\` (\`messageId\`),
        KEY \`ChatMessageDelete_userId_idx\` (\`userId\`),
        CONSTRAINT \`ChatMessageDelete_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE CASCADE,
        CONSTRAINT \`ChatMessageDelete_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created ChatMessageDelete table.");
  }
}

async function applyPartnerAndJobSpecPatches(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "Partner"))) {
    await pool.query(`
      CREATE TABLE \`Partner\` (
        \`id\` VARCHAR(32) NOT NULL,
        \`name\` VARCHAR(191) NOT NULL,
        \`sortOrder\` INT NOT NULL DEFAULT 0,
        \`active\` BOOLEAN NOT NULL DEFAULT true,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        \`updatedAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`)
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created Partner table.");
  }

  const defaults: Array<[string, string, number]> = [
    ["SANYAM", "Sanyam", 0],
    ["NAMAN", "Naman", 1],
    ["SAMKIT", "Samkit", 2],
  ];
  for (const [id, name, sortOrder] of defaults) {
    await pool.query(
      "INSERT IGNORE INTO `Partner` (id, name, sortOrder, active) VALUES (?, ?, ?, 1)",
      [id, name, sortOrder],
    );
  }

  // Allow configurable partner ids on Finance.paidBy (was fixed ENUM).
  try {
    await pool.query(
      "ALTER TABLE `Finance` MODIFY COLUMN `paidBy` VARCHAR(32) NOT NULL DEFAULT 'COMPANY'",
    );
  } catch {
    /* already varchar */
  }

  if (!(await columnExists(pool, "Task", "jobSpecs"))) {
    await pool.query("ALTER TABLE `Task` ADD COLUMN `jobSpecs` JSON NULL");
    console.log("Added Task.jobSpecs.");
  }
}

async function applyGoogleDrivePatches(pool: ReturnType<typeof getPool>) {
  const projectCols: Array<[string, string]> = [
    ["googleDriveFolderId", "VARCHAR(191) NULL"],
    ["googleDriveFolderUrl", "VARCHAR(512) NULL"],
    ["driveFolderMeta", "JSON NULL"],
    ["driveSyncStatus", "ENUM('PENDING','SYNCED','FAILED') NULL"],
  ];
  for (const [col, def] of projectCols) {
    if (!(await columnExists(pool, "Project", col))) {
      await pool.query(`ALTER TABLE \`Project\` ADD COLUMN \`${col}\` ${def}`);
      console.log(`Added Project.${col}.`);
    }
  }

  const taskCols: Array<[string, string]> = [
    ["driveFolderId", "VARCHAR(191) NULL"],
    ["driveFolderUrl", "VARCHAR(512) NULL"],
  ];
  for (const [col, def] of taskCols) {
    if (!(await columnExists(pool, "Task", col))) {
      await pool.query(`ALTER TABLE \`Task\` ADD COLUMN \`${col}\` ${def}`);
      console.log(`Added Task.${col}.`);
    }
  }

  if (!(await columnExists(pool, "ChatAttachment", "googleFileId"))) {
    await pool.query("ALTER TABLE `ChatAttachment` ADD COLUMN `googleFileId` VARCHAR(191) NULL");
    console.log("Added ChatAttachment.googleFileId.");
  }
  if (!(await columnExists(pool, "ChatAttachment", "fileUrl"))) {
    await pool.query("ALTER TABLE `ChatAttachment` ADD COLUMN `fileUrl` VARCHAR(512) NULL");
    console.log("Added ChatAttachment.fileUrl.");
  }

  if (!(await tableExists(pool, "GoogleDriveFile"))) {
    await pool.query(`
      CREATE TABLE \`GoogleDriveFile\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`projectId\` VARCHAR(191) NULL,
        \`taskId\` VARCHAR(191) NULL,
        \`messageId\` VARCHAR(191) NULL,
        \`googleFileId\` VARCHAR(191) NOT NULL,
        \`parentFolderId\` VARCHAR(191) NULL,
        \`fileName\` VARCHAR(255) NOT NULL,
        \`mimeType\` VARCHAR(128) NOT NULL,
        \`fileSize\` BIGINT NOT NULL DEFAULT 0,
        \`webViewLink\` VARCHAR(512) NOT NULL,
        \`downloadLink\` VARCHAR(512) NULL,
        \`thumbnailLink\` VARCHAR(512) NULL,
        \`uploadedBy\` VARCHAR(191) NOT NULL,
        \`isFolder\` BOOLEAN NOT NULL DEFAULT false,
        \`isFavorite\` BOOLEAN NOT NULL DEFAULT false,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`GoogleDriveFile_googleFileId_key\` (\`googleFileId\`),
        KEY \`GoogleDriveFile_projectId_idx\` (\`projectId\`),
        KEY \`GoogleDriveFile_taskId_idx\` (\`taskId\`),
        KEY \`GoogleDriveFile_messageId_idx\` (\`messageId\`),
        KEY \`GoogleDriveFile_fileName_idx\` (\`fileName\`),
        CONSTRAINT \`GoogleDriveFile_projectId_fkey\` FOREIGN KEY (\`projectId\`) REFERENCES \`Project\` (\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`GoogleDriveFile_taskId_fkey\` FOREIGN KEY (\`taskId\`) REFERENCES \`Task\` (\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`GoogleDriveFile_messageId_fkey\` FOREIGN KEY (\`messageId\`) REFERENCES \`ChatMessage\` (\`id\`) ON DELETE SET NULL,
        CONSTRAINT \`GoogleDriveFile_uploadedBy_fkey\` FOREIGN KEY (\`uploadedBy\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created GoogleDriveFile table.");
  }
}

async function applyLibraryAttachmentPatch(pool: ReturnType<typeof getPool>) {
  if (!(await tableExists(pool, "LibraryAttachment"))) {
    await pool.query(`
      CREATE TABLE \`LibraryAttachment\` (
        \`id\` VARCHAR(191) NOT NULL,
        \`userId\` VARCHAR(191) NOT NULL,
        \`fileName\` VARCHAR(191) NOT NULL,
        \`originalName\` VARCHAR(191) NOT NULL,
        \`mimeType\` VARCHAR(128) NOT NULL,
        \`sizeBytes\` INT NOT NULL,
        \`createdAt\` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
        PRIMARY KEY (\`id\`),
        KEY \`LibraryAttachment_userId_idx\` (\`userId\`),
        KEY \`LibraryAttachment_createdAt_idx\` (\`createdAt\`),
        CONSTRAINT \`LibraryAttachment_userId_fkey\` FOREIGN KEY (\`userId\`) REFERENCES \`User\` (\`id\`) ON DELETE CASCADE
      ) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    console.log("Created LibraryAttachment table.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
