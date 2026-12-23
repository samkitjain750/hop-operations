export type ParsedBankRow = {
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: number;
  happenedAt: string;
  note?: string;
  paidBy?: string;
};

export type ParseResult = {
  rows: ParsedBankRow[];
  skipped: number;
  error?: string;
};

function stripBom(text: string) {
  return text.replace(/^\uFEFF/, "");
}

function parseCsv(text: string): string[][] {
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
  let m = s.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
  if (m) {
    const parsed = new Date(`${m[1]} ${m[2]} ${m[3]}`);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
    }
  }
  return null;
}

function inferType(raw: string | undefined, amount: number): "INCOME" | "EXPENSE" | null {
  if (raw) {
    const t = raw.trim().toLowerCase();
    if (/\b(income|credit|cr|deposit|received)\b/.test(t)) return "INCOME";
    if (/\b(expense|debit|dr|withdrawal|withdrawn|paid)\b/.test(t)) return "EXPENSE";
  }
  if (amount < 0) return "EXPENSE";
  return null;
}

function categoryFromNarration(text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "Bank transfer";
  return clean.slice(0, 80);
}

export function parseBankStatementCsv(text: string): ParseResult {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], skipped: 0, error: "CSV needs a header row and at least one entry." };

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
    return { rows: [], skipped: 0, error: "Could not find a Date column." };
  }
  if (cols.amount == null && cols.debit == null && cols.credit == null) {
    return { rows: [], skipped: 0, error: "Could not find Amount, Debit, or Credit columns." };
  }

  const rows: ParsedBankRow[] = [];
  let skipped = 0;

  for (let i = headerIndex + 1; i < table.length; i++) {
    const cells = table[i] ?? [];
    const happenedAt = parseDate(cells[cols.date!] ?? "");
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
      type = inferType(cols.type != null ? cells[cols.type] : undefined, rawAmt) ?? (rawAmt < 0 ? "EXPENSE" : "INCOME");
    } else {
      skipped++;
      continue;
    }

    const narration = cols.narration != null ? (cells[cols.narration] ?? "").trim() : "";
    const categoryRaw = cols.category != null ? (cells[cols.category] ?? "").trim() : "";
    const category = categoryRaw || categoryFromNarration(narration);
    const noteParts = [
      cols.note != null ? (cells[cols.note] ?? "").trim() : "",
      narration && categoryRaw ? narration : "",
    ].filter(Boolean);
    const note = noteParts.join(" · ").slice(0, 500) || undefined;
    const paidBy =
      type === "EXPENSE" && cols.paidBy != null ? (cells[cols.paidBy] ?? "").trim() || undefined : undefined;

    rows.push({ type, category, amount, happenedAt, note, paidBy });
  }

  if (rows.length === 0) return { rows: [], skipped, error: "No valid transactions found in this file." };
  return { rows, skipped };
}

const DATE_AT_START =
  /^(\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|\d{4}[/-]\d{1,2}[/-]\d{1,2}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\b/;
const AMOUNT_TOKEN = /(?:₹|Rs\.?\s*|INR\s*)?-?\(?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?\)?|-?\d+(?:\.\d{1,2})?/gi;

/** Parse free-form bank PDF text lines into transactions. */
export function parseBankStatementText(text: string): ParseResult {
  const lines = stripBom(text)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const rows: ParsedBankRow[] = [];
  let skipped = 0;

  for (const line of lines) {
    const dateMatch = line.match(DATE_AT_START);
    if (!dateMatch) continue;
    const happenedAt = parseDate(dateMatch[1]);
    if (!happenedAt) {
      skipped++;
      continue;
    }

    const lower = line.toLowerCase();
    // Skip summary / header-ish lines
    if (
      /\b(opening balance|closing balance|brought forward|carried forward|page \d+|statement of account)\b/.test(
        lower,
      )
    ) {
      continue;
    }

    const amounts: number[] = [];
    let m: RegExpExecArray | null;
    const re = new RegExp(AMOUNT_TOKEN.source, "gi");
    while ((m = re.exec(line)) !== null) {
      // Skip the date numbers already matched at start when they look like amounts
      if (m.index < dateMatch[0].length) continue;
      const n = parseAmount(m[0]);
      if (Number.isFinite(n) && Math.abs(n) >= 0.01) amounts.push(n);
    }

    if (amounts.length === 0) {
      skipped++;
      continue;
    }

    let type: "INCOME" | "EXPENSE" | null = inferType(line, amounts[0]!);
    let amount = 0;

    // Explicit Dr/Cr next to an amount
    const drMatch = line.match(/((?:₹|Rs\.?\s*)?\d[\d,]*\.?\d*)\s*(?:\(?(?:Dr|DR|Debit)\)?)/);
    const crMatch = line.match(/((?:₹|Rs\.?\s*)?\d[\d,]*\.?\d*)\s*(?:\(?(?:Cr|CR|Credit)\)?)/);
    if (drMatch && !crMatch) {
      type = "EXPENSE";
      amount = Math.abs(parseAmount(drMatch[1]!));
    } else if (crMatch && !drMatch) {
      type = "INCOME";
      amount = Math.abs(parseAmount(crMatch[1]!));
    } else if (amounts.length >= 2) {
      // Typical: ... txnAmount balance  → use second-last as txn, last as balance
      const txn = amounts[amounts.length - 2]!;
      amount = Math.abs(txn);
      if (!type) {
        // Heuristic keywords in narration
        if (/\b(upi\/?cr|neft\s*cr|imps\s*cr|salary|refund|interest credited|deposit)\b/i.test(line)) {
          type = "INCOME";
        } else if (/\b(upi\/?dr|neft\s*dr|imps\s*dr|atm|pos|withdrawal|charges?|emi)\b/i.test(line)) {
          type = "EXPENSE";
        } else {
          // Default unknown PDF lines to expense (common for spend statements)
          type = "EXPENSE";
        }
      }
    } else {
      amount = Math.abs(amounts[0]!);
      type = type ?? (amounts[0]! < 0 ? "EXPENSE" : "EXPENSE");
    }

    if (!type || !Number.isFinite(amount) || amount <= 0) {
      skipped++;
      continue;
    }

    let narration = line.slice(dateMatch[0].length).trim();
    narration = narration
      .replace(AMOUNT_TOKEN, " ")
      .replace(/\b(Dr|DR|Cr|CR|Debit|Credit)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    rows.push({
      type,
      category: categoryFromNarration(narration),
      amount,
      happenedAt,
      note: narration || undefined,
    });
  }

  if (rows.length === 0) {
    return {
      rows: [],
      skipped,
      error: "No transactions found in this PDF. Try a text-based bank statement (not a scanned image).",
    };
  }
  return { rows, skipped };
}

export async function parseBankStatementFile(buffer: Buffer, filename: string, mimeType?: string): Promise<ParseResult> {
  const name = filename.toLowerCase();
  const isPdf = name.endsWith(".pdf") || mimeType === "application/pdf";
  const isCsv =
    name.endsWith(".csv") ||
    mimeType === "text/csv" ||
    mimeType === "application/vnd.ms-excel" ||
    mimeType === "text/plain";

  if (isPdf) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const data = await parser.getText();
      const text = String(data.text ?? "");
      if (!text.trim()) {
        return {
          rows: [],
          skipped: 0,
          error: "Could not read text from this PDF. Scanned image PDFs are not supported yet.",
        };
      }
      const csvTry = parseBankStatementCsv(text);
      if (csvTry.rows.length > 0 && !csvTry.error) return csvTry;
      return parseBankStatementText(text);
    } finally {
      await parser.destroy().catch(() => undefined);
    }
  }

  if (isCsv || !isPdf) {
    const text = buffer.toString("utf8");
    return parseBankStatementCsv(text);
  }

  return { rows: [], skipped: 0, error: "Upload a PDF or CSV bank statement." };
}
