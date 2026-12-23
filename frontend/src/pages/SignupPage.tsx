
import { useState } from "react";
import { apiJson } from "@/lib/api";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { AuthOtpSection } from "@/components/auth/auth-otp";
import { AuthInput, AuthPasswordInput, authPrimaryBtn } from "@/components/auth/auth-input";
import { AuthFooterLink, AuthFormHeader, AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { useEmailVerification } from "@/hooks/use-email-verification";

export default function SignupPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const { sendCode, sending, cooldown, canSend } = useEmailVerification("signup");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fullName.trim()) {
      toast.error("Enter your full name");
      return;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter a valid email");
      return;
    }
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      toast.error("Enter the 6-digit code from your email");
      return;
    }

    setLoading(true);
    try {
      const { ok, body } = await apiJson("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          code: code.trim(),
        }),
      });
      if (!ok) {
        toast.error(body.message ?? "Signup failed");
        return;
      }
      toast.success("Account created");
      navigate("/dashboard");
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      footer={
        <p className="text-center text-[13px] text-hop-slate">
          Have an account? <AuthFooterLink to="/login">Sign in</AuthFooterLink>
        </p>
      }
    >
      <AuthFormHeader title="Create account" />

      <form onSubmit={onSubmit} noValidate className="space-y-3.5">
        <AuthInput
          label="Full name"
          id="signup-name"
          name="fullName"
          autoComplete="name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          placeholder="Alex Morgan"
        />

        <AuthInput
          label="Email"
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
        />

        <AuthPasswordInput
          label="Password"
          id="signup-password"
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Min. 6 characters"
        />

        <AuthOtpSection
          email={email}
          value={code}
          onChange={setCode}
          onSendCode={async () => {
            const result = await sendCode(email);
            if (result && typeof result === "object" && result.existingAccount) {
              navigate("/login", { state: { email: email.trim().toLowerCase() } });
            }
          }}
          sending={sending}
          canSend={canSend}
          cooldown={cooldown}
        />

        <button type="submit" disabled={loading} className={authPrimaryBtn}>
          {loading ? "Creating account…" : "Create account"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
