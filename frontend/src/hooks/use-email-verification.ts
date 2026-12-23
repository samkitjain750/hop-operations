import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiJson } from "@/lib/api";
import { toast } from "sonner";

export type EmailCodePurpose = "login" | "signup" | "reset_password";

type SendCodeResult = {
  sent: boolean;
  existingAccount?: boolean;
  message?: string;
};

export function useEmailVerification(purpose: EmailCodePurpose) {
  const navigate = useNavigate();
  const [sending, setSending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const sendCode = useCallback(
    async (email: string) => {
      const normalized = email.trim().toLowerCase();
      if (!normalized) {
        toast.error("Enter your email first");
        return false;
      }
      setSending(true);
      try {
        const { ok, body, response } = await apiJson<{
          expiresInSec: number;
          devMode?: boolean;
          existingAccount?: boolean;
          message?: string;
        }>("/api/auth/send-code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: normalized, purpose }),
        });
        if (!ok) {
          const msg = body.message ?? "Could not send code";
          if (response.status === 404 && purpose === "login") {
            toast.error(msg, {
              action: {
                label: "Sign up",
                onClick: () => navigate("/signup"),
              },
            });
          } else {
            toast.error(msg);
          }
          return false;
        }
        const data = body.data;
        setCooldown(60);
        if (data?.existingAccount) {
          toast.message(data.message ?? "Account already exists — sign-in code sent.", {
            action: {
              label: "Sign in",
              onClick: () => navigate("/login", { state: { email: normalized } }),
            },
          });
          return { sent: true, existingAccount: true } satisfies SendCodeResult;
        }
        if (data?.devMode) {
          toast.message("Check the API terminal (backend) for your 6-digit code", {
            duration: 8000,
          });
        } else {
          toast.success("Verification code sent to your email");
        }
        return { sent: true } satisfies SendCodeResult;
      } finally {
        setSending(false);
      }
    },
    [purpose],
  );

  return { sendCode, sending, cooldown, canSend: cooldown === 0 && !sending };
}
