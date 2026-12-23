import { useState } from "react";
import type { FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { apiJson } from "@/lib/api";
import { AuthOtpSection } from "@/components/auth/auth-otp";
import { AuthInput, AuthPasswordInput, authPrimaryBtn } from "@/components/auth/auth-input";
import { AuthFooterLink, AuthFormHeader, AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { useEmailVerification } from "@/hooks/use-email-verification";

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const { sendCode, sending, cooldown, canSend } = useEmailVerification("reset_password");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast.error("Enter a valid email");
      return;
    }
    if (!/^\d{6}$/.test(code.trim())) {
      toast.error("Enter the 6-digit code from your email");
      return;
    }
    if (newPassword.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }

    setLoading(true);
    try {
      const { ok, body } = await apiJson("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: code.trim(),
          newPassword,
        }),
      });
      if (!ok) {
        toast.error(body.message ?? "Could not reset password");
        return;
      }
      toast.success("Password updated");
      navigate("/login", { replace: true });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthSplitLayout
      footer={
        <p className="text-center text-[13px] text-hop-slate">
          <AuthFooterLink to="/login">Back to sign in</AuthFooterLink>
        </p>
      }
    >
      <AuthFormHeader title="Reset password" description="We'll email you a code to choose a new password." />

      <form onSubmit={onSubmit} noValidate className="space-y-3.5">
        <AuthInput
          label="Email"
          id="reset-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="name@company.com"
        />

        <AuthOtpSection
          email={email}
          value={code}
          onChange={setCode}
          onSendCode={() => sendCode(email)}
          sending={sending}
          canSend={canSend}
          cooldown={cooldown}
        />

        <AuthPasswordInput
          label="New password"
          id="reset-password"
          name="newPassword"
          autoComplete="new-password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          placeholder="Min. 8 characters"
        />

        <AuthPasswordInput
          label="Confirm new password"
          id="reset-confirm"
          name="confirmPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Repeat password"
        />

        <button type="submit" disabled={loading} className={authPrimaryBtn}>
          {loading ? "Updating…" : "Update password"}
        </button>
      </form>
    </AuthSplitLayout>
  );
}
