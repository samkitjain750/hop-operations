export function validateLeaveRange(fromDate: string, toDate: string) {
  if (!fromDate.trim() || !toDate.trim()) {
    return { ok: false as const, message: "fromDate and toDate are required" };
  }
  if (new Date(toDate) < new Date(fromDate)) {
    return { ok: false as const, message: "toDate must be on or after fromDate" };
  }
  return { ok: true as const };
}
