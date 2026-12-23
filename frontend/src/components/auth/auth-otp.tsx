import { useRef } from "react";
import { cn } from "@/lib/utils";
import { authGhostBtn } from "@/components/auth/auth-input";

type Props = {
  value: string;
  onChange: (value: string) => void;
  email: string;
  onSendCode: () => void | Promise<unknown>;
  sending: boolean;
  canSend: boolean;
  cooldown: number;
};

const digits = [0, 1, 2, 3, 4, 5];

export function AuthOtpSection({ value, onChange, email, onSendCode, sending, canSend, cooldown }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const chars = digits.map((i) => value[i] ?? "");

  function updateAt(index: number, char: string) {
    const next = chars.slice();
    next[index] = char;
    onChange(next.join("").replace(/\D/g, "").slice(0, 6));
  }

  function handleChange(index: number, raw: string) {
    const digit = raw.replace(/\D/g, "").slice(-1);
    updateAt(index, digit);
    if (digit && index < 5) refs.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, key: string) {
    if (key === "Backspace" && !chars[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    onChange(pasted);
    const focusIndex = Math.min(pasted.length, 5);
    refs.current[focusIndex]?.focus();
  }

  return (
    <div className="space-y-3 pt-1">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-hop-ink">Verification code</p>
          <p className="mt-0.5 text-xs text-hop-slate">
            We email a 6-digit code to <span className="text-hop-ink">{email || "your email"}</span>
          </p>
        </div>
        <button type="button" className={authGhostBtn} disabled={!canSend || !email.trim() || sending} onClick={() => void onSendCode()}>
          {sending ? "Sending…" : cooldown > 0 ? `Resend in ${cooldown}s` : "Send code"}
        </button>
      </div>

      <div className="flex justify-between gap-1.5 sm:gap-2" onPaste={handlePaste}>
        {digits.map((index) => (
          <input
            key={index}
            aria-label={`Digit ${index + 1} of 6`}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="text"
            inputMode="numeric"
            autoComplete={index === 0 ? "one-time-code" : "off"}
            maxLength={1}
            value={chars[index]}
            onChange={(e) => handleChange(index, e.target.value)}
            onKeyDown={(e) => handleKeyDown(index, e.key)}
            className={cn(
              "h-11 w-full max-w-[52px] rounded-lg border-0 bg-hop-paper/80 text-center font-mono text-lg font-medium tabular-nums text-hop-ink ring-1 ring-hop-ink/12 transition-colors",
              "placeholder:text-hop-slate focus:bg-hop-white focus:ring-2 focus:ring-hop-forest/35 focus:outline-none",
              chars[index] && "bg-hop-mint/25 ring-hop-forest/30",
            )}
          />
        ))}
      </div>
      <input type="hidden" name="code" value={value} readOnly />
    </div>
  );
}
