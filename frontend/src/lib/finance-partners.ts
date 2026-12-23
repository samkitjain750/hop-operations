export type FinancePartner = { id: string; label: string };

export const DEFAULT_FINANCE_PARTNERS: FinancePartner[] = [
  { id: "SANYAM", label: "Sanyam" },
  { id: "NAMAN", label: "Naman" },
  { id: "SAMKIT", label: "Samkit" },
];

export function isPartnerPaidBy(value: string | null | undefined, partners: FinancePartner[]) {
  if (!value) return false;
  const id = value.toUpperCase();
  return id !== "COMPANY" && partners.some((p) => p.id === id);
}

export function paidByLabel(value: string | null | undefined, partners: FinancePartner[]) {
  const id = String(value ?? "COMPANY").toUpperCase();
  if (id === "COMPANY") return "Company";
  return partners.find((p) => p.id === id)?.label ?? id;
}
