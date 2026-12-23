import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { apiJson } from "@/lib/api";
import { LoadingState } from "@/components/shared/page-states";

export function ProtectedRoute() {
  const location = useLocation();
  const [status, setStatus] = useState<"loading" | "authenticated" | "unauthenticated">("loading");

  useEffect(() => {
    let cancelled = false;

    async function verify() {
      try {
        const { response, ok } = await apiJson("/api/auth/me", { cache: "no-store" });
        if (cancelled) return;
        if (response.status === 401 || !ok) {
          setStatus("unauthenticated");
          return;
        }
        setStatus("authenticated");
      } catch {
        if (!cancelled) setStatus("unauthenticated");
      }
    }

    void verify();
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  // Only block the first auth check — later path changes re-verify quietly
  // so the dashboard shell (and sidebar open state) stay mounted.
  if (status === "loading") {
    return (
      <div className="min-h-screen bg-hop-paper">
        <LoadingState className="min-h-screen py-0" label="Loading…" />
      </div>
    );
  }

  if (status === "unauthenticated") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <Outlet />;
}
