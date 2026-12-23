import type { RowDataPacket } from "mysql2";
import type { Queryable } from "@/lib/db/connection.js";
import { createId, execute, query, queryOne } from "@/lib/db/connection.js";
import { mapConversation, mapConversationMember } from "@/lib/db/rows.js";
import { projectMembers } from "@/lib/db/projectMembers.js";
import { chatMessages } from "@/lib/db/chatMessages.js";

export const conversations = {
  async findById(id: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(`SELECT * FROM \`ChatConversation\` WHERE id = ? LIMIT 1`, [id], conn);
    return rows[0] ? mapConversation(rows[0]) : null;
  },

  async findBySlug(slug: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(`SELECT * FROM \`ChatConversation\` WHERE slug = ? LIMIT 1`, [slug], conn);
    return rows[0] ? mapConversation(rows[0]) : null;
  },

  /** Company-wide #team channel — all active users are members (not tied to projects). */
  async ensureTeam(conn?: Queryable) {
    let team = await this.findBySlug("team", conn);
    if (!team) {
      const id = createId();
      await execute(
        `INSERT INTO \`ChatConversation\` (id, type, slug, name, description) VALUES (?, 'CHANNEL', 'team', 'Team', 'Company-wide channel')`,
        [id],
        conn,
      );
      team = (await this.findById(id, conn))!;
    }
    const users = await query<RowDataPacket>(`SELECT id FROM \`User\` WHERE isActive = 1`, [], conn);
    const existingRows = await query<RowDataPacket>(
      `SELECT userId FROM \`ChatConversationMember\` WHERE conversationId = ?`,
      [team.id],
      conn,
    );
    const existing = new Set(existingRows.map((r) => String(r.userId)));
    for (const u of users) {
      const uid = String(u.id);
      if (!existing.has(uid)) await this.addMember(team.id, uid, "MEMBER", conn);
    }
    await this.syncAnnouncementMembers(conn);
    return team;
  },

  async syncAnnouncementMembers(conn?: Queryable) {
    const channels = await query<RowDataPacket>(
      `SELECT id FROM \`ChatConversation\` WHERE postPolicy = 'ANNOUNCEMENTS' OR slug LIKE 'announcement:%'`,
      [],
      conn,
    );
    if (!channels.length) return;
    const users = await query<RowDataPacket>(`SELECT id FROM \`User\` WHERE isActive = 1`, [], conn);
    for (const ch of channels) {
      const convId = String(ch.id);
      for (const u of users) await this.addMember(convId, String(u.id), "MEMBER", conn);
    }
  },

  async ensureTeamMember(userId: string, conn?: Queryable) {
    const team = await this.ensureTeam(conn);
    await this.addMember(team.id, userId, "MEMBER", conn);
    return team;
  },

  async ensureInbox(userId: string, conn?: Queryable) {
    const slug = `inbox:${userId}`;
    const existing = await this.findBySlug(slug, conn);
    if (existing) return existing;
    const id = createId();
    await execute(
      `INSERT INTO \`ChatConversation\` (id, type, slug, name) VALUES (?, 'INBOX', ?, 'Inbox')`,
      [id, slug],
      conn,
    );
    await this.addMember(id, userId, "MEMBER", conn);
    return (await this.findById(id, conn))!;
  },

  async findOrCreateDm(userA: string, userB: string, conn?: Queryable) {
    const [a, b] = userA < userB ? [userA, userB] : [userB, userA];
    const slug = `dm:${a}:${b}`;
    const existing = await this.findBySlug(slug, conn);
    if (existing) return existing;
    const id = createId();
    await execute(`INSERT INTO \`ChatConversation\` (id, type, slug, name) VALUES (?, 'DM', ?, 'Direct message')`, [id, slug], conn);
    await this.addMember(id, a, "MEMBER", conn);
    await this.addMember(id, b, "MEMBER", conn);
    return (await this.findById(id, conn))!;
  },

  async addMember(
    conversationId: string,
    userId: string,
    memberRole: "MEMBER" | "ADMIN" | "OWNER" = "MEMBER",
    conn?: Queryable,
  ) {
    await execute(
      `INSERT INTO \`ChatConversationMember\` (conversationId, userId, memberRole) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE memberRole = IF(memberRole = 'OWNER', memberRole, VALUES(memberRole))`,
      [conversationId, userId, memberRole],
      conn,
    );
  },

  async removeMember(conversationId: string, userId: string, conn?: Queryable) {
    await execute(`DELETE FROM \`ChatConversationMember\` WHERE conversationId = ? AND userId = ?`, [
      conversationId,
      userId,
    ], conn);
  },

  async getMemberRole(conversationId: string, userId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT memberRole FROM \`ChatConversationMember\` WHERE conversationId = ? AND userId = ? LIMIT 1`,
      [conversationId, userId],
      conn,
    );
    return rows[0] ? (String(rows[0].memberRole) as "MEMBER" | "ADMIN" | "OWNER") : null;
  },

  async setMemberRole(
    conversationId: string,
    userId: string,
    memberRole: "MEMBER" | "ADMIN" | "OWNER",
    conn?: Queryable,
  ) {
    await execute(
      `UPDATE \`ChatConversationMember\` SET memberRole = ? WHERE conversationId = ? AND userId = ?`,
      [memberRole, conversationId, userId],
      conn,
    );
  },

  /**
   * When the last owner leaves or is removed, promote the longest-tenured admin,
   * or if none, the longest-tenured member. Returns the new owner's userId, if any.
   */
  async promoteSuccessorOwner(conversationId: string, leavingUserId: string, conn?: Queryable) {
    const members = await this.getMembers(conversationId, conn);
    const remainingOwners = members.filter((m) => m.memberRole === "OWNER" && m.userId !== leavingUserId);
    if (remainingOwners.length > 0) return null;

    const roleRank = (role: string) => (role === "ADMIN" ? 0 : 1);
    const candidates = members
      .filter((m) => m.userId !== leavingUserId)
      .sort((a, b) => {
        const roleDiff = roleRank(a.memberRole) - roleRank(b.memberRole);
        if (roleDiff !== 0) return roleDiff;
        return a.joinedAt.getTime() - b.joinedAt.getTime();
      });

    const next = candidates[0];
    if (!next) return null;

    await this.setMemberRole(conversationId, next.userId, "OWNER", conn);
    return next.userId;
  },

  async createGroup(
    args: {
      name: string;
      description?: string | null;
      createdById: string;
      memberIds: string[];
    },
    conn?: Queryable,
  ) {
    const id = createId();
    const slug = `group:${id}`;
    await execute(
      `INSERT INTO \`ChatConversation\` (id, type, slug, name, description, createdById) VALUES (?, 'CHANNEL', ?, ?, ?, ?)`,
      [id, slug, args.name.trim(), args.description?.trim() || null, args.createdById],
      conn,
    );
    await this.addMember(id, args.createdById, "OWNER", conn);
    const unique = [...new Set(args.memberIds.filter((uid) => uid && uid !== args.createdById))];
    for (const uid of unique) await this.addMember(id, uid, "MEMBER", conn);
    return (await this.findById(id, conn))!;
  },

  async createAnnouncementChannel(
    args: {
      name: string;
      description?: string | null;
      createdById: string;
      memberIds?: string[];
    },
    conn?: Queryable,
  ) {
    const id = createId();
    const slug = `announcement:${id}`;
    await execute(
      `INSERT INTO \`ChatConversation\` (id, type, slug, name, description, createdById, postPolicy, createdAt, updatedAt)
       VALUES (?, 'CHANNEL', ?, ?, ?, ?, 'ANNOUNCEMENTS', NOW(3), NOW(3))`,
      [id, slug, args.name.trim(), args.description?.trim() || null, args.createdById],
      conn,
    );
    await this.addMember(id, args.createdById, "OWNER", conn);
    const users = await query<RowDataPacket>(`SELECT id FROM \`User\` WHERE isActive = 1`, [], conn);
    const allowed = args.memberIds?.length
      ? new Set(args.memberIds.filter((uid) => uid && uid !== args.createdById))
      : null;
    for (const u of users) {
      const uid = String(u.id);
      if (uid === args.createdById) continue;
      if (allowed && !allowed.has(uid)) continue;
      await this.addMember(id, uid, "MEMBER", conn);
    }
    return (await this.findById(id, conn))!;
  },

  async listAllChannelsForAdmin(conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT c.*,
        (SELECT COUNT(*) FROM \`ChatConversationMember\` cm WHERE cm.conversationId = c.id) AS memberCount,
        (SELECT COUNT(*) FROM \`ChatMessage\` m WHERE m.conversationId = c.id AND m.deletedAt IS NULL) AS messageCount
       FROM \`ChatConversation\` c
       WHERE c.type = 'CHANNEL'
       ORDER BY c.updatedAt DESC`,
      [],
      conn,
    );
    return rows.map((row) => ({
      ...mapConversation(row),
      memberCount: Number(row.memberCount ?? 0),
      messageCount: Number(row.messageCount ?? 0),
    }));
  },

  async updateGroup(
    id: string,
    data: {
      name?: string;
      description?: string | null;
      iconPath?: string | null;
      bannerPath?: string | null;
      postPolicy?: "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS";
    },
    conn?: Queryable,
  ) {
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (data.name !== undefined) {
      sets.push("name = ?");
      vals.push(data.name.trim());
    }
    if (data.description !== undefined) {
      sets.push("description = ?");
      vals.push(data.description);
    }
    if (data.iconPath !== undefined) {
      sets.push("iconPath = ?");
      vals.push(data.iconPath);
    }
    if (data.bannerPath !== undefined) {
      sets.push("bannerPath = ?");
      vals.push(data.bannerPath);
    }
    if (data.postPolicy !== undefined) {
      sets.push("postPolicy = ?");
      vals.push(data.postPolicy);
    }
    if (sets.length) {
      await execute(`UPDATE \`ChatConversation\` SET ${sets.join(", ")} WHERE id = ?`, [...vals, id], conn);
    }
    return this.findById(id, conn);
  },

  async listForUser(
    userId: string,
    opts?: { archived?: boolean; q?: string },
    conn?: Queryable,
  ) {
    const archived = opts?.archived === true;
    const q = opts?.q?.trim() ?? "";
    const like = q ? `%${q.replace(/[%_\\]/g, "\\$&")}%` : null;
    const params: unknown[] = [userId, userId, userId, archived ? 1 : 0];
    let searchSql = "";
    if (like) {
      searchSql = ` AND (
        c.name LIKE ? OR c.description LIKE ?
        OR EXISTS (
          SELECT 1 FROM \`ChatConversationMember\` cm2
          INNER JOIN \`User\` u ON u.id = cm2.userId
          WHERE cm2.conversationId = c.id AND cm2.userId != ? AND u.fullName LIKE ?
        )
        OR EXISTS (
          SELECT 1 FROM \`ChatMessage\` m
          WHERE m.conversationId = c.id AND m.deletedAt IS NULL AND m.body LIKE ?
        )
      )`;
      params.push(like, like, userId, like, like);
    }
    const rows = await query<RowDataPacket>(
      `SELECT c.*, cm.isPinned, cm.isArchived, cm.mutedUntil,
        (SELECT COUNT(*) FROM \`ChatMessage\` m WHERE m.conversationId = c.id AND m.deletedAt IS NULL
          AND m.createdAt > COALESCE(cm.lastReadAt, '1970-01-01') AND m.senderId != ?) AS unreadCount,
        (SELECT
          CASE
            WHEN m.threadRootId IS NOT NULL THEN CONCAT('↳ ', s3.fullName, ': ', LEFT(m.body, 90))
            ELSE LEFT(m.body, 120)
          END
         FROM \`ChatMessage\` m
         INNER JOIN \`User\` s3 ON s3.id = m.senderId
         WHERE m.conversationId = c.id AND m.deletedAt IS NULL
         ORDER BY m.createdAt DESC LIMIT 1) AS lastMessagePreview,
        (SELECT m.createdAt FROM \`ChatMessage\` m WHERE m.conversationId = c.id AND m.deletedAt IS NULL
          ORDER BY m.createdAt DESC LIMIT 1) AS lastMessageAt,
        (SELECT u.fullName FROM \`ChatConversationMember\` cm2
         INNER JOIN \`User\` u ON u.id = cm2.userId
         WHERE cm2.conversationId = c.id AND cm2.userId != ? AND c.type = 'DM' LIMIT 1) AS dmPeerName
       FROM \`ChatConversation\` c
       INNER JOIN \`ChatConversationMember\` cm ON cm.conversationId = c.id AND cm.userId = ?
       WHERE cm.isArchived = ?${searchSql}
       ORDER BY cm.isPinned DESC, COALESCE(lastMessageAt, c.updatedAt) DESC`,
      params,
      conn,
    );
    const now = Date.now();
    return rows.map((row) => {
      const mutedUntil = row.mutedUntil ? new Date(row.mutedUntil) : null;
      const isMuted = mutedUntil != null && mutedUntil.getTime() > now;
      return {
        ...mapConversation(row),
        isPinned: Boolean(row.isPinned),
        isArchived: Boolean(row.isArchived),
        mutedUntil,
        isMuted,
        unreadCount: Number(row.unreadCount ?? 0),
        lastMessagePreview: row.lastMessagePreview != null ? String(row.lastMessagePreview) : null,
        lastMessageAt: row.lastMessageAt ? new Date(row.lastMessageAt) : null,
        dmPeerName: row.dmPeerName != null ? String(row.dmPeerName) : null,
      };
    });
  },

  async updateMemberPrefs(
    conversationId: string,
    userId: string,
    data: { isPinned?: boolean; isArchived?: boolean; mutedUntil?: Date | null },
    conn?: Queryable,
  ) {
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (data.isPinned !== undefined) {
      sets.push("isPinned = ?");
      vals.push(data.isPinned);
    }
    if (data.isArchived !== undefined) {
      sets.push("isArchived = ?");
      vals.push(data.isArchived);
    }
    if (data.mutedUntil !== undefined) {
      sets.push("mutedUntil = ?");
      vals.push(data.mutedUntil);
    }
    if (!sets.length) return;
    await execute(
      `UPDATE \`ChatConversationMember\` SET ${sets.join(", ")} WHERE conversationId = ? AND userId = ?`,
      [...vals, conversationId, userId],
      conn,
    );
  },

  async getMembers(conversationId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT cm.*, u.fullName, u.email, u.role AS platformRole, u.avatarPath FROM \`ChatConversationMember\` cm
       INNER JOIN \`User\` u ON u.id = cm.userId WHERE cm.conversationId = ?`,
      [conversationId],
      conn,
    );
    return rows.map(mapConversationMember);
  },

  async markRead(conversationId: string, userId: string, conn?: Queryable) {
    await execute(
      `UPDATE \`ChatConversationMember\` SET lastReadAt = CURRENT_TIMESTAMP(3) WHERE conversationId = ? AND userId = ?`,
      [conversationId, userId],
      conn,
    );
  },

  async isMember(conversationId: string, userId: string, conn?: Queryable) {
    const rows = await query<RowDataPacket>(
      `SELECT 1 FROM \`ChatConversationMember\` WHERE conversationId = ? AND userId = ? LIMIT 1`,
      [conversationId, userId],
      conn,
    );
    return rows.length > 0;
  },

  async findByProjectId(projectId: string, conn?: Queryable) {
    const row = await queryOne<RowDataPacket>("SELECT * FROM `ChatConversation` WHERE projectId = ? LIMIT 1", [projectId], conn);
    return row ? mapConversation(row) : null;
  },

  /** Creates or updates the project team channel and syncs members from ProjectMember (+ creator). */
  async ensureProjectChannel(projectId: string, conn?: Queryable) {
    const project = await queryOne<RowDataPacket>("SELECT id, name, createdById FROM `Project` WHERE id = ? LIMIT 1", [projectId], conn);
    if (!project) return null;

    const name = String(project.name);
    const createdById = String(project.createdById);
    let conv = await this.findByProjectId(projectId, conn);
    let isNew = false;

    if (!conv) {
      const id = createId();
      const slug = `project:${projectId}`;
      await execute(
        `INSERT INTO \`ChatConversation\` (id, type, slug, name, description, createdById, projectId, createdAt, updatedAt)
         VALUES (?, 'CHANNEL', ?, ?, ?, ?, ?, NOW(3), NOW(3))`,
        [id, slug, name, `Team chat for ${name}`, createdById, projectId],
        conn,
      );
      conv = await this.findById(id, conn);
      isNew = true;
    } else {
      await execute(
        `UPDATE \`ChatConversation\` SET name = ?, description = ?, updatedAt = NOW(3) WHERE projectId = ?`,
        [name, `Team chat for ${name}`, projectId],
        conn,
      );
      conv = await this.findByProjectId(projectId, conn);
    }

    if (!conv) return null;
    const convId = conv.id;

    const members = await projectMembers.findByProjectId(projectId, conn);
    const userIds = new Set<string>([createdById]);
    for (const m of members) userIds.add(m.userId);

    const currentRows = await query<RowDataPacket>(
      `SELECT userId FROM \`ChatConversationMember\` WHERE conversationId = ?`,
      [convId],
      conn,
    );
    const current = new Set(currentRows.map((r) => String(r.userId)));

    for (const uid of userIds) {
      if (!current.has(uid)) {
        await this.addMember(convId, uid, uid === createdById ? "OWNER" : "MEMBER", conn);
      }
    }
    await this.setMemberRole(convId, createdById, "OWNER", conn);

    for (const uid of current) {
      if (!userIds.has(uid)) await this.removeMember(convId, uid, conn);
    }

    if (isNew) {
      const countRow = await queryOne<RowDataPacket>(
        `SELECT COUNT(*) AS c FROM \`ChatMessage\` WHERE conversationId = ? AND deletedAt IS NULL`,
        [convId],
        conn,
      );
      if (Number(countRow?.c ?? 0) === 0) {
        await chatMessages.create(
          {
            conversationId: convId,
            senderId: createdById,
            body: `Welcome to **${name}** project chat. Share updates, files, and decisions with the team here.`,
            messageType: "SYSTEM",
            metadata: { projectChannelWelcome: true },
          },
          conn,
        );
      }
    }

    return this.findById(convId, conn);
  },
};
