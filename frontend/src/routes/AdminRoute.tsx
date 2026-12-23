import { useEffect, useState } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { apiJson } from "@/lib/api";
import { LoadingState } from "@/components/shared/page-states";
import type { UserRole } from "@/types";

export function AdminRoute() {
  const [role, setRole] = useState<UserRole | null>(null);

  useEffect(() => {
    let cancelled = false;
    void apiJson<{ role: UserRole }>("/api/auth/me", { cache: "no-store" }).then(({ ok, body }) => {
      if (cancelled) return;
      if (ok && body.data?.role) setRole(body.data.role);
      else setRole("EMPLOYEE");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (role === null) {
    return <LoadingState />;
  }

  if (role !== "ADMIN") {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
