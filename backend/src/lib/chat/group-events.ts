import { db } from "@/lib/db.js";
import { emitToConversation } from "@/lib/socket.js";

export type GroupMembershipEvent = "created" | "added" | "removed" | "left" | "owner_changed";

async function userName(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { fullName: true } });
  return user?.fullName?.trim() || "Someone";
}

function membershipBody(
  event: GroupMembershipEvent,
  actorName: string,
  targetName: string,
  groupName?: string,
) {
  switch (event) {
    case "created":
      return groupName ? `${actorName} created group "${groupName}"` : `${actorName} created this group`;
    case "added":
      return `${actorName} added ${targetName}`;
    case "removed":
      return `${actorName} removed ${targetName}`;
    case "left":
      return `${targetName} left`;
    case "owner_changed":
      return `${targetName} is now a group owner`;
    default:
      return "";
  }
}

export async function emitGroupMembershipEvent(args: {
  conversationId: string;
  actorId: string;
  targetUserId: string;
  event: GroupMembershipEvent;
  groupName?: string;
}) {
  const [actorName, targetName] = await Promise.all([
    userName(args.actorId),
    userName(args.targetUserId),
  ]);
  const body = membershipBody(args.event, actorName, targetName, args.groupName);
  if (!body) return null;

  const message = await db.chatMessage.create({
    conversationId: args.conversationId,
    senderId: args.actorId,
    body,
    messageType: "SYSTEM",
    metadata: {
      groupEvent: args.event,
      actorId: args.actorId,
      targetUserId: args.targetUserId,
    },
  });
  emitToConversation(args.conversationId, "chat:message", { conversationId: args.conversationId, message });
  return message;
}
