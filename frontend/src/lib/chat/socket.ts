import { io, type Socket } from "socket.io-client";

let socket: Socket | null = null;

export function getChatSocket() {
  if (!socket) {
    socket = io(import.meta.env.VITE_API_URL || undefined, {
      path: "/socket.io",
      withCredentials: true,
      transports: ["websocket", "polling"],
    });
  }
  return socket;
}

type ChatSocketHandlers = {
  onMessage?: (p: { conversationId: string; message: unknown }) => void;
  onUpdated?: (p: { message: unknown }) => void;
  onDeleted?: (p: { messageId: string }) => void;
  onReaction?: (p: { message: unknown }) => void;
  onRead?: (p: { conversationId: string; userId: string; lastReadAt: string }) => void;
  onReceipt?: (p: { conversationId: string; messageId: string; receiptStatus: { recipientCount: number; deliveredCount: number; seenCount: number } }) => void;
  onTyping?: (p: { conversationId: string; userId: string; typing: boolean }) => void;
  onInbox?: (p: { conversationId: string; unreadCount?: number; preview?: string }) => void;
  onStatusUpdate?: () => void;
};

/** Subscribe once per mount — call returned cleanup on unmount to avoid duplicate events. */
export function bindChatSocket(handlers: ChatSocketHandlers) {
  const s = getChatSocket();
  const { onMessage, onUpdated, onDeleted, onReaction, onRead, onReceipt, onTyping, onInbox, onStatusUpdate } = handlers;
  if (onMessage) s.on("chat:message", onMessage);
  if (onUpdated) s.on("chat:message:updated", onUpdated);
  if (onDeleted) s.on("chat:message:deleted", onDeleted);
  if (onReaction) s.on("chat:reaction", onReaction);
  if (onRead) s.on("chat:read", onRead);
  if (onReceipt) s.on("chat:receipt", onReceipt);
  if (onTyping) s.on("typing:update", onTyping);
  if (onInbox) s.on("chat:inbox", onInbox);
  if (onStatusUpdate) s.on("status:update", onStatusUpdate);
  return () => {
    if (onMessage) s.off("chat:message", onMessage);
    if (onUpdated) s.off("chat:message:updated", onUpdated);
    if (onDeleted) s.off("chat:message:deleted", onDeleted);
    if (onReaction) s.off("chat:reaction", onReaction);
    if (onRead) s.off("chat:read", onRead);
    if (onReceipt) s.off("chat:receipt", onReceipt);
    if (onTyping) s.off("typing:update", onTyping);
    if (onInbox) s.off("chat:inbox", onInbox);
    if (onStatusUpdate) s.off("status:update", onStatusUpdate);
  };
}

export function joinConversation(id: string) {
  getChatSocket().emit("conversation:join", id);
}

export function leaveConversation(id: string) {
  getChatSocket().emit("conversation:leave", id);
}

export function emitTyping(id: string, typing: boolean) {
  getChatSocket().emit(typing ? "typing:start" : "typing:stop", { conversationId: id });
}
