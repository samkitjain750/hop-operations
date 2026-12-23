import { createId } from "@/lib/db/connection.js";

export type PollOption = { id: string; text: string };

export function buildPollOptions(raw: unknown): PollOption[] {
  if (!Array.isArray(raw)) return [];
  const options: PollOption[] = [];
  for (const item of raw.slice(0, 8)) {
    const text =
      typeof item === "string"
        ? item.trim()
        : item && typeof item === "object" && "text" in item
          ? String((item as { text: unknown }).text).trim()
          : "";
    if (!text || text.length > 120) continue;
    options.push({ id: createId(), text });
  }
  return options;
}

export function normalizePollVote(
  votes: unknown,
  userId: string,
  optionId: string,
  validOptionIds: Set<string>,
): Record<string, string> {
  const next: Record<string, string> = {};
  if (votes && typeof votes === "object" && !Array.isArray(votes)) {
    for (const [uid, oid] of Object.entries(votes as Record<string, unknown>)) {
      if (typeof oid === "string" && validOptionIds.has(oid)) next[uid] = oid;
    }
  }
  if (validOptionIds.has(optionId)) next[userId] = optionId;
  return next;
}
