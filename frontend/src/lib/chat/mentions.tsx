export type MentionableUser = { id: string; fullName: string; email: string; avatarPath?: string | null };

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

/** Active @mention query at cursor, if any. */
export function getMentionQuery(text: string, cursor: number) {
  const before = text.slice(0, cursor);
  const match = before.match(/@([\w.]*)$/);
  if (!match) return null;
  return { query: match[1], start: cursor - match[0].length };
}

export function renderMessageWithMentions(body: string, opts?: { onDark?: boolean }) {
  const parts = body.split(/(@[\w.]+)/g);
  return parts.map((part, index) =>
    part.startsWith("@") ? (
      <span
        key={`${index}-${part}`}
        className={opts?.onDark ? "font-semibold text-hop-mint" : "font-semibold text-hop-forest"}
      >
        {part}
      </span>
    ) : (
      <span key={`${index}-t`}>{part}</span>
    ),
  );
}
