import { db } from "@/lib/db.js";

export type FinancePaidBy = string;

let partnerIdCache: Set<string> | null = null;
let partnerLabelCache: Map<string, string> | null = null;
let cacheAt = 0;

async function refreshPartnerCache() {
  if (partnerIdCache && Date.now() - cacheAt < 30_000) return;
  try {
    const rows = await db.partner.findMany();
    partnerIdCache = new Set(rows.map((p) => p.id.toUpperCase()));
    partnerLabelCache = new Map(rows.map((p) => [p.id.toUpperCase(), p.name]));
    cacheAt = Date.now();
  } catch {
    partnerIdCache = new Set(["SANYAM", "NAMAN", "SAMKIT"]);
    partnerLabelCache = new Map([
      ["SANYAM", "Sanyam"],
      ["NAMAN", "Naman"],
      ["SAMKIT", "Samkit"],
    ]);
    cacheAt = Date.now();
  }
}

export function invalidatePartnerCache() {
  partnerIdCache = null;
  partnerLabelCache = null;
  cacheAt = 0;
}

export async function listFinancePartners() {
  await refreshPartnerCache();
  try {
    const rows = await db.partner.findMany();
    return rows.map((p) => ({ id: p.id, label: p.name }));
  } catch {
    return [
      { id: "SANYAM", label: "Sanyam" },
      { id: "NAMAN", label: "Naman" },
      { id: "SAMKIT", label: "Samkit" },
    ];
  }
}

export function isPartnerPaidBy(value: string | null | undefined): boolean {
  if (!value) return false;
  const id = value.toUpperCase();
  if (id === "COMPANY") return false;
  if (partnerIdCache) return partnerIdCache.has(id);
  return ["SANYAM", "NAMAN", "SAMKIT"].includes(id);
}

export async function normalizePaidBy(value: unknown): Promise<string> {
  const raw = String(value ?? "COMPANY").trim().toUpperCase();
  if (!raw || raw === "COMPANY") return "COMPANY";
  await refreshPartnerCache();
  if (partnerIdCache?.has(raw)) return raw;
  return "COMPANY";
}

export function paidByLabelSync(value: string | null | undefined): string {
  const id = String(value ?? "COMPANY").toUpperCase();
  if (id === "COMPANY") return "Company";
  return partnerLabelCache?.get(id) ?? id.charAt(0) + id.slice(1).toLowerCase();
}
