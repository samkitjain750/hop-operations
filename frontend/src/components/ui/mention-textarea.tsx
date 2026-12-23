import * as React from "react";
import { createPortal } from "react-dom";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch, apiUrl } from "@/lib/api";
import {
  filterMentionCandidates,
  getMentionQuery,
  primaryMentionHandle,
  type MentionableUser,
} from "@/lib/chat/mentions";
import { cn } from "@/lib/utils";

let contactsCache: MentionableUser[] | null = null;
let contactsPromise: Promise<MentionableUser[]> | null = null;

function loadMentionableUsers(): Promise<MentionableUser[]> {
  if (contactsCache) return Promise.resolve(contactsCache);
  if (!contactsPromise) {
    contactsPromise = apiFetch("/api/chat/contacts", { credentials: "include", cache: "no-store" })
      .then((res) => res.json())
      .then((body) => {
        const list = body?.success && Array.isArray(body.data) ? (body.data as MentionableUser[]) : [];
        contactsCache = list;
        return list;
      })
      .catch(() => {
        contactsPromise = null;
        return [] as MentionableUser[];
      });
  }
  return contactsPromise;
}

function initials(name: string) {
  return name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

type MentionTextareaProps = Omit<React.ComponentProps<"textarea">, "value" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Only these user ids can be mentioned (e.g. the task team). Omit to allow everyone. */
  allowedUserIds?: string[];
};

/** Textarea that shows a teammate picker when typing `@`. */
export function MentionTextarea({
  value,
  onValueChange,
  allowedUserIds,
  className,
  onKeyDown,
  ...props
}: MentionTextareaProps) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  const wrapRef = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState<{ left: number; top?: number; bottom?: number; width: number } | null>(null);
  const [users, setUsers] = React.useState<MentionableUser[]>(contactsCache ?? []);
  const [anchor, setAnchor] = React.useState<{ start: number; query: string } | null>(null);
  const [index, setIndex] = React.useState(0);

  React.useEffect(() => {
    let alive = true;
    void loadMentionableUsers().then((list) => {
      if (alive) setUsers(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  const pool = React.useMemo(() => {
    if (!allowedUserIds) return users;
    const allowed = new Set(allowedUserIds);
    return users.filter((u) => allowed.has(u.id));
  }, [users, allowedUserIds]);

  const suggestions = React.useMemo(
    () => (anchor ? filterMentionCandidates(anchor.query, pool) : []),
    [anchor, pool],
  );
  const open = Boolean(anchor && suggestions.length > 0);

  // Float the list above or below the field (whichever has room) so no parent can clip it.
  React.useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const needed = Math.min(suggestions.length, 5) * 52 + 40;
      const above = r.top;
      const below = window.innerHeight - r.bottom;
      const width = Math.min(Math.max(r.width, 220), 320);
      const left = Math.min(Math.max(r.left, 8), window.innerWidth - width - 8);
      if (above >= needed || above >= below) {
        setPos({ left, width, bottom: window.innerHeight - r.top + 4 });
      } else {
        setPos({ left, width, top: r.bottom + 4 });
      }
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, suggestions.length]);

  React.useEffect(() => {
    setIndex(0);
  }, [anchor?.start, anchor?.query, suggestions.length]);

  function sync(text: string, cursor: number) {
    const m = getMentionQuery(text, cursor);
    setAnchor(m ? { start: m.start, query: m.query } : null);
  }

  function pick(user: MentionableUser) {
    if (!anchor) return;
    const el = ref.current;
    const cursor = el?.selectionStart ?? value.length;
    const handle = primaryMentionHandle(user);
    const before = value.slice(0, anchor.start);
    const after = value.slice(cursor);
    const next = `${before}@${handle} ${after}`;
    onValueChange(next);
    setAnchor(null);
    const caret = before.length + handle.length + 2;
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(caret, caret);
    });
  }

  return (
    <div ref={wrapRef} className="w-full">
      {open && pos
        ? createPortal(
            <div
              style={{ position: "fixed", left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width }}
              className="z-[300] overflow-hidden rounded-xl border border-hop-ink/10 bg-hop-white shadow-xl"
            >
              <p className="border-b border-hop-ink/10 px-3 py-1.5 text-xs font-medium text-hop-slate">
            Mention a teammate
          </p>
          <ul className="hop-scrollbar-hidden max-h-[17rem] overflow-y-auto py-1">
            {suggestions.map((user, i) => (
              <li key={user.id}>
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left transition-colors",
                    i === index ? "bg-hop-forest/10" : "hover:bg-hop-forest/5",
                  )}
                  onMouseEnter={() => setIndex(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(user);
                  }}
                >
                  <Avatar className="size-7">
                    {user.avatarPath ? (
                      <AvatarImage src={apiUrl(`/api/profile/avatar/${user.avatarPath}`)} alt={user.fullName} />
                    ) : null}
                    <AvatarFallback className="bg-hop-forest text-xs font-semibold text-white">
                      {initials(user.fullName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-hop-ink">{user.fullName}</span>
                    <span className="text-xs text-hop-forest">@{primaryMentionHandle(user)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
            </div>,
            document.body,
          )
        : null}
      <Textarea
        {...props}
        ref={ref}
        value={value}
        className={className}
        onChange={(e) => {
          onValueChange(e.target.value);
          sync(e.target.value, e.target.selectionStart);
        }}
        onClick={(e) => sync(value, e.currentTarget.selectionStart)}
        onBlur={(e) => {
          setAnchor(null);
          props.onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (open) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => (i + 1) % suggestions.length);
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
              return;
            }
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              const picked = suggestions[index];
              if (picked) pick(picked);
              return;
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setAnchor(null);
              return;
            }
          }
          onKeyDown?.(e);
        }}
      />
    </div>
  );
}
