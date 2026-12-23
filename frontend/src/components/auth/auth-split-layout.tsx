import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { HOP_LOGO_SRC } from "@/components/layout/brand";

type Props = {
  children: ReactNode;
  footer?: ReactNode;
};

function BrandMark({ className }: { className?: string }) {
  return (
    <Link to="/" className={`inline-flex items-center gap-2.5 ${className ?? ""}`}>
      <img src={HOP_LOGO_SRC} alt="HOP" className="h-9 w-auto object-contain" />
      <span className="font-display text-sm font-semibold text-hop-ink">HOP Operations</span>
    </Link>
  );
}

export function AuthSplitLayout({ children, footer }: Props) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-hop-paper text-hop-ink">
      <div className="relative z-10 flex min-h-screen flex-col lg:flex-row">
        <aside className="relative hidden w-full flex-col justify-between bg-hop-forest p-10 text-white lg:flex lg:w-[40%]">
          <BrandMark className="[&_span]:text-white" />

          <div className="max-w-sm space-y-3">
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white">
              Work, together.
            </h1>
            <p className="text-sm text-white/70">Tasks, projects, chat, and attendance in one place.</p>
          </div>

          <p className="text-xs text-white/70">© {new Date().getFullYear()} House of Print</p>
        </aside>

        <main className="flex flex-1 flex-col justify-center px-6 py-10 sm:px-10 lg:px-14">
          <div className="mb-6 flex items-center lg:hidden">
            <BrandMark />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="mx-auto w-full max-w-[360px]"
          >
            <div className="hop-ticket p-6 sm:p-7">
              {children}
            </div>
            {footer ? <div className="mt-5">{footer}</div> : null}
          </motion.div>
        </main>
      </div>
    </div>
  );
}

export function AuthFormHeader({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-5 space-y-1">
      <h2 className="font-display text-lg font-bold tracking-tight text-hop-ink">{title}</h2>
      {description ? <p className="text-sm text-hop-slate">{description}</p> : null}
    </div>
  );
}

export function AuthFooterLink({ children, to }: { children: ReactNode; to: string }) {
  return (
    <Link
      to={to}
      className="text-sm font-medium text-hop-forest underline-offset-2 hover:underline"
    >
      {children}
    </Link>
  );
}
