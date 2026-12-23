export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED";

export const LEAVE_STATUS_LABEL: Record<LeaveStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
