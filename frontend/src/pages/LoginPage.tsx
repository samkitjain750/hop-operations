
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import type { FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AuthInput, AuthPasswordInput, authPrimaryBtn } from "@/components/auth/auth-input";
import { AuthFooterLink, AuthFormHeader, AuthSplitLayout } from "@/components/auth/auth-split-layout";

function validateLogin(email: string, password: string) {
  if (!email.trim()) {
    toast.error("Enter your email");
    return false;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    toast.error("Enter a valid email address");
    return false;
  }
  if (password.length < 6) {
    toast.error("Password must be at least 6 characters");
    return false;
  }
  return true;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const prefilledEmail = (location.state as { email?: string } | null)?.email ?? "";
  const [email, setEmail] = useState(prefilledEmail);
  const [password, setPassword] = useState("");
  const searchParams = new URLSearchParams(location.search);
  const fromState = (location.state as { from?: string } | null)?.from;
  const fromQuery = searchParams.get("from");
  const from = fromState ?? fromQuery;
  const redirectTo =
    from && from.startsWith("/") && !from.startsWith("/login") ? from : "/dashboard";
  const sessionExpired = searchParams.get("reason") === "session_expired";

  useEffect(() => {
    if (sessionExpired) {
      toast.message("Your session expired. Please sign in again.");
    }
  }, [sessionExpired]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validateLogin(email, password)) return;

    setLoading(true);
    try {
      const { ok, body } = await apiJson("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
        }),
      });
      if (!ok) {
        toast.error(body.message ?? "Login failed");
        return;
      }
      toast.success("Welcome back");
      navigate(redirectTo, { replace: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      footer={
        <p className="text-center text-[13px] text-hop-slate">
          No account? <AuthFooterLink to="/signup">Create one</AuthFooterLink>
        </p>
      }
    >
      <AuthFormHeader title="Sign in" />

      <form onSubmit={onSubmit} noValidate className="space-y-3.5">
        <AuthInput
          label="Email"
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
        />

        <div className="space-y-1.5">
          <AuthPasswordInput
            label="Password"
            id="login-password"
            name="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
          />
          <div className="flex justify-end">
            <Link to="/forgot-password" className="text-xs text-hop-slate transition hover:text-hop-forest">
              Forgot password?
            </Link>
          </div>
        </div>

        <button type="submit" disabled={loading} className={authPrimaryBtn}>
          {loading ? "Signing in…" : "Sign in"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
