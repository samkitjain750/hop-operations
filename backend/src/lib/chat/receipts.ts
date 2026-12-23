import { db } from "@/lib/db.js";
import { query } from "@/lib/db/connection.js";
import type { RowDataPacket } from "mysql2";
import { emitToConversation } from "@/lib/socket.js";

export async function emitReceiptUpdates(conversationId: string, messageIds: string[]) {
  const unique = [...new Set(messageIds)];
  for (const messageId of unique) {
    const receiptStatus = await db.chatMessageReceipt.getStatusForMessage(messageId);
    emitToConversation(conversationId, "chat:receipt", { conversationId, messageId, receiptStatus });
  }
}

export async function messageIdsFromOthers(conversationId: string, readerId: string) {
  const rows = await query<RowDataPacket>(
    `SELECT id FROM \`ChatMessage\` WHERE conversationId = ? AND senderId != ? AND deletedAt IS NULL`,
    [conversationId, readerId],
  );
  return rows.map((r) => String(r.id));
}

export async function markConversationRead(conversationId: string, userId: string) {
  await db.conversation.markRead(conversationId, userId);
  await db.chatMessageReceipt.markSeenForConversation(conversationId, userId);
  const ids = await messageIdsFromOthers(conversationId, userId);
  await emitReceiptUpdates(conversationId, ids);
}
