import type { RowDataPacket } from "mysql2";
import { getAvatarUrl } from "@/lib/avatar.js";

export function bool(value: unknown) {
  return Boolean(value);
}

export function parseJson<T>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return null;
}

export function mapUser(row: RowDataPacket) {
  const avatarPath = row.avatarPath != null ? String(row.avatarPath) : null;
  return {
    id: String(row.id),
    email: String(row.email),
    passwordHash: row.passwordHash != null ? String(row.passwordHash) : undefined,
    fullName: String(row.fullName),
    avatarPath,
    avatarUrl: getAvatarUrl(avatarPath),
    role: row.role as "ADMIN" | "EMPLOYEE",
    isActive: bool(row.isActive),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export function mapEmployee(row: RowDataPacket, user?: RowDataPacket | null) {
  return {
    id: String(row.id),
    userId: String(row.userId),
    phone: row.phone != null ? String(row.phone) : null,
    department: row.department != null ? String(row.department) : null,
    designation: row.designation != null ? String(row.designation) : null,
    joiningDate: new Date(row.joiningDate),
    hourlyRate: row.hourlyRate != null ? Number(row.hourlyRate) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    user: user ? mapUser(user) : undefined,
  };
}

export function mapSubtask(row: RowDataPacket) {
  return {
    id: String(row.id),
    taskId: String(row.taskId),
    title: String(row.title),
    isDone: bool(row.isDone),
    timeTakenMinutes: Number(row.timeTakenMinutes ?? 0),
    sortOrder: Number(row.sortOrder ?? 0),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export function mapTask(
  row: RowDataPacket,
  assignee?: RowDataPacket | null,
  project?: RowDataPacket | null,
  subtasks?: ReturnType<typeof mapSubtask>[],
) {
  return {
    id: String(row.id),
    title: String(row.title),
    description: row.description != null ? String(row.description) : null,
    status: row.status as "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE",
    priority: row.priority as "LOW" | "MEDIUM" | "HIGH" | "URGENT",
    timeTakenMinutes: Number(row.timeTakenMinutes ?? 0),
    estimatedHours: row.estimatedHours != null ? Number(row.estimatedHours) : null,
    completedAt: row.completedAt ? new Date(row.completedAt) : null,
    reminderOneDaySent: bool(row.reminderOneDaySent),
    reminderTwoDaySent: bool(row.reminderTwoDaySent),
    reminderOverdueSent: bool(row.reminderOverdueSent),
    dueDate: row.dueDate ? new Date(row.dueDate) : null,
    projectId: row.projectId != null ? String(row.projectId) : null,
    assigneeId: row.assigneeId != null ? String(row.assigneeId) : null,
    createdById: String(row.createdById),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    assignee: assignee ? mapUser(assignee) : null,
    project: project
      ? {
          id: String(project.id),
          name: String(project.name),
        }
      : null,
    subtasks: subtasks ?? [],
    progress: Number(row.progress ?? 0),
    commentCount: Number(row.commentCount ?? 0),
    attachmentCount: Number(row.attachmentCount ?? 0),
    collaboratorCount: Number(row.collaboratorCount ?? 0),
  };
}

export function mapProject(row: RowDataPacket) {
  return {
    id: String(row.id),
    name: String(row.name),
    description: row.description != null ? String(row.description) : null,
    clientName: row.clientName != null ? String(row.clientName) : null,
    clientEmail: row.clientEmail != null ? String(row.clientEmail) : null,
    startDate: row.startDate ? new Date(row.startDate) : null,
    endDate: row.endDate ? new Date(row.endDate) : null,
    progress: Number(row.progress),
    reminderOneDaySent: bool(row.reminderOneDaySent),
    reminderTwoDaySent: bool(row.reminderTwoDaySent),
    status: row.status as "PLANNING" | "ACTIVE" | "ON_HOLD" | "COMPLETED" | "CANCELLED",
    paymentStatus: row.paymentStatus as "PENDING" | "PARTIAL" | "PAID" | "OVERDUE",
    budget: row.budget != null ? Number(row.budget) : null,
    createdById: String(row.createdById),
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export function mapAttendance(row: RowDataPacket, employee?: RowDataPacket | null, user?: RowDataPacket | null) {
  return {
    id: String(row.id),
    employeeId: String(row.employeeId),
    checkInAt: new Date(row.checkInAt),
    checkOutAt: row.checkOutAt ? new Date(row.checkOutAt) : null,
    breakStartAt: row.breakStartAt ? new Date(row.breakStartAt) : null,
    breakEndAt: row.breakEndAt ? new Date(row.breakEndAt) : null,
    totalMinutes: row.totalMinutes != null ? Number(row.totalMinutes) : null,
    overtimeHours: row.overtimeHours != null ? Number(row.overtimeHours) : null,
    status: row.status as "PRESENT" | "LATE" | "ABSENT" | "HOLIDAY" | "ON_BREAK" | "REMOTE",
    location: row.location != null ? String(row.location) : null,
    notes: row.notes != null ? String(row.notes) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    employee:
      employee && user
        ? {
            ...mapEmployee(employee),
            user: { id: String(user.id), fullName: String(user.fullName), email: String(user.email) },
          }
        : undefined,
  };
}

export function mapNotification(row: RowDataPacket) {
  return {
    id: String(row.id),
    userId: String(row.userId),
    taskId: row.taskId != null ? String(row.taskId) : null,
    title: String(row.title),
    message: String(row.message),
    type: row.type as "INFO" | "SUCCESS" | "WARNING" | "ERROR",
    isRead: bool(row.isRead),
    createdAt: new Date(row.createdAt),
  };
}

export function mapFinance(row: RowDataPacket) {
  return {
    id: String(row.id),
    type: row.type as "INCOME" | "EXPENSE",
    category: String(row.category),
    amount: Number(row.amount),
    note: row.note != null ? String(row.note) : null,
    happenedAt: new Date(row.happenedAt),
    createdById: String(row.createdById),
    createdAt: new Date(row.createdAt),
  };
}

export function mapConversation(row: RowDataPacket) {
  return {
    id: String(row.id),
    type: row.type as "CHANNEL" | "DM" | "INBOX",
    slug: row.slug != null ? String(row.slug) : null,
    name: String(row.name),
    description: row.description != null ? String(row.description) : null,
    createdById: row.createdById != null ? String(row.createdById) : null,
    iconPath: row.iconPath != null ? String(row.iconPath) : null,
    bannerPath: row.bannerPath != null ? String(row.bannerPath) : null,
    projectId: row.projectId != null ? String(row.projectId) : null,
    postPolicy: (row.postPolicy ?? "OPEN") as "OPEN" | "ADMINS_ONLY" | "ANNOUNCEMENTS",
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
  };
}

export function mapConversationMember(row: RowDataPacket) {
  return {
    conversationId: String(row.conversationId),
    userId: String(row.userId),
    memberRole: (row.memberRole ?? "MEMBER") as "MEMBER" | "ADMIN" | "OWNER",
    lastReadAt: row.lastReadAt ? new Date(row.lastReadAt) : null,
    joinedAt: new Date(row.joinedAt),
    user: {
      fullName: String(row.fullName ?? ""),
      email: String(row.email ?? ""),
      role: (row.platformRole ?? row.role) as "ADMIN" | "EMPLOYEE",
      avatarPath: row.avatarPath != null ? String(row.avatarPath) : null,
    },
  };
}

function parseJsonArray(value: unknown) {
  if (value == null) return [];
  if (typeof value === "string") {
    try {
      const p = JSON.parse(value);
      return Array.isArray(p) ? p : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value : [];
}

export function mapChatMessage(row: RowDataPacket) {
  return {
    id: String(row.id),
    conversationId: row.conversationId != null ? String(row.conversationId) : null,
    senderId: String(row.senderId),
    recipientId: row.recipientId != null ? String(row.recipientId) : null,
    body: String(row.body),
    messageType: (row.messageType ?? "TEXT") as
      | "TEXT"
      | "SYSTEM"
      | "FILE"
      | "VOICE"
      | "TASK_CARD"
      | "POLL"
      | "STICKER"
      | "REMINDER_CARD"
      | "PROJECT_CARD",
    replyToId: row.replyToId != null ? String(row.replyToId) : null,
    threadRootId: row.threadRootId != null ? String(row.threadRootId) : null,
    threadReplyCount: row.threadReplyCount != null ? Number(row.threadReplyCount) : 0,
    replyTo: row.replyToId
      ? {
          id: String(row.replyToId),
          body: String(row.replyToBody ?? ""),
          senderFullName: String(row.replyToSenderFullName ?? ""),
        }
      : null,
    editedAt: row.editedAt ? new Date(row.editedAt) : null,
    deletedAt: row.deletedAt ? new Date(row.deletedAt) : null,
    isPinned: bool(row.isPinned),
    metadata: parseJson(row.metadata),
    createdAt: new Date(row.createdAt),
    sender: {
      fullName: String(row.senderFullName ?? ""),
      email: String(row.senderEmail ?? ""),
      avatarPath: row.senderAvatarPath != null ? String(row.senderAvatarPath) : null,
    },
    reactions: parseJsonArray(row.reactionsJson) as Array<{ userId: string; emoji: string; fullName?: string }>,
    attachments: row.deletedAt
      ? []
      : (parseJsonArray(row.attachmentsJson) as Array<{
          id: string;
          fileName: string;
          mimeType: string;
          sizeBytes: number;
          storagePath: string;
        }>),
  };
}

export function mapLeaveRequest(row: RowDataPacket) {
  return {
    id: String(row.id),
    userId: String(row.userId),
    fromDate: String(row.fromDate).slice(0, 10),
    toDate: String(row.toDate).slice(0, 10),
    reason: String(row.reason),
    status: row.status as "PENDING" | "APPROVED" | "REJECTED",
    reviewedById: row.reviewedById != null ? String(row.reviewedById) : null,
    reviewedAt: row.reviewedAt ? new Date(row.reviewedAt) : null,
    createdAt: new Date(row.createdAt),
    updatedAt: new Date(row.updatedAt),
    user: {
      fullName: String(row.userFullName ?? ""),
      email: String(row.userEmail ?? ""),
    },
  };
}

export function mapActivityLog(row: RowDataPacket, user?: RowDataPacket | null) {
  return {
    id: String(row.id),
    userId: row.userId != null ? String(row.userId) : null,
    action: String(row.action),
    entityType: String(row.entityType),
    entityId: row.entityId != null ? String(row.entityId) : null,
    metadata: parseJson(row.metadata),
    createdAt: new Date(row.createdAt),
    user: user ? { id: String(user.id), fullName: String(user.fullName), email: String(user.email) } : null,
  };
}
