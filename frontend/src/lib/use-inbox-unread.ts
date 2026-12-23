import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";
import { bindChatSocket } from "@/lib/chat/socket";

let unread = 0;
let subscribers = 0;
let timer: ReturnType<typeof setInterval> | null = null;
let unbindSocket: (() => void) | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

/** Fetch the current unread count. Called on a 30s timer, on socket pushes and after inbox changes. */
export function refreshInboxUnread() {
  void apiFetch("/api/chat/inbox-summary", { credentials: "include", cache: "no-store" })
    .then((r) => (r.status === 401 ? null : r.json()))
    .then((body) => {
      if (!body?.success) return;
      const next = Number(body.data?.inboxUnread ?? 0);
      if (next !== unread) {
        unread = next;
        emit();
      }
    })
    .catch(() => undefined);
}

/** Set the count directly when a page already knows it (e.g. right after Mark all read). */
export function setInboxUnread(next: number) {
  if (next === unread) return;
  unread = next;
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Unread inbox count shared by the sidebar, bottom tabs and Inbox page. One poll serves every consumer. */
export function useInboxUnread(): number {
  useEffect(() => {
    subscribers += 1;
    if (subscribers === 1) {
      refreshInboxUnread();
      timer = setInterval(refreshInboxUnread, 30000);
      unbindSocket = bindChatSocket({ onInbox: refreshInboxUnread });
    }
    return () => {
      subscribers -= 1;
      if (subscribers === 0) {
        if (timer) clearInterval(timer);
        timer = null;
        unbindSocket?.();
        unbindSocket = null;
      }
    };
  }, []);

  return useSyncExternalStore(subscribe, () => unread, () => 0);
}
