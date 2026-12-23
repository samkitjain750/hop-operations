import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { verifyJwt } from "@/lib/auth/jwt.js";
import { AUTH_COOKIE } from "@/lib/session.js";
import { db } from "@/lib/db.js";
import { emitReceiptUpdates, messageIdsFromOthers } from "@/lib/chat/receipts.js";

let io: Server | null = null;
const onlineUsers = new Map<string, Set<string>>();
const taskRoomMembers = new Map<string, Set<string>>();
const projectRoomMembers = new Map<string, Set<string>>();

export function isUserOnline(userId: string) {
  return onlineUsers.has(userId);
}

export function getOnlineUserIds() {
  return [...onlineUsers.keys()];
}

export function initSocket(server: HttpServer) {
  const origin = process.env.FRONTEND_URL ?? "http://localhost:3022";
  io = new Server(server, { cors: { origin, credentials: true }, path: "/socket.io" });

  io.use(async (socket, next) => {
    try {
      const raw = socket.handshake.headers.cookie ?? "";
      const parsed = Object.fromEntries(
        raw.split(";").map((part) => {
          const idx = part.indexOf("=");
          if (idx < 0) return ["", ""];
          return [part.slice(0, idx).trim(), decodeURIComponent(part.slice(idx + 1).trim())];
        }),
      );
      const token = parsed[AUTH_COOKIE];
      if (!token) return next(new Error("Unauthorized"));
      const session = verifyJwt(token);
      const user = await db.user.findUnique({ where: { id: session.sub }, select: { isActive: true } });
      if (!user?.isActive) return next(new Error("Unauthorized"));
      socket.data.userId = session.sub;
      next();
    } catch {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = socket.data.userId as string;
    if (!onlineUsers.has(userId)) onlineUsers.set(userId, new Set());
    onlineUsers.get(userId)!.add(socket.id);
    socket.join(`user:${userId}`);
    io!.emit("presence:update", { userId, online: true });

    socket.on("conversation:join", async (conversationId: string) => {
      if (!(await db.conversation.isMember(conversationId, userId))) return;
      socket.join(`conversation:${conversationId}`);
      await db.chatMessageReceipt.markDeliveredForConversation(conversationId, userId);
      const ids = await messageIdsFromOthers(conversationId, userId);
      await emitReceiptUpdates(conversationId, ids);
    });

    socket.on("conversation:leave", (conversationId: string) => socket.leave(`conversation:${conversationId}`));

    socket.on("typing:start", ({ conversationId }: { conversationId: string }) => {
      socket.to(`conversation:${conversationId}`).emit("typing:update", { conversationId, userId, typing: true });
    });

    socket.on("typing:stop", ({ conversationId }: { conversationId: string }) => {
      socket.to(`conversation:${conversationId}`).emit("typing:update", { conversationId, userId, typing: false });
    });

    socket.on("task:join", (taskId: string) => {
      if (!taskId) return;
      socket.join(`task:${taskId}`);
      if (!taskRoomMembers.has(taskId)) taskRoomMembers.set(taskId, new Set());
      taskRoomMembers.get(taskId)!.add(userId);
      io!.to(`task:${taskId}`).emit("task:presence", { taskId, onlineUserIds: [...taskRoomMembers.get(taskId)!] });
    });

    socket.on("task:leave", (taskId: string) => {
      if (!taskId) return;
      socket.leave(`task:${taskId}`);
      taskRoomMembers.get(taskId)?.delete(userId);
      io!.to(`task:${taskId}`).emit("task:presence", { taskId, onlineUserIds: [...(taskRoomMembers.get(taskId) ?? [])] });
    });

    socket.on("task:typing:start", ({ taskId }: { taskId: string }) => {
      socket.to(`task:${taskId}`).emit("task:typing", { taskId, userId, typing: true });
    });

    socket.on("task:typing:stop", ({ taskId }: { taskId: string }) => {
      socket.to(`task:${taskId}`).emit("task:typing", { taskId, userId, typing: false });
    });

    socket.on("project:join", (projectId: string) => {
      if (!projectId) return;
      socket.join(`project:${projectId}`);
      if (!projectRoomMembers.has(projectId)) projectRoomMembers.set(projectId, new Set());
      projectRoomMembers.get(projectId)!.add(userId);
      io!.to(`project:${projectId}`).emit("project:presence", {
        projectId,
        onlineUserIds: [...projectRoomMembers.get(projectId)!],
      });
    });

    socket.on("project:leave", (projectId: string) => {
      if (!projectId) return;
      socket.leave(`project:${projectId}`);
      projectRoomMembers.get(projectId)?.delete(userId);
      io!.to(`project:${projectId}`).emit("project:presence", {
        projectId,
        onlineUserIds: [...(projectRoomMembers.get(projectId) ?? [])],
      });
    });

    socket.on("project:typing:start", ({ projectId }: { projectId: string }) => {
      socket.to(`project:${projectId}`).emit("project:typing", { projectId, userId, typing: true });
    });

    socket.on("project:typing:stop", ({ projectId }: { projectId: string }) => {
      socket.to(`project:${projectId}`).emit("project:typing", { projectId, userId, typing: false });
    });

    socket.on("disconnect", () => {
      for (const [taskId, members] of taskRoomMembers) {
        if (members.delete(userId)) {
          io!.to(`task:${taskId}`).emit("task:presence", { taskId, onlineUserIds: [...members] });
        }
      }
      for (const [projectId, members] of projectRoomMembers) {
        if (members.delete(userId)) {
          io!.to(`project:${projectId}`).emit("project:presence", { projectId, onlineUserIds: [...members] });
        }
      }
      onlineUsers.get(userId)?.delete(socket.id);
      if (!onlineUsers.get(userId)?.size) {
        onlineUsers.delete(userId);
        io!.emit("presence:update", { userId, online: false });
      }
    });
  });

  return io;
}

export function getIo() {
  return io;
}

export function emitToConversation(conversationId: string, event: string, payload: unknown) {
  io?.to(`conversation:${conversationId}`).emit(event, payload);
}

export function emitToTask(taskId: string, event: string, payload: unknown) {
  io?.to(`task:${taskId}`).emit(event, payload);
}

export function getOnlineUserIdsForTask(taskId: string) {
  return [...(taskRoomMembers.get(taskId) ?? [])];
}

export function emitToProject(projectId: string, event: string, payload: unknown) {
  io?.to(`project:${projectId}`).emit(event, payload);
}

export function emitToUser(userId: string, event: string, payload: unknown) {
  io?.to(`user:${userId}`).emit(event, payload);
}

export function emitStatusUpdate(payload: unknown) {
  io?.emit("status:update", payload);
}

export function getOnlineUserIdsForProject(projectId: string) {
  return [...(projectRoomMembers.get(projectId) ?? [])];
}
