"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { useAccountNames } from "@/hooks/use-account-names";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import {
  insertStartingBalance,
  type BalanceInsert,
} from "@/lib/queries/insert-balance";
import { formatCurrency, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Info, CheckCircle } from "lucide-react";

interface PendingBalance {
  account_id: number;
  account_name: string;
  balance: number;
  recorded_date: string;
  notes: string;
}

function todayString(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function AddBalanceForm() {
  const { isDemoMode } = useDemo();
  const { user } = useAuth();
  const { data: accountNames, isLoading } = useAccountNames();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<"form" | "confirm" | "success">("form");
  const [pending, setPending] = useState<PendingBalance | null>(null);

  const [accountName, setAccountName] = useState("");
  const [balance, setBalance] = useState("");
  const [recordedDate, setRecordedDate] = useState(todayString());
  const [notes, setNotes] = useState("");

  const mutation = useMutation({
    mutationFn: async (data: BalanceInsert) => {
      const supabase = getSupabaseBrowserClient();
      await insertStartingBalance(supabase, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["accountBalances"] });
      queryClient.invalidateQueries({ queryKey: ["dataFreshness"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      setStep("success");
    },
  });

  if (isDemoMode) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardContent className="flex items-center gap-3 p-6">
          <Info className="h-5 w-5 shrink-0 text-finance-blue" />
          <p className="text-sm text-muted-foreground">
            Adding starting balances is not available in demo mode.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (isLoading || !accountNames) {
    return (
      <div className="mx-auto max-w-lg">
        <div className="h-64 animate-pulse rounded-lg bg-card" />
      </div>
    );
  }

  const retirementOnly = Object.keys(accountNames).filter(
    (name) => name === "Retirement"
  );

  // Auto-select Retirement if available
  if (!accountName && retirementOnly.length > 0) {
    setAccountName(retirementOnly[0]);
  }

  const handleReview = (e: React.FormEvent) => {
    e.preventDefault();
    setPending({
      account_id: accountNames[accountName],
      account_name: accountName,
      balance: parseFloat(balance),
      recorded_date: recordedDate,
      notes,
    });
    setStep("confirm");
  };

  const handleConfirm = () => {
    if (!pending || !user) return;
    mutation.mutate({
      account_id: pending.account_id,
      balance: pending.balance,
      recorded_date: pending.recorded_date,
      notes: pending.notes || null,
      user_id: user.id,
    });
  };

  const handleAddAnother = () => {
    setStep("form");
    setPending(null);
    setAccountName("");
    setBalance("");
    setRecordedDate(todayString());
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
          <p className="text-lg font-semibold">Starting Balance Saved</p>
          <Button onClick={handleAddAnother}>Add Another</Button>
        </CardContent>
      </Card>
    );
  }

  if (step === "confirm" && pending) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <CardTitle>Review Starting Balance</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <ConfirmField label="Account" value={pending.account_name} />
            <ConfirmField
              label="Balance"
              value={formatCurrency(pending.balance)}
            />
            <ConfirmField
              label="Recorded Date"
              value={formatDate(pending.recorded_date)}
            />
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
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <CardTitle>Add Retirement Balance</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-4 text-sm text-muted-foreground">
          Record a monthly balance snapshot for your Retirement account.
          Northfield and Lakeside balances are synced automatically via Plaid.
        </p>
        <form onSubmit={handleReview} className="space-y-4">
          <div className="space-y-2">
            <Label>Account</Label>
            <p className="text-sm font-medium">Retirement</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="balance">Balance</Label>
            <Input
              id="balance"
              type="number"
              step="0.01"
              value={balance}
              onChange={(e) => setBalance(e.target.value)}
              placeholder="0.00"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="recordedDate">Recorded Date</Label>
            <Input
              id="recordedDate"
              type="date"
              value={recordedDate}
              onChange={(e) => setRecordedDate(e.target.value)}
              required
            />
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
            disabled={!accountName || !balance}
          >
            Review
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
