import { db } from "@/lib/db.js";

type ActivityInput = {
  userId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown>;
};

/** Record who did what. Never throws: logging must not break the request that triggered it. */
export async function logActivity(input: ActivityInput) {
  try {
    await db.activityLog.create({
      data: {
        userId: input.userId,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        metadata: input.metadata,
      },
    });
  } catch (error) {
    console.error("[activity] failed to record", input.action, error);
  }
}
