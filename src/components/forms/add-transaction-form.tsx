"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { useAccountNames } from "@/hooks/use-account-names";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  insertTransaction,
  type TransactionInsert,
} from "@/lib/queries/insert-transaction";
import { formatCurrency, formatDate } from "@/lib/format";
import {
  ACCOUNT_DROPDOWN_ORDER,
  TRANSACTION_TYPES,
  CATEGORIES,
} from "@/config/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Info, CheckCircle } from "lucide-react";

interface PendingTransaction {
  transaction_date: string;
  account_id: number;
  account_name: string;
  transaction_type: string;
  vendor_name: string;
  amount: number;
  category: string | null;
  check_number: string;
  notes: string;
}

function sortAccountNames(
  accountNames: Record<string, number>
): string[] {
  const names = Object.keys(accountNames);
  const ordered: string[] = [];
  for (const name of ACCOUNT_DROPDOWN_ORDER) {
    if (names.includes(name)) ordered.push(name);
  }
  for (const name of names.sort()) {
    if (!ordered.includes(name)) ordered.push(name);
  }
  return ordered;
}

function todayString(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function AddTransactionForm() {
  const { isDemoMode } = useDemo();
  const { user } = useAuth();
  const { data: accountNames, isLoading } = useAccountNames();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<"form" | "confirm" | "success">("form");
  const [pending, setPending] = useState<PendingTransaction | null>(null);

  const [date, setDate] = useState(todayString());
  const [accountName, setAccountName] = useState("");
  const [transactionType, setTransactionType] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [otherCategory, setOtherCategory] = useState("");
  const [checkNumber, setCheckNumber] = useState("");
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: async (data: TransactionInsert) => {
      const supabase = getSupabaseBrowserClient();
      await insertTransaction(supabase, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["accountBalances"] });
      queryClient.invalidateQueries({ queryKey: ["recurringCharges"] });
      queryClient.invalidateQueries({ queryKey: ["dataFreshness"] });
      setStep("success");
    },
  });

  if (isDemoMode) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardContent className="flex items-center gap-3 p-6">
          <Info className="h-5 w-5 shrink-0 text-finance-blue" />
          <p className="text-sm text-muted-foreground">
            Adding transactions is not available in demo mode.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isLoading || !accountNames) {
    return (
      <div className="mx-auto max-w-2xl">
        <div className="h-96 animate-pulse rounded-lg bg-card" />
      </div>
    );
  }

  const sortedAccounts = sortAccountNames(accountNames);

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedCategory =
      category === "Other"
        ? otherCategory || null
        : category || null;

    setPending({
      transaction_date: date,
      account_id: accountNames[accountName],
      account_name: accountName,
      transaction_type: transactionType,
      vendor_name: vendorName,
      amount: parseFloat(amount),
      category: resolvedCategory,
      check_number: checkNumber,
      notes,
    });
    setStep("confirm");
  };

  const handleConfirm = () => {
    if (!pending || !user) return;
    mutation.mutate({
      transaction_date: pending.transaction_date,
      account_id: pending.account_id,
      transaction_type: pending.transaction_type,
      vendor_name: pending.vendor_name || null,
      amount: pending.amount,
      category: pending.category,
      check_number: pending.check_number || null,
      notes: pending.notes || null,
      user_id: user.id,
    });
  };

  const handleAddAnother = () => {
    setStep("form");
    setPending(null);
    setDate(todayString());
    setAccountName("");
    setTransactionType("");
    setVendorName("");
    setAmount("");
    setCategory("");
    setOtherCategory("");
    setCheckNumber("");
    setNotes("");
    mutation.reset();
  };

  if (step === "success") {
    return (
      <Card className="mx-auto max-w-lg">
        <CardContent className="flex flex-col items-center gap-4 p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-finance-green/20">
            <CheckCircle className="h-6 w-6 text-finance-green-light" />
          </div>
          <p className="text-lg font-semibold">Transaction Saved</p>
          <Button onClick={handleAddAnother}>Add Another</Button>
        </CardContent>
      </Card>
    );
  }

  if (step === "confirm" && pending) {
    return (
      <Card className="mx-auto max-w-2xl">
        <CardHeader>
          <CardTitle>Review Transaction</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <ConfirmField label="Date" value={formatDate(pending.transaction_date)} />
            <ConfirmField label="Account" value={pending.account_name} />
            <ConfirmField label="Type" value={pending.transaction_type} />
            <ConfirmField label="Vendor" value={pending.vendor_name || "—"} />
            <ConfirmField
              label="Amount"
              value={formatCurrency(pending.amount)}
            />
            <ConfirmField label="Category" value={pending.category || "—"} />
            <ConfirmField label="Check #" value={pending.check_number || "—"} />
            <ConfirmField label="Notes" value={pending.notes || "—"} />
          </div>

          {mutation.error && (
            <p className="text-sm text-destructive">
              {(mutation.error as Error).message}
            </p>
          )}

          <div className="flex gap-3">
            <Button
              onClick={handleConfirm}
              disabled={mutation.isPending}
              className="flex-1"
            >
              {mutation.isPending ? "Saving..." : "Confirm & Save"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setStep("form")}
              disabled={mutation.isPending}
              className="flex-1"
            >
              Go Back & Edit
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <CardTitle>Add Transaction</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleReview} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="date">Transaction Date</Label>
              <Input
                id="date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="account">Account</Label>
              <Select value={accountName} onValueChange={(v) => setAccountName(v ?? "")} required>
                <SelectTrigger id="account">
                  <SelectValue placeholder="Select account" />
                </SelectTrigger>
                <SelectContent>
                  {sortedAccounts.map((name) => (
                    <SelectItem key={name} value={name}>
                      {name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="type">Transaction Type</Label>
              <Select value={transactionType} onValueChange={(v) => setTransactionType(v ?? "")} required>
                <SelectTrigger id="type">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {TRANSACTION_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="vendor">Vendor Name</Label>
              <Input
                id="vendor"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="e.g. Amazon, Walmart"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">Amount</Label>
              <Input
                id="amount"
                type="number"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="category">Category</Label>
              <Select value={category} onValueChange={(v) => setCategory(v ?? "")}>
                <SelectTrigger id="category">
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {category === "Other" && (
              <div className="space-y-2">
                <Label htmlFor="otherCategory">Specify Category</Label>
                <Input
                  id="otherCategory"
                  value={otherCategory}
                  onChange={(e) => setOtherCategory(e.target.value)}
                  placeholder="Enter category"
                />
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="checkNumber">Check Number</Label>
              <Input
                id="checkNumber"
                value={checkNumber}
                onChange={(e) => setCheckNumber(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes</Label>
            <Textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes"
              rows={3}
            />
          </div>

          <Button
            type="submit"
            className="w-full"
            disabled={!accountName || !transactionType || !amount}
          >
            Review Transaction
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ConfirmField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}
