import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import { ConfirmDeleteDialog } from "@/components/shared/confirm-delete-dialog";
import { ActivityLogPanel } from "@/components/shared/activity-log-panel";
import { EmptyRows, LoadingState } from "@/components/shared/page-states";
import { hop } from "@/lib/design-tokens";
import { cn } from "@/lib/utils";

type PartnerDraft = { id: string; label: string; isNew?: boolean };

type DriveStatus = {
  oauthConfigured?: boolean;
  oauthConnected?: boolean;
  uploadReady?: boolean;
  uploadIssue?: string | null;
};

export default function SettingsPage() {
  const [searchParams] = useSearchParams();
  const driveParam = searchParams.get("drive");
  const [ready, setReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [tab, setTab] = useState(driveParam ? "integrations" : "security");
  const [driveStatus, setDriveStatus] = useState<DriveStatus | null>(null);
  const [partners, setPartners] = useState<PartnerDraft[]>([]);
  const [partnerToDelete, setPartnerToDelete] = useState<{ index: number; partner: PartnerDraft } | null>(null);
  const undoToastIdRef = useRef<string | number | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);
  const [savingPartners, setSavingPartners] = useState(false);

  async function onChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match");
      return;
    }
    setChangingPassword(true);
    try {
      const response = await apiFetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = await response.json();
      if (!response.ok || !body.success) {
        toast.error(body.message ?? "Unable to change password");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast.success("Password updated");
    } catch {
      toast.error("Network error while changing password");
    } finally {
      setChangingPassword(false);
    }
  }

  const loadDriveStatus = useCallback(async () => {
    const { body } = await apiJson<DriveStatus>("/api/drive/status");
    setDriveStatus(body.data ?? null);
  }, []);

  const loadPartners = useCallback(async () => {
    const res = await apiFetch("/api/finance/partners", { credentials: "include", cache: "no-store" });
    const body = await res.json();
    if (res.ok && body.success) {
      setPartners((body.data as Array<{ id: string; label: string }>).map((p) => ({ ...p, isNew: false })));
    }
  }, []);

  function addPartner() {
    setPartners((rows) => [...rows, { id: "", label: "", isNew: true }]);
  }

  function confirmRemovePartner() {
    if (!partnerToDelete) return;
    const { index, partner } = partnerToDelete;
    setPartnerToDelete(null);
    setPartners((rows) => rows.filter((_, i) => i !== index));

    if (undoToastIdRef.current != null) toast.dismiss(undoToastIdRef.current);
    const name = partner.label.trim() || partner.id || "Partner";
    undoToastIdRef.current = toast(`${name} removed`, {
      description: "Undo within 5 seconds, then save to keep changes.",
      duration: 5000,
      action: {
        label: "Undo",
        onClick: () => {
          setPartners((rows) => {
            const next = [...rows];
            const insertAt = Math.min(index, next.length);
            next.splice(insertAt, 0, partner);
            return next;
          });
          toast.success(`${name} restored`);
        },
      },
    });
  }

  async function onSavePartners(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = partners
      .map((p) => ({
        id: p.id.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 32),
        label: p.label.trim(),
      }))
      .filter((p) => p.label.length > 0);
    if (payload.some((p) => !p.id)) {
      toast.error("Each partner needs an id (letters, numbers, underscore)");
      return;
    }
    const ids = payload.map((p) => p.id);
    if (new Set(ids).size !== ids.length) {
      toast.error("Partner ids must be unique");
      return;
    }
    setSavingPartners(true);
    try {
      const res = await apiFetch("/api/finance/partners", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ partners: payload }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        toast.error(body.message ?? "Unable to save partners");
        return;
      }
      setPartners((body.data as Array<{ id: string; label: string }>).map((p) => ({ ...p, isNew: false })));
      toast.success("Finance partners saved");
    } catch {
      toast.error("Network error while saving partners");
    } finally {
      setSavingPartners(false);
    }
  }

  async function disconnectDrive() {
    const res = await apiFetch("/api/drive/oauth/disconnect", { method: "POST", credentials: "include" });
    if (res.ok) toast.success("Google Drive disconnected");
    else toast.error("Could not disconnect Google Drive");
    await loadDriveStatus();
  }

  useEffect(() => {
    void loadDriveStatus();
    void apiFetch("/api/auth/me", { credentials: "include" })
      .then((r) => r.json())
      .then((body) => {
        if (body.success) {
          const admin = body.data.role === "ADMIN";
          setIsAdmin(admin);
          if (admin) void loadPartners();
        }
      })
      .catch(() => undefined)
      .finally(() => setReady(true));
  }, [loadDriveStatus, loadPartners]);

  useEffect(() => {
    if (driveParam === "connected") toast.success("Google Drive connected");
    if (driveParam === "error") toast.error("Google Drive connection failed. Try again.");
  }, [driveParam]);

  if (!ready) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Settings" />
        <LoadingState label="Loading settings…" />
      </PageShell>
    );
  }

  const driveCopy = driveStatus?.uploadReady
    ? { text: "Connected", tone: "text-hop-forest" }
    : driveStatus?.oauthConnected
      ? { text: driveStatus.uploadIssue ?? "Connected, but not ready for uploads", tone: "text-[#9a4a12]" }
      : { text: "Not connected", tone: "text-hop-slate" };

  return (
    <PageShell width="narrow">
      <PageHeader title="Settings" description="Security, integrations and workspace configuration." />

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="w-full">
          <TabsTrigger value="security" className="">Security</TabsTrigger>
          <TabsTrigger value="integrations" className="">Integrations</TabsTrigger>
          {isAdmin ? <TabsTrigger value="finance" className="">Finance partners</TabsTrigger> : null}
          {isAdmin ? <TabsTrigger value="activity" className="">Activity log</TabsTrigger> : null}
        </TabsList>

        <TabsContent value="security">
          <SurfaceCard title="Change password">
            <form onSubmit={onChangePassword} className="max-w-md space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="current-password" className={hop.text.label}>Current password</Label>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className={hop.input}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className={hop.text.label}>New password</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={8}
                  required
                  className={hop.input}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password" className={hop.text.label}>Confirm new password</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={8}
                  required
                  className={hop.input}
                />
              </div>
              <Button type="submit" disabled={changingPassword}>
                {changingPassword ? "Updating…" : "Update password"}
              </Button>
            </form>
          </SurfaceCard>
        </TabsContent>

        <TabsContent value="integrations">
          <SurfaceCard title="Google Drive">
            <div className="space-y-4">
              <p className={cn("text-sm font-medium", driveCopy.tone)}>{driveCopy.text}</p>
              {isAdmin && driveStatus?.oauthConfigured ? (
                <div className="flex flex-wrap gap-2">
                  {!driveStatus.oauthConnected ? (
                    <a href={apiUrl("/api/drive/oauth/connect")}>
                      <Button type="button">Connect Google Drive</Button>
                    </a>
                  ) : (
                    <Button type="button" variant="outline" onClick={() => void disconnectDrive()}>
                      Disconnect
                    </Button>
                  )}
                </div>
              ) : null}
            </div>
          </SurfaceCard>
        </TabsContent>

        {isAdmin ? (
          <TabsContent value="finance">
            <SurfaceCard title="Finance partners" description="Who can appear as “paid by” on Finance expenses.">
              <form onSubmit={onSavePartners} className="space-y-3">
                <p className={hop.text.muted}>Remove anyone you don’t need, then save.</p>
                {partners.length === 0 ? <EmptyRows message="No partners yet." className="px-0 py-3 text-left" /> : null}
                {partners.map((partner, index) => (
                  <div key={`${partner.id || "new"}-${index}`} className="grid gap-2 sm:grid-cols-[7rem_1fr_auto]">
                    <Input
                      value={partner.id}
                      readOnly={!partner.isNew}
                      aria-label="Partner id"
                      placeholder="ID"
                      onChange={(e) =>
                        setPartners((rows) =>
                          rows.map((row, i) =>
                            i === index
                              ? { ...row, id: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, "").slice(0, 32) }
                              : row,
                          ),
                        )
                      }
                      className={cn(hop.input, "font-mono text-xs", !partner.isNew && "bg-hop-paper text-hop-slate")}
                    />
                    <Input
                      value={partner.label}
                      aria-label={`Partner name ${partner.id || index + 1}`}
                      placeholder="Display name"
                      onChange={(e) =>
                        setPartners((rows) => rows.map((row, i) => (i === index ? { ...row, label: e.target.value } : row)))
                      }
                      className={hop.input}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="shrink-0 text-hop-slate hover:border-rose-700/30 hover:text-rose-800"
                      onClick={() => setPartnerToDelete({ index, partner })}
                      aria-label={`Remove ${partner.label || partner.id || "partner"}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2 pt-1">
                  <Button type="button" variant="outline" onClick={addPartner}>
                    <Plus className="mr-1.5 h-4 w-4" />
                    Add partner
                  </Button>
                  <Button type="submit" disabled={savingPartners}>
                    {savingPartners ? "Saving…" : "Save partners"}
                  </Button>
                </div>
              </form>
            </SurfaceCard>
          </TabsContent>
        ) : null}

        {isAdmin ? (
          <TabsContent value="activity">
            <SurfaceCard title="Activity log" description="Recent actions across the workspace." padding={false}>
              <ActivityLogPanel />
            </SurfaceCard>
          </TabsContent>
        ) : null}
      </Tabs>

      <ConfirmDeleteDialog
        open={partnerToDelete != null}
        onOpenChange={(open) => {
          if (!open) setPartnerToDelete(null);
        }}
        title="Remove partner?"
        description={
          partnerToDelete
            ? `Remove ${partnerToDelete.partner.label || partnerToDelete.partner.id || "this partner"} from Finance? You can undo for 5 seconds, then save to apply.`
            : "Remove this partner from Finance?"
        }
        confirmLabel="Remove"
        onConfirm={confirmRemovePartner}
      />
    </PageShell>
  );
}
