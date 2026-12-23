import { forwardRef, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

export const authInputClass =
  "auth-premium-input h-10 w-full rounded-lg border-0 bg-hop-paper/80 px-3.5 text-[13px] text-hop-ink shadow-none ring-1 ring-hop-ink/12 transition-all placeholder:text-hop-slate hover:bg-hop-paper hover:ring-hop-ink/20 focus-visible:bg-hop-white focus-visible:ring-2 focus-visible:ring-hop-forest/35 focus-visible:outline-none";

type AuthInputProps = React.ComponentProps<"input"> & {
  label: string;
};

export const AuthInput = forwardRef<HTMLInputElement, AuthInputProps>(function AuthInput(
  { label, id, className, ...props },
  ref,
) {
  const inputId = id ?? props.name;

  return (
    <div className="group space-y-1.5">
      <label htmlFor={inputId} className="block text-xs font-medium text-hop-slate transition group-focus-within:text-hop-forest">
        {label}
      </label>
      <input ref={ref} id={inputId} className={cn(authInputClass, className)} {...props} />
    </div>
  );
});

type AuthPasswordInputProps = Omit<AuthInputProps, "type">;

export const AuthPasswordInput = forwardRef<HTMLInputElement, AuthPasswordInputProps>(
  function AuthPasswordInput({ label, id, className, ...props }, ref) {
    const [visible, setVisible] = useState(false);
    const inputId = id ?? props.name;

    return (
      <div className="group space-y-1.5">
        <label
          htmlFor={inputId}
          className="block text-xs font-medium text-hop-slate transition group-focus-within:text-hop-forest"
        >
          {label}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={inputId}
            type={visible ? "text" : "password"}
            className={cn(authInputClass, "pr-10", className)}
            {...props}
          />
          <button
            type="button"
            tabIndex={-1}
            aria-label={visible ? "Hide password" : "Show password"}
            onClick={() => setVisible((v) => !v)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-hop-slate transition hover:text-hop-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/35"
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>
    );
  },
);

export const authPrimaryBtn =
  "relative h-9 w-full rounded-lg bg-hop-forest text-sm font-medium text-hop-paper transition-colors hover:bg-hop-forest/90 disabled:pointer-events-none disabled:opacity-50";

export const authGhostBtn =
  "h-9 rounded-lg border-0 bg-transparent px-3 text-xs font-medium text-hop-slate ring-1 ring-hop-ink/12 transition-colors hover:bg-hop-paper hover:text-hop-ink hover:ring-hop-ink/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hop-forest/35 disabled:opacity-40";
