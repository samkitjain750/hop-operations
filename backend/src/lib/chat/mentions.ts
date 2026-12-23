export type MentionableUser = { id: string; fullName: string; email: string };

/** Handles users can type after @ (first name, full name compact, email local-part). */
export function mentionHandlesForUser(user: MentionableUser) {
  const handles = new Set<string>();
  const first = user.fullName.trim().split(/\s+/)[0]?.toLowerCase();
  if (first) handles.add(first);
  const compact = user.fullName.replace(/\s+/g, "").toLowerCase();
  if (compact) handles.add(compact);
  const emailLocal = user.email.split("@")[0]?.toLowerCase();
  if (emailLocal) handles.add(emailLocal);
  return [...handles];
}

export function primaryMentionHandle(user: MentionableUser) {
  return user.email.split("@")[0]?.toLowerCase() || mentionHandlesForUser(user)[0] || "user";
}

export function parseMentionUserIds(body: string, users: MentionableUser[]) {
  const lower = body.toLowerCase();
  const mentioned = new Set<string>();
  for (const user of users) {
    for (const handle of mentionHandlesForUser(user)) {
      if (handle && lower.includes(`@${handle}`)) mentioned.add(user.id);
    }
  }
  return [...mentioned];
}

export function filterMentionCandidates(query: string, users: MentionableUser[], excludeUserId?: string) {
  const q = query.toLowerCase();
  return users
    .filter((u) => u.id !== excludeUserId)
    .filter((u) => {
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        mentionHandlesForUser(u).some((h) => h.startsWith(q) || h.includes(q))
      );
    })
    .slice(0, 8);
}
