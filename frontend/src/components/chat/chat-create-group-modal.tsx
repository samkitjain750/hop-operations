import { FormEvent, useEffect, useMemo, useState } from "react";
import { Loader2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { apiJson } from "@/lib/api";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/chat/groups";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/ui-helpers";
import { ChatModal, chatFieldLabel } from "@/components/chat/chat-modal";

type Contact = { id: string; fullName: string; email: string };

type GroupConversation = {
  id: string;
  name: string;
  slug: string | null;
  members?: unknown[];
};

type ChatCreateGroupModalProps = {
  open: boolean;
  contacts: Contact[];
  onClose: () => void;
  onCreated: (conversation: GroupConversation) => void;
};

export function ChatCreateGroupModal({ open, contacts, onClose, onCreated }: ChatCreateGroupModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setPicked([]);
    setSearch("");
    setError(null);
  }, [open]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return contacts.filter((c) => !q || c.fullName.toLowerCase().includes(q) || c.email.toLowerCase().includes(q));
  }, [contacts, search]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("Group name is required");
      return;
    }
    if (name.trim().length > GROUP_NAME_MAX_LENGTH) {
      setError(`Group name cannot exceed ${GROUP_NAME_MAX_LENGTH} characters`);
      return;
    }
    setSaving(true);
    setError(null);
    const { body } = await apiJson<GroupConversation>("/api/chat/conversations/groups", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: name.trim(), description: description.trim() || null, memberIds: picked }),
    });
    setSaving(false);
    if (body.success && body.data) {
      onCreated(body.data);
      onClose();
    } else {
      setError(body.message ?? "Could not create group");
    }
  }

  function toggleMember(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  return (
    <ChatModal open={open} onClose={onClose} title="New group" icon={<Users className="h-4 w-4" aria-hidden />}>
      <form onSubmit={(e) => void handleSubmit(e)} className="flex min-h-0 flex-1 flex-col">
        <div className="space-y-4 overflow-y-auto p-5">
          <div>
            <label htmlFor="chat-group-name" className={chatFieldLabel}>Name</label>
            <Input
              id="chat-group-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Design squad"
              maxLength={GROUP_NAME_MAX_LENGTH}
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="chat-group-description" className={chatFieldLabel}>Description</label>
            <Textarea
              id="chat-group-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional"
              rows={2}
              className="resize-none"
            />
          </div>
          <div>
            <label htmlFor="chat-group-search" className={chatFieldLabel}>Add members</label>
            <Input
              id="chat-group-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search people…"
              className="mb-2"
            />
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-hop-ink/10 bg-hop-paper p-1">
              {filtered.map((c) => {
                const selected = picked.includes(c.id);
                return (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => toggleMember(c.id)}
                      aria-pressed={selected}
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left transition",
                        selected ? "bg-hop-mint/40 ring-1 ring-hop-forest/30" : "hover:bg-hop-white",
                      )}
                    >
                      <Avatar size="sm">
                        <AvatarFallback className="text-xs">{initials(c.fullName)}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0 flex-1 truncate text-sm text-hop-ink">{c.fullName}</span>
                      {selected ? <span className="text-xs font-medium text-hop-forest">Added</span> : null}
                    </button>
                  </li>
                );
              })}
              {!filtered.length ? <li className="px-3 py-4 text-center text-xs text-hop-slate">No matches</li> : null}
            </ul>
            {picked.length > 0 ? (
              <p className="mt-2 text-xs text-hop-slate">
                {picked.length} member{picked.length === 1 ? "" : "s"} selected
              </p>
            ) : null}
          </div>
          {error ? <p className="text-xs text-rose-700" role="alert">{error}</p> : null}
        </div>
        <div className="flex shrink-0 gap-2 border-t border-hop-ink/10 p-4">
          <Button type="button" variant="ghost" className="flex-1" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !name.trim()} className="flex-1 bg-hop-forest text-white">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Creating group" /> : "Create group"}
          </Button>
        </div>
      </form>
    </ChatModal>
  );
}
