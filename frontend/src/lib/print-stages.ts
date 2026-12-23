/** Task status labels (DB enum unchanged). */
export type TaskStatus = "TODO" | "IN_PROGRESS" | "REVIEW" | "DONE";

export const PRINT_STAGE_ORDER: TaskStatus[] = ["TODO", "IN_PROGRESS", "REVIEW", "DONE"];

export const PRINT_STAGE_LABEL: Record<TaskStatus, string> = {
  TODO: "Todo",
  IN_PROGRESS: "In progress",
  REVIEW: "Review",
  DONE: "Completed",
};

export const PRINT_STAGE_STYLE: Record<TaskStatus, string> = {
  TODO: "border-hop-ink/12 bg-hop-paper text-hop-slate",
  IN_PROGRESS:
    "border-hop-press/30 bg-hop-press/10 text-[#9a4a12]",
  REVIEW:
    "border-hop-forest/25 bg-hop-mint/25 text-hop-forest",
  DONE: "border-hop-ink/12 bg-hop-paper text-hop-ink",
};

export type JobSpecs = {
  clientPo?: string;
  quantity?: string;
  size?: string;
  gsm?: string;
  finish?: string;
  machine?: string;
};

export function parseJobSpecs(raw: unknown): JobSpecs {
  if (!raw || typeof raw !== "object") return {};
  const o = raw as Record<string, unknown>;
  const pick = (k: keyof JobSpecs) => {
    const v = o[k];
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  return {
    clientPo: pick("clientPo"),
    quantity: pick("quantity"),
    size: pick("size"),
    gsm: pick("gsm"),
    finish: pick("finish"),
    machine: pick("machine"),
  };
}

export function jobSpecsSummary(specs: JobSpecs) {
  const parts = [specs.quantity, specs.size, specs.gsm ? `${specs.gsm} GSM` : null, specs.finish]
    .filter(Boolean)
    .map(String);
  return parts.length ? parts.join(" · ") : null;
}
