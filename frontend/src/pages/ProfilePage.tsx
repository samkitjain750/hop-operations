import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { PageShell, PageHeader, SurfaceCard } from "@/components/layout/page-shell";
import { EmptyRows, ErrorState, LoadingState } from "@/components/shared/page-states";
import { NotificationPrefsForm } from "@/components/notifications/notification-prefs-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { hop, statusBadgeClass } from "@/lib/design-tokens";
import { formatDate } from "@/lib/datetime";
import { LEAVE_STATUS_LABEL, type LeaveStatus } from "@/lib/attendance/leave";
import { initials } from "@/lib/ui-helpers";
import { cn } from "@/lib/utils";

type ProfileData = {
  id?: string;
  fullName: string;
  email: string;
  role: "ADMIN" | "EMPLOYEE";
  avatarUrl: string | null;
  employee: {
    phone: string | null;
    department: string | null;
    designation: string | null;
  } | null;
};

type LeaveRow = {
  id: string;
  fromDate: string;
  toDate: string;
  reason: string;
  status: LeaveStatus;
};

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className={hop.text.label}>
        {label}
      </Label>
      {children}
    </div>
  );
}

export default function ProfilePage() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [leaves, setLeaves] = useState<LeaveRow[]>([]);
  const [leaveForm, setLeaveForm] = useState({ from: "", to: "", reason: "" });

  const avatarPreview = useMemo(() => (avatarFile ? URL.createObjectURL(avatarFile) : null), [avatarFile]);
  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
    };
  }, [avatarPreview]);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const response = await apiFetch("/api/profile", { credentials: "include", cache: "no-store" });
      const body = await response.json();
      if (!response.ok || !body?.success) {
        setLoadError(body?.message ?? "Unable to load profile");
        return;
      }
      setProfile(body.data as ProfileData);
    } catch {
      setLoadError("Network error while loading profile");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadLeaves = useCallback(async () => {
    try {
      const res = await apiFetch("/api/leaves", { credentials: "include", cache: "no-store" });
      const body = await res.json();
      if (res.ok && body.success) setLeaves(body.data as LeaveRow[]);
    } catch {
      /* leave history is secondary; the form still works */
    }
  }, []);

  useEffect(() => {
    void loadProfile();
    void loadLeaves();
  }, [loadProfile, loadLeaves]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;

    const formData = new FormData(event.currentTarget);
    if (avatarFile) formData.set("avatar", avatarFile);

    setSaving(true);
    try {
      const response = await apiFetch("/api/profile", {
        method: "PATCH",
        body: formData,
        credentials: "include",
      });
      const body = await response.json();
      if (!response.ok || !body?.success) {
        toast.error(body?.message ?? "Unable to update profile");
        return;
      }
      setProfile(body.data as ProfileData);
      setAvatarFile(null);
      toast.success("Profile updated");
      window.dispatchEvent(new CustomEvent("hop:profile-updated"));
    } catch {
      toast.error("Network error while saving profile");
    } finally {
      setSaving(false);
    }
  }

  async function submitLeave(event: FormEvent) {
    event.preventDefault();
    if (!leaveForm.from || !leaveForm.to) {
      toast.error("Enter leave start and end dates");
      return;
    }
    const res = await apiFetch("/api/leaves", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        fromDate: leaveForm.from,
        toDate: leaveForm.to,
        reason: leaveForm.reason || "Leave",
      }),
    });
    const body = await res.json();
    if (!res.ok || !body.success) {
      toast.error(body.message ?? "Could not submit leave");
      return;
    }
    toast.success("Leave request submitted");
    setLeaveForm({ from: "", to: "", reason: "" });
    await loadLeaves();
  }

  if (loading && !profile) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Profile" />
        <LoadingState label="Loading profile…" />
      </PageShell>
    );
  }

  if (!profile) {
    return (
      <PageShell width="narrow">
        <PageHeader title="Profile" />
        <ErrorState message={loadError ?? "Unable to load profile."} onRetry={() => void loadProfile()} />
      </PageShell>
    );
  }

  const shownAvatar = avatarPreview ?? profile.avatarUrl;

  return (
    <PageShell width="narrow">
      <PageHeader title="Profile" description="Your details, time off and notification preferences." />

      <SurfaceCard title="Your details">
        <form onSubmit={onSubmit} className="grid gap-4 lg:grid-cols-2">
          <div className="flex items-center gap-4 lg:col-span-2">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-hop-ink/10 bg-hop-mint/40">
              {shownAvatar ? (
                <img src={shownAvatar} alt="Your profile photo" className="h-full w-full object-cover" />
              ) : (
                <span className="font-display text-lg font-bold text-hop-forest">{initials(profile.fullName)}</span>
              )}
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <Label htmlFor="avatar" className={hop.text.label}>
                Profile photo
              </Label>
              <Input
                id="avatar"
                name="avatar"
                type="file"
                accept="image/*"
                className={cn(
                  hop.input,
                  "h-auto min-h-11 cursor-pointer py-1.5 text-hop-slate file:mr-3 file:h-8 file:rounded-md file:border file:border-hop-ink/15 file:bg-hop-paper file:px-3 file:text-sm file:font-medium file:text-hop-ink",
                )}
                onChange={(e) => setAvatarFile(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          <Field id="fullName" label="Full name">
            <Input id="fullName" name="fullName" defaultValue={profile.fullName} required className={hop.input} />
          </Field>
          <Field id="email" label="Email">
            <Input id="email" name="email" type="email" defaultValue={profile.email} required className={hop.input} />
          </Field>
          <Field id="phone" label="Phone">
            <Input id="phone" name="phone" defaultValue={profile.employee?.phone ?? ""} className={hop.input} />
          </Field>
          <Field id="department" label="Department">
            <Input id="department" name="department" defaultValue={profile.employee?.department ?? ""} className={hop.input} />
          </Field>
          <Field id="designation" label="Designation">
            <Input id="designation" name="designation" defaultValue={profile.employee?.designation ?? ""} className={hop.input} />
          </Field>
          <Field id="role" label="Role">
            <Input
              id="role"
              value={profile.role === "ADMIN" ? "Admin" : "Employee"}
              readOnly
              className={cn(hop.input, "bg-hop-paper text-hop-slate")}
            />
          </Field>

          <div className="flex justify-end lg:col-span-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </form>
      </SurfaceCard>

      <SurfaceCard title="Request leave" description="Submit time off for manager approval.">
        <div className="space-y-4">
          <form onSubmit={submitLeave} className="grid gap-3 sm:grid-cols-2">
            <Field id="leave-from" label="From">
              <Input
                id="leave-from"
                type="date"
                value={leaveForm.from}
                onChange={(e) => setLeaveForm((f) => ({ ...f, from: e.target.value }))}
                className={hop.input}
                required
              />
            </Field>
            <Field id="leave-to" label="To">
              <Input
                id="leave-to"
                type="date"
                value={leaveForm.to}
                onChange={(e) => setLeaveForm((f) => ({ ...f, to: e.target.value }))}
                className={hop.input}
                required
              />
            </Field>
            <div className="sm:col-span-2">
              <Field id="leave-reason" label="Reason">
                <Input
                  id="leave-reason"
                  value={leaveForm.reason}
                  onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))}
                  placeholder="Personal, sick leave…"
                  className={hop.input}
                />
              </Field>
            </div>
            <Button type="submit" className="sm:col-span-2">
              Submit leave request
            </Button>
          </form>

          <div className="space-y-2">
            <h3 className={hop.text.sectionTitle}>Your requests</h3>
            {leaves.length === 0 ? (
              <EmptyRows message="No leave requests yet." className="px-0 py-4 text-left" />
            ) : (
              leaves.map((leave) => (
                <div
                  key={leave.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-hop-ink/10 bg-hop-paper px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="text-sm text-hop-ink">
                      {formatDate(leave.fromDate)} → {formatDate(leave.toDate)}
                    </p>
                    <p className="truncate text-xs text-hop-slate">{leave.reason}</p>
                  </div>
                  <Badge variant="outline" className={cn("shrink-0 text-xs", statusBadgeClass(leave.status))}>
                    {LEAVE_STATUS_LABEL[leave.status]}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </SurfaceCard>

      <SurfaceCard title="Notifications" description="Alerts on this device, plus email preferences.">
        <NotificationPrefsForm />
      </SurfaceCard>
    </PageShell>
  );
}
