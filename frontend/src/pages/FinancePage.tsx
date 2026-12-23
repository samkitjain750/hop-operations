import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, Download, Pencil, Plus, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageShell, PageHeader } from "@/components/layout/page-shell";
import { FilterTabs } from "@/components/workspace/filter-tabs";
import { hop } from "@/lib/design-tokens";
import {
  DEFAULT_FINANCE_PARTNERS,
  isPartnerPaidBy,
  paidByLabel,
  type FinancePartner,
} from "@/lib/finance-partners";
import type { ParsedBankRow } from "@/lib/bank-statement-import";
import { formatInr } from "@/lib/format-inr";
import { cn } from "@/lib/utils";

type Entry = {
  id: string;
  type: "INCOME" | "EXPENSE";
  category: string;
  amount: string | number;
  happenedAt: string;
  note?: string | null;
  paidBy?: string;
};

type Filter = "ALL" | "INCOME" | "EXPENSE";

function toAmount(value: string | number) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function entryDay(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function csvEscape(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function downloadCsv(filename: string, rows: Entry[], partners: FinancePartner[]) {
  const header = ["Date", "Type", "Category", "Amount", "Paid by", "Note"];
  const lines = [
    header.join(","),
    ...rows.map((entry) =>
      [
        formatDate(entry.happenedAt),
        entry.type === "INCOME" ? "Income" : "Expense",
        entry.category,
        String(toAmount(entry.amount)),
        entry.type === "EXPENSE" ? paidByLabel(entry.paidBy, partners) : "",
        entry.note?.trim() ?? "",
      ]
        .map((cell) => csvEscape(cell))
        .join(","),
    ),
  ];
  const blob = new Blob([`\uFEFF${lines.join("\n")}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/** Demo seed rows carry an internal marker as their note; never show it to people. */
const SEED_NOTE = "hop-demo-seed";
function displayNote(note?: string | null): string {
  const text = note?.trim() ?? "";
  return text === SEED_NOTE ? "" : text;
}

export default function FinancePage() {
  const now = new Date();
  const [addOpen, setAddOpen] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [entryType, setEntryType] = useState<"INCOME" | "EXPENSE">("EXPENSE");
  const [category, setCategory] = useState("");
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editNote, setEditNote] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [loading, setLoading] = useState(true);
  const [partners, setPartners] = useState<FinancePartner[]>(DEFAULT_FINANCE_PARTNERS);
  const [exportMonth, setExportMonth] = useState(now.getMonth());
  const [exportYear, setExportYear] = useState(now.getFullYear());
  const [exportFrom, setExportFrom] = useState("");
  const [exportTo, setExportTo] = useState("");
  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ParsedBankRow[]>([]);
  const [importSkipped, setImportSkipped] = useState(0);
  const [importFileName, setImportFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const categoryBoxRef = useRef<HTMLDivElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  async function loadEntries() {
    setLoading(true);
    try {
      const [entriesRes, partnersRes] = await Promise.all([
        apiFetch("/api/finance", { credentials: "include", cache: "no-store" }),
        apiFetch("/api/finance/partners", { credentials: "include", cache: "no-store" }),
      ]);
      const body = await entriesRes.json();
      const partnersBody = await partnersRes.json().catch(() => null);
      if (!entriesRes.ok || !body.success) {
        setLoadError(body.message ?? "Unable to load finance data");
        return;
      }
      setEntries(body.data as Entry[]);
      if (partnersRes.ok && partnersBody?.success && Array.isArray(partnersBody.data)) {
        setPartners(partnersBody.data as FinancePartner[]);
      }
      setLoadError(null);
    } catch {
      setLoadError("Network error while loading finance data");
    } finally {
      setLoading(false);
    }
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const type = String(form.get("type") ?? "EXPENSE") as "INCOME" | "EXPENSE";
    const payload = {
      type,
      category: category.trim() || String(form.get("category") ?? "").trim(),
      amount: Number(form.get("amount") ?? 0),
      happenedAt: String(form.get("happenedAt") ?? ""),
      note: String(form.get("note") ?? "").trim() || undefined,
      paidBy: type === "EXPENSE" ? String(form.get("paidBy") ?? "COMPANY") : "COMPANY",
    };
    setAdding(true);
    const response = await apiFetch("/api/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    const body = await response.json();
    setAdding(false);
    if (!response.ok || !body.success) {
      toast.error(body.message ?? "Unable to add entry");
      return;
    }
    toast.success("Entry added");
    formElement.reset();
    setEntryType("EXPENSE");
    setCategory("");
    setCategoryOpen(false);
    await loadEntries();
  }

  async function saveNote(entryId: string) {
    setSavingNote(true);
    const response = await apiFetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id: entryId, note: editNote.trim() }),
    });
    const body = await response.json();
    setSavingNote(false);
    if (!response.ok || !body.success) {
      toast.error(body.message ?? "Unable to update note");
      return;
    }
    toast.success("Note saved");
    setEditingId(null);
    setEditNote("");
    await loadEntries();
  }

  useEffect(() => {
    void loadEntries();
  }, []);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!categoryBoxRef.current?.contains(event.target as Node)) {
        setCategoryOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const categorySuggestions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const entry of entries) {
      if (entry.type !== entryType) continue;
      const key = entry.category.trim();
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const q = category.trim().toLowerCase();
    return [...counts.entries()]
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([name]) => name)
      .slice(0, 8);
  }, [entries, entryType, category]);

  const totals = useMemo(() => {
    let income = 0;
    let companyExpense = 0;
    const byPartner: Record<string, number> = Object.fromEntries(partners.map((p) => [p.id, 0]));
    for (const entry of entries) {
      const amount = toAmount(entry.amount);
      if (entry.type === "INCOME") income += amount;
      else if (isPartnerPaidBy(entry.paidBy, partners)) {
        const id = String(entry.paidBy).toUpperCase();
        byPartner[id] = (byPartner[id] ?? 0) + amount;
      } else companyExpense += amount;
    }
    const partnerExpense = Object.values(byPartner).reduce((a, b) => a + b, 0);
    return {
      income,
      companyExpense,
      partnerExpense,
      byPartner,
      net: income - companyExpense,
    };
  }, [entries, partners]);

  const visible = useMemo(() => {
    if (filter === "ALL") return entries;
    return entries.filter((e) => e.type === filter);
  }, [entries, filter]);

  const exportYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear()]);
    for (const entry of entries) {
      const d = entryDay(entry.happenedAt);
      if (d) years.add(d.getFullYear());
    }
    return [...years].sort((a, b) => b - a);
  }, [entries]);

  function rowsForExport(rows: Entry[]) {
    if (filter === "ALL") return rows;
    return rows.filter((e) => e.type === filter);
  }

  function exportByMonth() {
    const rows = rowsForExport(entries).filter((entry) => {
      const d = entryDay(entry.happenedAt);
      return d && d.getMonth() === exportMonth && d.getFullYear() === exportYear;
    });
    if (!rows.length) {
      toast.error("No entries for that month.");
      return;
    }
        const label = `${MONTHS[exportMonth].slice(0, 3)}-${exportYear}`;
    downloadCsv(`hop-finance-${label.toLowerCase()}.csv`, rows, partners);
  }

  async function onPickBankStatement(file: File | null) {
    if (!file) return;
    const form = new FormData();
    form.append("file", file);
    const response = await apiFetch("/api/finance/parse-statement", {
      method: "POST",
      credentials: "include",
      body: form,
    });
    const body = await response.json();
    if (!response.ok || !body.success) {
      toast.error(body.message ?? "Unable to parse statement");
      return;
    }
    const rows = (body.data?.rows ?? []) as ParsedBankRow[];
    if (rows.length === 0) {
      toast.error(body.data?.warning ?? "No rows to import");
      return;
    }
    if (rows.length > 500) {
      toast.error("Import is limited to 500 rows. Split the file and try again.");
      return;
    }
    setImportFileName(String(body.data?.fileName ?? file.name));
    setImportRows(rows);
    setImportSkipped(Number(body.data?.skipped ?? 0));
    setImportOpen(true);
    if (body.data?.warning) toast.message(String(body.data.warning));
  }

  async function confirmImport() {
    if (importRows.length === 0) return;
    setImporting(true);
    const response = await apiFetch("/api/finance/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({
        entries: importRows.map((row) => ({
          type: row.type,
          category: row.category,
          amount: row.amount,
          happenedAt: row.happenedAt,
          note: row.note,
          paidBy: row.paidBy ?? "COMPANY",
        })),
      }),
    });
    const body = await response.json();
    setImporting(false);
    if (!response.ok || !body.success) {
      toast.error(body.message ?? "Import failed");
      return;
    }
    const created = Number(body.data?.created ?? 0);
    const failed = Number(body.data?.failed ?? 0);
    setImportOpen(false);
    setImportRows([]);
    setImportFileName("");
    await loadEntries();
    toast.success(
      failed > 0
        ? `Imported ${created} · ${failed} skipped`
        : `Imported ${created} ${created === 1 ? "entry" : "entries"}`,
    );
  }

  function exportByRange() {
    if (!exportFrom || !exportTo) {
      toast.error("Pick a from and to date.");
      return;
    }
    const from = new Date(`${exportFrom}T00:00:00`);
    const to = new Date(`${exportTo}T00:00:00`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      toast.error("Invalid date range.");
      return;
    }
    if (from > to) {
      toast.error("From date must be before to date.");
      return;
    }
    const rows = rowsForExport(entries).filter((entry) => {
      const d = entryDay(entry.happenedAt);
      return d && d >= from && d <= to;
    });
    if (!rows.length) {
      toast.error("No entries in that date range.");
      return;
    }
        downloadCsv(`hop-finance-${exportFrom}_to_${exportTo}.csv`, rows, partners);
  }

  const filterLabel = filter === "ALL" ? "All" : filter === "INCOME" ? "Income" : "Expense";

  return (
    <PageShell width="wide">
      <PageHeader
        title="Finance"
        description="Income, expenses and partner shares."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <FilterTabs
              ariaLabel="Filter entries"
              tabs={[
                { key: "ALL", label: "All" },
                { key: "INCOME", label: "Income" },
                { key: "EXPENSE", label: "Expense" },
              ]}
              value={filter}
              onChange={setFilter}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              aria-expanded={toolsOpen}
              aria-controls="finance-import-export"
              onClick={() => setToolsOpen((open) => !open)}
            >
              <Upload className="h-4 w-4" />
              Import / Export
              <ChevronDown className={cn("h-4 w-4 transition-transform", toolsOpen && "rotate-180")} />
            </Button>
          </div>
        }
      />

      {toolsOpen ? (
        <section id="finance-import-export" className={cn(hop.surface, "space-y-4 p-4")}>
          <input
            ref={importInputRef}
            type="file"
            accept=".csv,.pdf,text/csv,application/pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              e.target.value = "";
              void onPickBankStatement(file);
            }}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className={hop.text.sectionTitle}>Import bank statement</h2>
              <p className={hop.text.caption}>CSV or PDF. You can review the rows before they are added.</p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => importInputRef.current?.click()}
            >
              <Upload className="h-4 w-4" />
              Choose file
            </Button>
          </div>
          <div className="border-t border-hop-ink/10 pt-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className={hop.text.sectionTitle}>Export CSV</h2>
              <p className={hop.text.caption}>Uses the “{filterLabel}” filter</p>
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1">
                  <span className={hop.text.caption}>Month</span>
                  <select
                    value={exportMonth}
                    onChange={(e) => setExportMonth(Number(e.target.value))}
                    className={cn(hop.select, "min-w-[8.5rem]")}
                  >
                    {MONTHS.map((name, index) => (
                      <option key={name} value={index}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  <span className={hop.text.caption}>Year</span>
                  <select
                    value={exportYear}
                    onChange={(e) => setExportYear(Number(e.target.value))}
                    className={cn(hop.select, "min-w-[5.5rem]")}
                  >
                    {exportYears.map((year) => (
                      <option key={year} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </label>
                <Button type="button" variant="outline" className="gap-1.5" onClick={exportByMonth}>
                  <Download className="h-4 w-4" />
                  Export month
                </Button>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1">
                  <span className={hop.text.caption}>From</span>
                  <Input
                    type="date"
                    value={exportFrom}
                    onChange={(e) => setExportFrom(e.target.value)}
                    className={hop.input}
                  />
                </label>
                <label className="grid gap-1">
                  <span className={hop.text.caption}>To</span>
                  <Input
                    type="date"
                    value={exportTo}
                    onChange={(e) => setExportTo(e.target.value)}
                    className={hop.input}
                  />
                </label>
                <Button type="button" variant="outline" className="gap-1.5" onClick={exportByRange}>
                  <Download className="h-4 w-4" />
                  Export range
                </Button>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {loadError && entries.length === 0 ? (
        <section className={cn(hop.surface, "flex flex-col items-center gap-3 px-4 py-12 text-center")} role="alert">
          <div>
            <p className="text-sm font-semibold text-hop-ink">Couldn’t load finance data</p>
            <p className={cn(hop.text.muted, "mt-1")}>{loadError}</p>
          </div>
          <Button type="button" variant="outline" onClick={() => void loadEntries()} disabled={loading}>
            {loading ? "Retrying…" : "Retry"}
          </Button>
        </section>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {loading && entries.length === 0 ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[74px] rounded-xl" />)
            ) : (
              <>
                <SummaryCard label="Income" value={formatInr(totals.income)} tone="income" />
                <SummaryCard label="Company expense" value={formatInr(totals.companyExpense)} tone="expense" />
                <SummaryCard
                  label="Partner expense"
                  value={formatInr(totals.partnerExpense)}
                  tone="expense"
                  hint={partners
                    .map((p) => `${p.label} ${formatInr(totals.byPartner[p.id] ?? 0)}`)
                    .join(" · ")}
                />
                <SummaryCard
                  label="Net (company)"
                  value={formatInr(totals.net)}
                  tone={totals.net >= 0 ? "income" : "expense-negative"}
                />
              </>
            )}
          </div>

          <section className={cn(hop.surface, "p-4")}>
            <button
              type="button"
              onClick={() => setAddOpen((v) => !v)}
              aria-expanded={addOpen}
              aria-controls="finance-add-entry"
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left lg:pointer-events-none lg:mb-3 lg:min-h-0"
            >
              <h2 className={hop.text.sectionTitle}>Add entry</h2>
              <ChevronDown className={cn("h-4 w-4 text-hop-slate transition-transform lg:hidden", addOpen && "rotate-180")} aria-hidden />
            </button>
            <form
              id="finance-add-entry"
              onSubmit={onCreate}
              className={cn(
                "mt-2 grid gap-2 sm:grid-cols-2 lg:mt-0 lg:grid-cols-[7.5rem_1fr_7rem_9rem_9rem_1fr_auto]",
                !addOpen && "max-lg:hidden",
              )}
            >
              <select
                name="type"
                value={entryType}
                onChange={(e) => {
                  setEntryType(e.target.value as "INCOME" | "EXPENSE");
                  setCategoryOpen(Boolean(category.trim()));
                }}
                className={hop.select}
                aria-label="Type"
              >
                <option value="EXPENSE">Expense</option>
                <option value="INCOME">Income</option>
              </select>
              <div ref={categoryBoxRef} className="relative">
                <Input
                  name="category"
                  value={category}
                  onChange={(e) => {
                    setCategory(e.target.value);
                    setCategoryOpen(true);
                  }}
                  onFocus={() => setCategoryOpen(true)}
                  placeholder="Category"
                  aria-label="Category"
                  required
                  autoComplete="off"
                  className={hop.input}
                  aria-autocomplete="list"
                  aria-expanded={categoryOpen && categorySuggestions.length > 0}
                />
                {categoryOpen && categorySuggestions.length > 0 ? (
                  <ul className="absolute z-20 mt-1 max-h-48 w-full overflow-auto rounded-lg border border-hop-ink/10 bg-hop-white py-1 shadow-md">
                    {categorySuggestions.map((suggestion) => (
                      <li key={suggestion}>
                        <button
                          type="button"
                          className="flex w-full items-center px-3 py-1.5 text-left text-sm text-hop-ink hover:bg-hop-paper"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setCategory(suggestion);
                            setCategoryOpen(false);
                          }}
                        >
                          {suggestion}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
              <Input name="amount" type="number" step="0.01" min="0" placeholder="Amount" aria-label="Amount" required className={hop.input} />
              <Input name="happenedAt" type="date" aria-label="Date" required className={hop.input} />
              <select
                name="paidBy"
                defaultValue="COMPANY"
                disabled={entryType !== "EXPENSE"}
                className={hop.select}
                aria-label="Paid by"
              >
                <option value="COMPANY">Company</option>
                {partners.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
              <Input name="note" placeholder="Note (optional)" aria-label="Note" className={hop.input} />
              <Button type="submit" disabled={adding} className="gap-1.5">
                <Plus className="h-4 w-4" />
                {adding ? "Adding…" : "Add"}
              </Button>
            </form>
          </section>

          <section className={cn(hop.surface, "overflow-hidden")}>
            <div className="flex items-center justify-between border-b border-hop-ink/10 px-4 py-3">
              <h2 className={hop.text.sectionTitle}>Entries</h2>
              <p className={hop.text.caption}>
                {visible.length} {visible.length === 1 ? "entry" : "entries"}
              </p>
            </div>

            {loading && entries.length === 0 ? (
              <div className="space-y-3 p-4" aria-busy="true" aria-label="Loading entries">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full rounded-lg" />
                ))}
              </div>
            ) : visible.length === 0 ? (
              <div className="px-4 py-12 text-center">
                <p className="text-sm font-medium text-hop-ink">
                  {entries.length === 0 ? "No entries yet" : `No ${filterLabel.toLowerCase()} entries`}
                </p>
                <p className={cn(hop.text.muted, "mt-1")}>
                  {entries.length === 0
                    ? "Add your first income or expense above, or import a bank statement."
                    : "Switch the filter to see other entries."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-hop-ink/8">
                {visible.map((entry) => {
                  const amount = toAmount(entry.amount);
                  const isIncome = entry.type === "INCOME";
                  const isEditing = editingId === entry.id;
                  return (
                    <li key={entry.id} className="px-4 py-3">
                      <div className="flex items-start gap-3">
                        <div
                          className={cn(
                            "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                            isIncome ? "bg-hop-mint/35 text-hop-forest" : "bg-hop-paper text-hop-slate",
                          )}
                        >
                          {isIncome ? (
                            <ArrowDownLeft className="h-4 w-4" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-hop-ink">{entry.category}</p>
                              <p className="text-xs text-hop-slate">
                                <span className={isIncome ? "font-medium text-hop-forest" : "text-hop-slate"}>
                                  {isIncome ? "Income" : "Expense"}
                                </span>
                                {!isIncome ? (
                                  <>
                                    <span> · </span>
                                    <span>
                                      {paidByLabel(entry.paidBy, partners)} paid
                                    </span>
                                  </>
                                ) : null}
                                <span> · </span>
                                {formatDate(entry.happenedAt)}
                              </p>
                            </div>
                            <p
                              className={cn(
                                "shrink-0 text-sm font-medium tabular-nums",
                                isIncome ? "text-hop-forest" : "text-hop-ink",
                              )}
                            >
                              {isIncome ? "+" : "−"}
                              {formatInr(amount)}
                            </p>
                          </div>

                          {isEditing ? (
                            <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-center">
                              <Input
                                value={editNote}
                                onChange={(e) => setEditNote(e.target.value)}
                                placeholder="Note"
                                aria-label="Note"
                                className={cn(hop.input, "flex-1")}
                                autoFocus
                              />
                              <div className="flex gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={savingNote}
                                  onClick={() => void saveNote(entry.id)}
                                >
                                  {savingNote ? "Saving…" : "Save"}
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  aria-label="Cancel editing note"
                                  onClick={() => {
                                    setEditingId(null);
                                    setEditNote("");
                                  }}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <div className="mt-1.5 flex items-start justify-between gap-2">
                              <p className="text-xs text-hop-slate">
                                {displayNote(entry.note) || "No note"}
                              </p>
                              <button
                                type="button"
                                className="inline-flex shrink-0 items-center gap-1 text-xs text-hop-slate hover:text-hop-ink max-lg:min-h-10 max-lg:px-2"
                                onClick={() => {
                                  setEditingId(entry.id);
                                  setEditNote(displayNote(entry.note));
                                }}
                              >
                                <Pencil className="h-3 w-3" aria-hidden />
                                Note
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          if (!open && !importing) {
            setImportOpen(false);
            setImportRows([]);
            setImportFileName("");
          }
        }}
      >
        <DialogContent className="border-hop-ink/10 bg-hop-white text-hop-ink sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import bank statement</DialogTitle>
            <DialogDescription className="text-hop-slate">
              {importFileName ? `${importFileName} · ` : ""}
              {importRows.length} ready
              {importSkipped > 0 ? ` · ${importSkipped} skipped` : ""}. Review before importing — PDF layouts vary by bank.
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-64 overflow-y-auto rounded-lg border border-hop-ink/10">
            <ul className="divide-y divide-hop-ink/8">
              {importRows.slice(0, 40).map((row, index) => (
                <li
                  key={`${row.happenedAt}-${row.amount}-${index}`}
                  className="flex items-start justify-between gap-3 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-hop-ink">{row.category}</p>
                    <p className="text-xs text-hop-slate">
                      <span className={row.type === "INCOME" ? "text-hop-forest" : "text-hop-slate"}>
                        {row.type === "INCOME" ? "Income" : "Expense"}
                      </span>
                      {" · "}
                      {row.happenedAt}
                    </p>
                  </div>
                  <p className="shrink-0 tabular-nums text-hop-ink">
                    {row.type === "INCOME" ? "+" : "−"}
                    {formatInr(row.amount)}
                  </p>
                </li>
              ))}
            </ul>
            {importRows.length > 40 ? (
              <p className="border-t border-hop-ink/8 px-3 py-2 text-xs text-hop-slate">
                +{importRows.length - 40} more
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={importing}
              onClick={() => {
                setImportOpen(false);
                setImportRows([]);
                setImportFileName("");
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={importing || importRows.length === 0}
              onClick={() => void confirmImport()}
            >
              {importing ? "Importing…" : `Import ${importRows.length}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageShell>
  );
}

function SummaryCard({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: "income" | "expense" | "expense-negative";
  hint?: string;
}) {
  return (
    <div className={cn(hop.surface, "px-4 py-3")}>
      <p className={hop.text.label}>{label}</p>
      <p
        className={cn(
          "mt-1 font-display text-xl font-bold tabular-nums tracking-tight",
          tone === "income" && "text-hop-forest",
          tone === "expense" && "text-hop-ink",
          tone === "expense-negative" && "text-hop-press",
        )}
      >
        {value}
      </p>
      {hint ? <p className="mt-1 text-xs leading-snug text-hop-slate">{hint}</p> : null}
    </div>
  );
}
