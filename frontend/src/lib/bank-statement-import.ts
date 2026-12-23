export type ParsedBankRow = {
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  happenedAt: string; // YYYY-MM-DD
  note?: string;
  paidBy?: string;
};

function stripBom(text: string) {
  return text.replace(/^\uFEFF/, "");
}

/** Minimal CSV split that respects quoted fields. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  const src = stripBom(text);
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    const next = src[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell.trim());
      cell = "";
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim());
      cell = "";
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      continue;
    }
    cell += ch;
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function normHeader(value: string) {
  return value
    .toLowerCase()
    .replace(/[_\-/]+/g, " ")
    .replace(/[^a-z0-9 ]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

type ColMap = {
  date?: number;
  type?: number;
  category?: number;
  amount?: number;
  debit?: number;
  credit?: number;
  note?: number;
  paidBy?: number;
  narration?: number;
};

function mapHeaders(headers: string[]): ColMap {
  const map: ColMap = {};
  headers.forEach((raw, index) => {
    const h = normHeader(raw);
    if (!h) return;
    if (
      map.date == null &&
      (h === "date" ||
        h === "txn date" ||
        h === "transaction date" ||
        h === "value date" ||
        h === "posted date" ||
        h.includes("txn date") ||
        h.endsWith(" date"))
    ) {
      map.date = index;
      return;
    }
    if (map.type == null && (h === "type" || h === "transaction type" || h === "dr cr" || h === "cr dr")) {
      map.type = index;
      return;
    }
    if (map.category == null && (h === "category" || h === "particulars")) {
      map.category = index;
      return;
    }
    if (
      map.narration == null &&
      (h === "narration" ||
        h === "description" ||
        h === "remarks" ||
        h === "details" ||
        h === "transaction remarks" ||
        h === "particulars")
    ) {
      map.narration = index;
      return;
    }
    if (map.debit == null && (h === "debit" || h === "withdrawal" || h === "withdrawals" || h === "debit amount" || h === "dr")) {
      map.debit = index;
      return;
    }
    if (map.credit == null && (h === "credit" || h === "deposit" || h === "deposits" || h === "credit amount" || h === "cr")) {
      map.credit = index;
      return;
    }
    if (map.amount == null && (h === "amount" || h === "txn amount" || h === "transaction amount")) {
      map.amount = index;
      return;
    }
    if (map.paidBy == null && (h === "paid by" || h === "paidby" || h === "payer")) {
      map.paidBy = index;
      return;
    }
    if (map.note == null && (h === "note" || h === "notes" || h === "memo")) {
      map.note = index;
    }
  });
  return map;
}

function parseAmount(raw: string) {
  let cleaned = raw
    .replace(/₹/g, "")
    .replace(/\bRs\.?\b/gi, "")
    .replace(/\bINR\b/gi, "")
    .replace(/\s+/g, "")
    .replace(/,/g, "");
  cleaned = cleaned.replace(/^\((.+)\)$/, "-$1");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  // YYYY-MM-DD or YYYY/MM/DD
  let m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (m) {
    const y = m[1];
    const mo = m[2].padStart(2, "0");
    const d = m[3].padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }
  // DD/MM/YYYY or DD-MM-YYYY (common in IN bank exports)
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) {
    const d = m[1].padStart(2, "0");
    const mo = m[2].padStart(2, "0");
    const y = m[3];
    return `${y}-${mo}-${d}`;
  }
  // "17 Jun 2026" style
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const mo = String(parsed.getMonth() + 1).padStart(2, "0");
    const d = String(parsed.getDate()).padStart(2, "0");
    return `${y}-${mo}-${d}`;
  }
  return null;
}

function inferType(raw: string | undefined, amount: number): "INCOME" | "EXPENSE" | null {
  if (raw) {
    const t = raw.trim().toLowerCase();
    if (t === "income" || t === "credit" || t === "cr" || t === "deposit") return "INCOME";
    if (t === "expense" || t === "debit" || t === "dr" || t === "withdrawal") return "EXPENSE";
  }
  if (amount < 0) return "EXPENSE";
  if (amount > 0) return null; // ambiguous without debit/credit columns
  return null;
}

function categoryFromNarration(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Bank transfer";
  return clean.slice(0, 80);
}

export function parseBankStatementCsv(text: string): {
  rows: ParsedBankRow[];
  skipped: number;
  error?: string;
} {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], skipped: 0, error: "CSV needs a header row and at least one entry." };

  // Find header: first row that maps to a date column
  let headerIndex = 0;
  let cols = mapHeaders(table[0] ?? []);
  for (let i = 0; i < Math.min(table.length, 8); i++) {
    const candidate = mapHeaders(table[i] ?? []);
    if (candidate.date != null && (candidate.amount != null || candidate.debit != null || candidate.credit != null)) {
      headerIndex = i;
      cols = candidate;
      break;
    }
  }

  if (cols.date == null) {
    return { rows: [], skipped: 0, error: "Could not find a Date column. Export CSV with Date, Debit/Credit or Amount." };
  }
  if (cols.amount == null && cols.debit == null && cols.credit == null) {
    return { rows: [], skipped: 0, error: "Could not find Amount, Debit, or Credit columns." };
  }

  const rows: ParsedBankRow[] = [];
  let skipped = 0;

  for (let i = headerIndex + 1; i < table.length; i++) {
    const cells = table[i] ?? [];
    const dateRaw = cells[cols.date!] ?? "";
    const happenedAt = parseDate(dateRaw);
    if (!happenedAt) {
      skipped++;
      continue;
    }

    const debit = cols.debit != null ? parseAmount(cells[cols.debit] ?? "") : NaN;
    const credit = cols.credit != null ? parseAmount(cells[cols.credit] ?? "") : NaN;
    let type: "INCOME" | "EXPENSE" | null = null;
    let amount = 0;

    if (Number.isFinite(debit) && debit !== 0 && (!Number.isFinite(credit) || credit === 0)) {
      type = "EXPENSE";
      amount = Math.abs(debit);
    } else if (Number.isFinite(credit) && credit !== 0 && (!Number.isFinite(debit) || debit === 0)) {
      type = "INCOME";
      amount = Math.abs(credit);
    } else if (cols.amount != null) {
      const rawAmt = parseAmount(cells[cols.amount] ?? "");
      if (!Number.isFinite(rawAmt) || rawAmt === 0) {
        skipped++;
        continue;
      }
      amount = Math.abs(rawAmt);
      type = inferType(cols.type != null ? cells[cols.type] : undefined, rawAmt);
      if (!type) {
        // Default signed amount: negative = expense, positive = income
        type = rawAmt < 0 ? "EXPENSE" : "INCOME";
      }
    } else {
      skipped++;
      continue;
    }

    const narration = cols.narration != null ? (cells[cols.narration] ?? "").trim() : "";
    const categoryRaw =
      cols.category != null ? (cells[cols.category] ?? "").trim() : "";
    const category = categoryRaw || categoryFromNarration(narration);
    const noteParts = [
      cols.note != null ? (cells[cols.note] ?? "").trim() : "",
      narration && categoryRaw ? narration : "",
    ].filter(Boolean);
    const note = noteParts.join(" · ").slice(0, 500) || undefined;
    const paidBy =
      type === "EXPENSE" && cols.paidBy != null
        ? (cells[cols.paidBy] ?? "").trim() || undefined
        : undefined;

    rows.push({ type, category, amount, happenedAt, note, paidBy });
  }

  if (rows.length === 0) {
    return { rows: [], skipped, error: "No valid transactions found in this file." };
  }

  return { rows, skipped };
}
