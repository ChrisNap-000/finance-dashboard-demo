"use client";

import { useRef, useState, type ReactNode } from "react";
import type { TransactionRow } from "@/lib/queries/dashboard";
import type { Loan } from "@/lib/queries/loans";
import { useTransactionOverride } from "@/hooks/use-transaction-override";
import { useUpdateLoanId } from "@/hooks/use-loans";
import { useSetPnlOverride } from "@/hooks/use-pnl-override";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useDemo } from "@/components/providers/demo-provider";
import { PendingBadge } from "@/components/pending-badge";
import { formatCurrency, formatDate } from "@/lib/format";
import { TRANSACTION_TYPES } from "@/config/constants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronRight, Pencil, ChevronsUpDown, Plus, X } from "lucide-react";

interface TransactionsTableProps {
  transactions: TransactionRow[];
  activeLoans?: Loan[];
  categories?: string[];
  notes?: string[];
}

const PAGE_SIZE = 50;

function EditableText({
  value,
  transactionId,
  field,
  disabled,
}: {
  value: string;
  transactionId: number;
  field: "vendor_name";
  disabled: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const override = useTransactionOverride();

  const save = () => {
    setEditing(false);
    if (text !== value) {
      override.mutate({
        transaction_id: transactionId,
        [field]: text,
      });
    }
  };

  if (disabled || !editing) {
    return (
      <span
        className={cn(
          "group flex w-full cursor-pointer items-center gap-1 rounded px-1 py-0.5 hover:bg-secondary/50",
          disabled && "cursor-default hover:bg-transparent"
        )}
        onClick={() => !disabled && setEditing(true)}
      >
        <span>{value || "—"}</span>
        {!disabled && (
          <Pencil className="h-3 w-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 max-sm:opacity-100" />
        )}
      </span>
    );
  }

  return (
    <Input
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => e.key === "Enter" && save()}
      className="h-7 min-w-[100px] text-xs"
      autoFocus
    />
  );
}

function EditableSelect({
  value,
  options,
  transactionId,
  disabled,
}: {
  value: string;
  options: readonly string[];
  transactionId: number;
  field: "transaction_type";
  disabled: boolean;
}) {
  const override = useTransactionOverride();

  if (disabled) {
    return <span>{value || "—"}</span>;
  }

  return (
    <Select
      value={value || ""}
      onValueChange={(v) => {
        if (v && v !== value) {
          override.mutate({
            transaction_id: transactionId,
            transaction_type: v,
          });
        }
      }}
    >
      <SelectTrigger className="h-7 min-w-[110px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt} value={opt}>
            {opt}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const COMBOBOX_TEXT = {
  category: { noun: "category", empty: "No categories yet" },
  notes: { noun: "note", empty: "No notes yet" },
} as const;

// Pick from every value already used, or type a new one. A newly typed value
// is added to the shared options list (see useTransactionOverride), so it's
// selectable on every other row right away.
function OptionCombobox({
  value,
  options,
  transactionId,
  field,
  disabled,
}: {
  value: string;
  options: readonly string[];
  transactionId: number;
  field: "category" | "notes";
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const override = useTransactionOverride();

  const isNotes = field === "notes";
  const text = COMBOBOX_TEXT[field];

  if (disabled) {
    return (
      <span
        title={value || undefined}
        className={cn(isNotes && "block max-w-[200px] truncate text-muted-foreground")}
      >
        {value || "—"}
      </span>
    );
  }

  const trimmed = search.trim();
  const filtered = options.filter((opt) =>
    opt.toLowerCase().includes(trimmed.toLowerCase())
  );
  const hasExactMatch = options.some(
    (opt) => opt.toLowerCase() === trimmed.toLowerCase()
  );

  // Notes can be cleared (sent as ""); a category can't be blanked out.
  const choose = (next: string) => {
    setOpen(false);
    setSearch("");
    if (next === value || (!next && !isNotes)) return;
    override.mutate({ transaction_id: transactionId, [field]: next });
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn(
              "flex h-7 min-w-[110px] items-center justify-between gap-1 rounded border border-input bg-transparent px-2 text-xs hover:bg-secondary/50",
              isNotes && "max-w-[200px] text-muted-foreground"
            )}
          >
            <span className="truncate" title={value || undefined}>
              {value || "—"}
            </span>
            <ChevronsUpDown className="h-3 w-3 shrink-0 opacity-50" />
          </button>
        }
      />
      <PopoverContent className={cn("p-0", isNotes ? "w-72" : "w-56")} align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder={`Search or add ${text.noun}...`}
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {filtered.length === 0 && !trimmed && (
              <CommandEmpty>{text.empty}</CommandEmpty>
            )}
            {isNotes && value && !trimmed && (
              <CommandItem value="__clear__" onSelect={() => choose("")}>
                <X className="h-3.5 w-3.5" />
                Clear note
              </CommandItem>
            )}
            {filtered.map((opt) => (
              // Long notes are truncated to keep the list scannable; hover shows
              // the full text.
              <CommandItem key={opt} value={opt} title={opt} onSelect={() => choose(opt)}>
                <span className="min-w-0 truncate">{opt}</span>
              </CommandItem>
            ))}
            {trimmed && !hasExactMatch && (
              <CommandItem
                value={`__create__${trimmed}`}
                onSelect={() => choose(trimmed)}
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="min-w-0 truncate" title={trimmed}>
                  Create &quot;{trimmed}&quot;
                </span>
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function LoanSelect({
  value,
  loans,
  transactionId,
  disabled,
}: {
  value: number | null;
  loans: Loan[];
  transactionId: number;
  disabled: boolean;
}) {
  const updateLoan = useUpdateLoanId();

  if (disabled || loans.length === 0) {
    const name = loans.find((l) => l.id === value)?.loan_name;
    return <span className="text-muted-foreground">{name || "—"}</span>;
  }

  return (
    <Select
      value={value?.toString() ?? "none"}
      onValueChange={(v) => {
        const newId = v === "none" ? null : Number(v);
        if (newId !== value) {
          updateLoan.mutate({ transactionId, loanId: newId });
        }
      }}
    >
      <SelectTrigger className="h-7 min-w-[100px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="none">—</SelectItem>
        {loans.map((loan) => (
          <SelectItem key={loan.id} value={loan.id.toString()}>
            {loan.loan_name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const PNL_OVERRIDE_VALUES = {
  auto: null,
  include: true,
  exclude: false,
} as const;

function pnlOverrideToValue(override: boolean | null): keyof typeof PNL_OVERRIDE_VALUES {
  if (override === true) return "include";
  if (override === false) return "exclude";
  return "auto";
}

function PnlFlagSelect({
  value,
  transactionId,
  disabled,
}: {
  value: boolean | null;
  transactionId: number;
  disabled: boolean;
}) {
  const setPnlOverride = useSetPnlOverride();

  if (disabled) {
    return (
      <span className="text-muted-foreground">
        {pnlOverrideToValue(value) === "auto" ? "Auto" : value ? "Include" : "Exclude"}
      </span>
    );
  }

  return (
    <Select
      value={pnlOverrideToValue(value)}
      onValueChange={(v) => {
        const next = PNL_OVERRIDE_VALUES[v as keyof typeof PNL_OVERRIDE_VALUES];
        if (next !== value) {
          setPnlOverride.mutate({ transactionId, pnlOverride: next });
        }
      }}
    >
      <SelectTrigger className="h-7 min-w-[90px] text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="auto">Auto</SelectItem>
        <SelectItem value="include">Include</SelectItem>
        <SelectItem value="exclude">Exclude</SelectItem>
      </SelectContent>
    </Select>
  );
}

function PhoneField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0 text-right">{children}</div>
    </div>
  );
}

function dayHeading(date: string): string {
  return new Date(date + "T00:00:00").toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

// Phone version of the table: vendor and amount up front, grouped by day. Tap
// one for the remaining fields, with the same editing controls.
function PhoneTransactionList({
  transactions,
  activeLoans,
  categories,
  notes,
  disabled,
}: Required<TransactionsTableProps> & { disabled: boolean }) {
  const [openId, setOpenId] = useState<number | null>(null);

  return (
    <div className="sm:hidden">
      {transactions.map((txn, i) => {
        const id = txn.transaction_id;
        const open = openId === id;
        const Chevron = open ? ChevronDown : ChevronRight;
        const newDay = txn.transaction_date !== transactions[i - 1]?.transaction_date;
        return (
          <div key={id}>
            {newDay && (
              <p className="border-b border-border pt-4 pb-1 text-xs font-semibold text-muted-foreground">
                {dayHeading(txn.transaction_date)}
              </p>
            )}
            <div className={cn("border-b border-border/50", !txn.pnl_flag && !open && "opacity-60")}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenId(open ? null : id)}
                className="flex w-full items-center gap-2 py-2.5 text-left"
              >
                <Chevron className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center">
                    <span className="truncate font-medium">{txn.vendor_name || "—"}</span>
                    {txn.is_pending && <PendingBadge />}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {txn.category || "Uncategorized"} · {txn.account_name}
                    {!txn.pnl_flag && " · Not in P&L"}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 font-medium tabular-nums",
                    txn.amount >= 0 ? "text-finance-green-light" : "text-finance-red"
                  )}
                >
                  {formatCurrency(txn.amount)}
                </span>
              </button>
              {open && (
                <div className="mb-3 space-y-1 rounded-lg bg-muted/40 px-3 py-2">
                  <PhoneField label="Vendor">
                    <EditableText
                      value={txn.vendor_name ?? ""}
                      transactionId={id}
                      field="vendor_name"
                      disabled={disabled}
                    />
                  </PhoneField>
                  <PhoneField label="Type">
                    <EditableSelect
                      value={txn.transaction_type}
                      options={TRANSACTION_TYPES}
                      transactionId={id}
                      field="transaction_type"
                      disabled={disabled}
                    />
                  </PhoneField>
                  <PhoneField label="Category">
                    <OptionCombobox
                      value={txn.category ?? ""}
                      options={categories}
                      transactionId={id}
                      field="category"
                      disabled={disabled}
                    />
                  </PhoneField>
                  <PhoneField label="Notes">
                    <OptionCombobox
                      value={txn.notes ?? ""}
                      options={notes}
                      transactionId={id}
                      field="notes"
                      disabled={disabled}
                    />
                  </PhoneField>
                  <PhoneField label="Loan">
                    <LoanSelect value={txn.loan_id} loans={activeLoans} transactionId={id} disabled={disabled} />
                  </PhoneField>
                  <PhoneField label="P&L flag">
                    <PnlFlagSelect value={txn.pnl_override} transactionId={id} disabled={disabled} />
                  </PhoneField>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TransactionsTable({
  transactions,
  activeLoans = [],
  categories = [],
  notes = [],
}: TransactionsTableProps) {
  const [page, setPage] = useState(0);
  const { isDemoMode } = useDemo();
  const cardRef = useRef<HTMLDivElement>(null);
  const isPhone = useIsPhone();

  const goToPage = (next: number) => {
    setPage(next);
    // The phone list has no scroll box of its own, so go back to its top.
    if (isPhone) cardRef.current?.scrollIntoView();
  };

  const totalPages = Math.ceil(transactions.length / PAGE_SIZE);
  const pageData = transactions.slice(
    page * PAGE_SIZE,
    (page + 1) * PAGE_SIZE
  );

  return (
    <Card ref={cardRef}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-base">Transactions</CardTitle>
          <span className="text-sm text-muted-foreground">
            {transactions.length} total
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <PhoneTransactionList
          transactions={pageData}
          activeLoans={activeLoans}
          categories={categories}
          notes={notes}
          disabled={isDemoMode}
        />
        <div className="max-h-[650px] overflow-y-auto max-sm:hidden">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Account</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Loan</TableHead>
                <TableHead>Notes</TableHead>
                <TableHead>P&amp;L Flag</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageData.map((txn) => (
                <TableRow
                  key={txn.transaction_id}
                  className={cn(!txn.pnl_flag && "opacity-60")}
                >
                  <TableCell className="whitespace-nowrap">
                    {formatDate(txn.transaction_date)}
                    {txn.is_pending && <PendingBadge />}
                  </TableCell>
                  <TableCell>{txn.account_name}</TableCell>
                  <TableCell>
                    <EditableSelect
                      value={txn.transaction_type}
                      options={TRANSACTION_TYPES}
                      transactionId={txn.transaction_id}
                      field="transaction_type"
                      disabled={isDemoMode}
                    />
                  </TableCell>
                  <TableCell>
                    <EditableText
                      value={txn.vendor_name ?? ""}
                      transactionId={txn.transaction_id}
                      field="vendor_name"
                      disabled={isDemoMode}
                    />
                  </TableCell>
                  <TableCell>
                    <OptionCombobox
                      value={txn.category ?? ""}
                      options={categories}
                      transactionId={txn.transaction_id}
                      field="category"
                      disabled={isDemoMode}
                    />
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums",
                      txn.amount >= 0
                        ? "text-finance-green-light"
                        : "text-finance-red"
                    )}
                  >
                    {formatCurrency(txn.amount)}
                  </TableCell>
                  <TableCell>
                    <LoanSelect
                      value={txn.loan_id}
                      loans={activeLoans}
                      transactionId={txn.transaction_id}
                      disabled={isDemoMode}
                    />
                  </TableCell>
                  <TableCell>
                    <OptionCombobox
                      value={txn.notes ?? ""}
                      options={notes}
                      transactionId={txn.transaction_id}
                      field="notes"
                      disabled={isDemoMode}
                    />
                  </TableCell>
                  <TableCell>
                    <PnlFlagSelect
                      value={txn.pnl_override}
                      transactionId={txn.transaction_id}
                      disabled={isDemoMode}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <div className="mt-4 flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              disabled={page === 0}
              onClick={() => goToPage(page - 1)}
            >
              Previous
            </Button>
            <span className="text-sm text-muted-foreground">
              Page {page + 1} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages - 1}
              onClick={() => goToPage(page + 1)}
            >
              Next
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
