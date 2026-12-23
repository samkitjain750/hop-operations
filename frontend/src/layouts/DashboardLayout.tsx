import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { Outlet, useNavigate } from "react-router-dom";
import { CommandPalette } from "@/components/layout/command-palette";
import { MobileBottomTabs, MoreSheet } from "@/components/layout/mobile-nav";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar, type TopbarUser } from "@/components/layout/topbar";
import { useUIStore } from "@/lib/state/ui-store";
import { apiFetch } from "@/lib/api";
import { ensurePushSubscriptionIfGranted } from "@/lib/push-notifications";
import type { UserRole } from "@/types";

export function DashboardLayout() {
  const navigate = useNavigate();
  const [me, setMe] = useState<TopbarUser | null>(null);
  const role: UserRole = me?.role ?? "EMPLOYEE";
  const setCommandOpen = useUIStore((s) => s.setCommandOpen);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("hop-sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const closeMobileNav = useCallback(() => setMobileNavOpen(false), []);
  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("hop-sidebar-collapsed", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  // One /api/auth/me fetch feeds sidebar (role) and topbar (name/avatar); refresh after profile edits.
  const loadMe = useCallback(() => {
    void apiFetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then((result) => {
        if (result.success && result.data?.role) {
          setMe({
            role: result.data.role === "ADMIN" ? "ADMIN" : "EMPLOYEE",
            fullName: String(result.data.fullName ?? ""),
            avatarUrl: result.data.avatarUrl ? String(result.data.avatarUrl) : null,
          });
          void ensurePushSubscriptionIfGranted();
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    window.addEventListener("hop:profile-updated", loadMe);
    return () => window.removeEventListener("hop:profile-updated", loadMe);
  }, [loadMe]);

  // Cmd/Ctrl+K toggles the command palette.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(!useUIStore.getState().commandOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setCommandOpen]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; url?: string } | null;
      if (data?.type === "HOP_NOTIFICATION_CLICK" && data.url) {
        navigate(data.url);
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [navigate]);

  // Keep session alive while the app is open (sliding refresh on the server).
  useEffect(() => {
    const interval = setInterval(() => {
      void apiFetch("/api/auth/me", { cache: "no-store" });
    }, 20 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className={cn("hop-app-bg flex h-screen flex-col overflow-hidden", sidebarCollapsed && "sidebar-collapsed")}>
      <Sidebar role={role} collapsed={sidebarCollapsed} onToggleCollapsed={toggleSidebar} />
      <MoreSheet open={mobileNavOpen} onClose={closeMobileNav} role={role} />
      <div className="relative flex min-h-0 w-full min-w-0 flex-1 flex-col transition-[padding] duration-200 lg:pl-[var(--sidebar-width)]">
        <Topbar user={me} />
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 py-4 pb-20 lg:px-6 lg:py-5 lg:pb-5">
          <Outlet />
        </main>
      </div>
      <MobileBottomTabs moreOpen={mobileNavOpen} onOpenMore={() => setMobileNavOpen((v) => !v)} role={role} />
      <CommandPalette role={role} />
    </div>
  );
}
