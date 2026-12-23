import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Settings, Shield, Trash2, Upload, UserMinus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { canManageChatGroup, canEditGroupProfile, GROUP_NAME_MAX_LENGTH, type ChatMemberRole, isCustomGroup } from "@/lib/chat/groups";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { initials } from "@/lib/ui-helpers";
import { ChatModal, chatFieldControl, chatFieldLabel } from "@/components/chat/chat-modal";

type Member = {
  userId: string;
  memberRole?: ChatMemberRole;
  user: { fullName: string; email: string; role?: string };
};

type GroupConversation = {
  id: string;
  name: string;
  description?: string | null;
  slug: string | null;
  iconUrl?: string | null;
  members?: Member[];
};

type Contact = { id: string; fullName: string; email: string };

type ChatGroupSettingsModalProps = {
  open: boolean;
  conversation: GroupConversation | null;
  meId: string;
  platformRole: string;
  contacts: Contact[];
  onClose: () => void;
  onUpdated: (conversation: GroupConversation) => void;
  onLeft: () => void;
};

const ROLE_LABEL: Record<ChatMemberRole, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
};

export function ChatGroupSettingsModal({
  open,
  conversation,
  meId,
  platformRole,
  contacts,
  onClose,
  onUpdated,
  onLeft,
}: ChatGroupSettingsModalProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);
  const [addUserId, setAddUserId] = useState("");
  const iconRef = useRef<HTMLInputElement>(null);

  const myRole = conversation?.members?.find((m) => m.userId === meId)?.memberRole ?? null;
  const canManage = conversation ? canManageChatGroup(conversation.slug, platformRole, myRole) : false;
  const canEditProfile = conversation
    ? canEditGroupProfile(conversation.slug, undefined, undefined)
    : false;

  useEffect(() => {
    if (!open || !conversation) return;
    setName(conversation.name);
    setDescription(conversation.description ?? "");
    setAddUserId("");
  }, [open, conversation]);

  const availableToAdd = useMemo(() => {
    const memberIds = new Set(conversation?.members?.map((m) => m.userId) ?? []);
    return contacts.filter((c) => !memberIds.has(c.id));
  }, [contacts, conversation?.members]);

  if (!open || !conversation || !isCustomGroup(conversation.slug)) return null;

  async function refresh() {
    const { body } = await apiJson<GroupConversation>(`/api/chat/conversations/${conversation!.id}`, {
      credentials: "include",
    });
    if (body.success && body.data) onUpdated(body.data);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!canEditProfile) return;
    if (!name.trim()) {
      toast.error("Group name is required");
      return;
    }
    if (name.trim().length > GROUP_NAME_MAX_LENGTH) {
      toast.error(`Group name cannot exceed ${GROUP_NAME_MAX_LENGTH} characters`);
      return;
    }
    setSaving(true);
    const { body } = await apiJson<GroupConversation>(`/api/chat/conversations/${conversation!.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ name: name.trim(), description: description.trim() || null }),
    });
    setSaving(false);
    if (body.success && body.data) {
      toast.success("Group updated");
      onUpdated(body.data);
    } else {
      toast.error(body.message ?? "Update failed");
    }
  }

  async function uploadIcon(file: File) {
    const fd = new FormData();
    fd.append("icon", file);
    const res = await apiFetch(`/api/chat/conversations/${conversation!.id}/icon`, {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    const json = await res.json();
    if (json?.success && json.data) {
      toast.success("Icon updated");
      onUpdated(json.data);
    } else {
      toast.error(json?.message ?? "Icon upload failed");
    }
  }

  async function addMember() {
    if (!addUserId) return;
    const { body } = await apiJson<{ members: Member[] }>(`/api/chat/conversations/${conversation!.id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ userId: addUserId }),
    });
    if (body.success) {
      toast.success("Member added");
      setAddUserId("");
      await refresh();
    } else {
      toast.error(body.message ?? "Could not add member");
    }
  }

  async function removeMember(userId: string) {
    const res = await apiFetch(`/api/chat/conversations/${conversation!.id}/members/${userId}`, {
      method: "DELETE",
      credentials: "include",
    });
    const json = await res.json();
    if (json?.success) {
      if (json.data?.left) {
        toast.success("Left group");
        onLeft();
        onClose();
      } else {
        toast.success("Member removed");
        await refresh();
      }
    } else {
      toast.error(json?.message ?? "Remove failed");
    }
  }

  async function setRole(userId: string, memberRole: ChatMemberRole) {
    const { body } = await apiJson<{ members: Member[] }>(
      `/api/chat/conversations/${conversation!.id}/members/${userId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ memberRole }),
      },
    );
    if (body.success) {
      toast.success("Role updated");
      await refresh();
    } else {
      toast.error(body.message ?? "Role update failed");
    }
  }

  const iconSrc = conversation.iconUrl ? apiUrl(conversation.iconUrl) : null;

  return (
    <ChatModal open={open} onClose={onClose} title="Group settings" icon={<Settings className="h-4 w-4" aria-hidden />}>
      <div className="flex-1 space-y-5 overflow-y-auto p-5">
        <div className="flex items-center gap-4">
          <Avatar className="h-16 w-16 ring-2 ring-hop-forest/20">
            {iconSrc ? <AvatarImage src={iconSrc} alt="" /> : null}
            <AvatarFallback className="text-lg">{initials(conversation.name)}</AvatarFallback>
          </Avatar>
          {canEditProfile ? (
            <>
              <input
                ref={iconRef}
                type="file"
                accept="image/*"
                className="hidden"
                aria-label="Upload group icon"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadIcon(f);
                  e.target.value = "";
                }}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => iconRef.current?.click()}>
                <Upload className="mr-1 h-3.5 w-3.5" aria-hidden />
                Change icon
              </Button>
            </>
          ) : null}
        </div>

        {canEditProfile ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3">
            <div>
              <label htmlFor="chat-group-settings-name" className={chatFieldLabel}>Name</label>
              <Input
                id="chat-group-settings-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={GROUP_NAME_MAX_LENGTH}
              />
            </div>
            <div>
              <label htmlFor="chat-group-settings-description" className={chatFieldLabel}>Description</label>
              <Textarea
                id="chat-group-settings-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
                className="resize-none"
              />
            </div>
            <Button type="submit" disabled={saving} className="bg-hop-forest text-white">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-label="Saving" /> : "Save details"}
            </Button>
          </form>
        ) : (
          <div>
            <p className="text-sm font-medium text-hop-ink">{conversation.name}</p>
            {conversation.description ? <p className="mt-1 text-xs text-hop-slate">{conversation.description}</p> : null}
          </div>
        )}

        <section>
          <h4 className="mb-2 text-xs font-medium text-hop-slate">Members</h4>
          <ul className="space-y-1">
            {(conversation.members ?? []).map((m) => (
              <li
                key={m.userId}
                className="flex items-center gap-2 rounded-xl border border-hop-ink/10 bg-hop-paper px-3 py-2"
              >
                <Avatar size="sm">
                  <AvatarFallback className="text-xs">{initials(m.user.fullName)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-hop-ink">
                    {m.user.fullName}
                    {m.userId === meId ? <span className="text-hop-slate"> (you)</span> : null}
                  </p>
                  <p className="truncate text-xs text-hop-slate">{m.user.email}</p>
                </div>
                <Badge variant="outline" className="text-xs">
                  {ROLE_LABEL[m.memberRole ?? "MEMBER"]}
                </Badge>
                {canManage && m.userId !== meId ? (
                  <div className="flex items-center gap-1">
                    {myRole === "OWNER" && m.memberRole === "MEMBER" ? (
                      <button
                        type="button"
                        title="Make admin"
                        aria-label={`Make ${m.user.fullName} an admin`}
                        className="rounded p-1 text-hop-slate hover:bg-hop-mint/30 hover:text-hop-forest"
                        onClick={() => void setRole(m.userId, "ADMIN")}
                      >
                        <Shield className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      title="Remove"
                      aria-label={`Remove ${m.user.fullName}`}
                      className="rounded p-1 text-hop-slate hover:bg-rose-100 hover:text-rose-800"
                      onClick={() => void removeMember(m.userId)}
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : null}
                {m.userId === meId ? (
                  <button
                    type="button"
                    title="Leave group"
                    aria-label="Leave group"
                    className="rounded p-1 text-hop-slate hover:bg-rose-100 hover:text-rose-800"
                    onClick={() => void removeMember(meId)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>

        {canManage && availableToAdd.length > 0 ? (
          <section className="flex gap-2">
            <select
              value={addUserId}
              onChange={(e) => setAddUserId(e.target.value)}
              aria-label="Add member"
              className={cn(chatFieldControl, "min-w-0 flex-1")}
            >
              <option value="">Add member…</option>
              {availableToAdd.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </select>
            <Button type="button" disabled={!addUserId} onClick={() => void addMember()}>
              Add
            </Button>
          </section>
        ) : null}
      </div>

      <div className="shrink-0 border-t border-hop-ink/10 p-4">
        <Button type="button" variant="ghost" className="w-full" onClick={onClose}>
          Close
        </Button>
      </div>
    </ChatModal>
  );
}
