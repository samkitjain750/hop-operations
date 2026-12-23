export type UiProjectStatus = "PLANNING" | "ACTIVE" | "REVIEW" | "COMPLETED" | "ARCHIVED";

export function toDbStatus(status: UiProjectStatus) {
  if (status === "PLANNING") return "PLANNING";
  if (status === "ACTIVE") return "ACTIVE";
  if (status === "REVIEW") return "ON_HOLD";
  if (status === "COMPLETED") return "COMPLETED";
  return "CANCELLED";
}

export function fromDbStatus(status: string): UiProjectStatus {
  if (status === "PLANNING") return "PLANNING";
  if (status === "ACTIVE") return "ACTIVE";
  if (status === "ON_HOLD") return "REVIEW";
  if (status === "COMPLETED") return "COMPLETED";
  return "ARCHIVED";
}
