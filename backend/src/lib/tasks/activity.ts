import { taskActivityLogs } from "@/lib/db/taskActivityLogs.js";
import { emitToTask } from "@/lib/socket.js";

export async function logTaskActivity(
  taskId: string,
  userId: string,
  action: string,
  metadata?: Record<string, unknown>,
) {
  const id = await taskActivityLogs.create({ taskId, userId, action, metadata: metadata ?? null });
  const payload = { id, taskId, userId, action, metadata: metadata ?? null, createdAt: new Date().toISOString() };
  emitToTask(taskId, "task:activity", payload);
  return payload;
}
