import { db } from "@/lib/db.js";

export async function logChatModeration(args: {
  actorId: string;
  action: string;
  conversationId?: string | null;
  messageId?: string | null;
  targetUserId?: string | null;
  metadata?: Record<string, unknown> | null;
}) {
  await db.chatModerationLog.create(args);
  await db.activityLog.create({
    data: {
      userId: args.actorId,
      action: args.action,
      entityType: "CHAT",
      entityId: args.conversationId ?? args.messageId ?? args.targetUserId ?? null,
      metadata: args.metadata ?? null,
    },
  });
}
