"use client";

import { useState } from "react";
import type { ContributionFrequency, ContributionSchedule } from "@/lib/investment-returns";
import {
  useDeleteContributionSchedule,
  useInsertManualInvestmentFlow,
  useUpsertContributionSchedule,
} from "@/hooks/use-investment-data";
import { formatCurrency, formatDate } from "@/lib/format";
import { RETIREMENT_PAYROLL_VENDOR } from "@/config/constants";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Trash2 } from "lucide-react";

export interface InvestmentAccount {
  account_id: number;
  account_name: string;
  /** Earliest balance snapshot, YYYY-MM-DD; default start for a first schedule */
  first_snapshot: string | null;
}

const FREQUENCY_LABEL: Record<ContributionFrequency, string> = {
  payroll: "Every paycheck",
  monthly: "Monthly",
  semimonthly: "Twice a month",
  biweekly: "Every 2 weeks",
};

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** e.g. "every Acme Payroll paycheck", "every 2 weeks" */
function describeFrequency(s: Pick<ContributionSchedule, "frequency" | "payroll_vendor">): string {
  return s.frequency === "payroll"
    ? `every ${s.payroll_vendor ?? "payroll"} paycheck`
    : FREQUENCY_LABEL[s.frequency].toLowerCase();
}

/** The schedule version in force today (latest effective date on or before today). */
export function currentSchedule(list: ContributionSchedule[]): ContributionSchedule | null {
  const t = today();
  const active = list.filter((s) => s.effective_date <= t);
  return active.at(-1) ?? null;
}

// ---------- Set / change the recurring amount ----------

function ScheduleDialog({
  open,
  onOpenChange,
  account,
  current,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: InvestmentAccount;
  current: ContributionSchedule | null;
}) {
  const mutation = useUpsertContributionSchedule();
  // First schedule: start at the first snapshot so every tracked month is
  // covered. Changing it: start today, so earlier months keep the old amount.
  const [effectiveDate, setEffectiveDate] = useState(
    current ? today() : (account.first_snapshot ?? today())
  );
  const [amount, setAmount] = useState(current ? String(current.amount) : "");
  const [frequency, setFrequency] = useState<ContributionFrequency>(current?.frequency ?? "payroll");
  const payrollVendor = current?.payroll_vendor ?? RETIREMENT_PAYROLL_VENDOR;
  const [anchorDate, setAnchorDate] = useState(current?.anchor_date ?? effectiveDate);
  const [notes, setNotes] = useState("");

  const parsed = Number(amount);
  const valid =
    amount !== "" && Number.isFinite(parsed) && parsed >= 0 && /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate) &&
    (frequency === "payroll" || /^\d{4}-\d{2}-\d{2}$/.test(anchorDate));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    mutation.mutate(
      {
        account_id: account.account_id,
        amount: Math.round(parsed * 100) / 100,
        frequency,
        payroll_vendor: frequency === "payroll" ? payrollVendor : undefined,
        effective_date: effectiveDate,
        anchor_date: frequency === "payroll" ? effectiveDate : anchorDate,
        notes: notes.trim() || undefined,
      },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{current ? "Change" : "Set"} {account.account_name} contribution</DialogTitle>
            <DialogDescription>
              Enter it once. It repeats on the schedule below until you enter a new amount. Include any employer
              match, since that&apos;s money going in, not market growth.
              {frequency === "payroll" &&
                ` "Every paycheck" adds one contribution on each date a ${payrollVendor} deposit posts; a paycheck split between checking and savings counts once.`}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="contribAmount">Amount per contribution</Label>
              <Input
                id="contribAmount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label>How often</Label>
              <Select value={frequency} onValueChange={(v) => v && setFrequency(v as ContributionFrequency)}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue>
                    {frequency === "payroll" ? `Every ${payrollVendor} paycheck` : FREQUENCY_LABEL[frequency]}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(FREQUENCY_LABEL) as ContributionFrequency[]).map((f) => (
                    <SelectItem key={f} value={f}>
                      {f === "payroll" ? `Every ${payrollVendor} paycheck` : FREQUENCY_LABEL[f]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className={frequency === "payroll" ? "grid gap-3" : "grid grid-cols-2 gap-3"}>
            <div className="space-y-2">
              <Label htmlFor="contribEffective">Applies from</Label>
              <Input
                id="contribEffective"
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                required
              />
            </div>
            {frequency !== "payroll" && (
              <div className="space-y-2">
                <Label htmlFor="contribAnchor">A contribution date</Label>
                <Input
                  id="contribAnchor"
                  type="date"
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  required
                />
              </div>
            )}
          </div>
          {frequency !== "payroll" && (
            <p className="-mt-2 text-xs text-muted-foreground">
              The contribution date sets the day of the month (or the 2-week cycle), e.g. a payday.
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="contribNotes">Notes</Label>
            <Textarea
              id="contribNotes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional, e.g. 6% + 4% match"
              rows={2}
            />
          </div>

          {current && (
            <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
              Currently {formatCurrency(current.amount)} {describeFrequency(current)} since{" "}
              {formatDate(current.effective_date)}.{" "}
              {current.effective_date === effectiveDate
                ? "Saving replaces that version."
                : "Saving adds a new version; dates before it keep the old amount."}
            </p>
          )}

          {mutation.error && <p className="text-sm text-destructive">{(mutation.error as Error).message}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- One-off deposit / withdrawal ----------

function OneOffDialog({
  open,
  onOpenChange,
  accounts,
  defaultAccountId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: InvestmentAccount[];
  defaultAccountId: number;
}) {
  const mutation = useInsertManualInvestmentFlow();
  const [accountId, setAccountId] = useState(defaultAccountId);
  const [direction, setDirection] = useState<"in" | "out">("in");
  const [date, setDate] = useState(today());
  const [amount, setAmount] = useState("");
  const [notes, setNotes] = useState("");

  const parsed = Number(amount);
  const valid = amount !== "" && Number.isFinite(parsed) && parsed > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);
  const accountName = accounts.find((a) => a.account_id === accountId)?.account_name ?? "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    const value = Math.round(parsed * 100) / 100;
    mutation.mutate(
      {
        account_id: accountId,
        transaction_date: date,
        amount: direction === "in" ? value : -value,
        notes: notes.trim() || undefined,
      },
      { onSuccess: () => onOpenChange(false) }
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Add a one-off deposit or withdrawal</DialogTitle>
            <DialogDescription>
              For money the sync and the recurring schedule don&apos;t cover, like a rollover or a bonus contribution.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Account</Label>
              <Select value={String(accountId)} onValueChange={(v) => v && setAccountId(Number(v))}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue>{accountName}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.account_id} value={String(a.account_id)}>
                      {a.account_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Type</Label>
              <Select value={direction} onValueChange={(v) => v && setDirection(v as "in" | "out")}>
                <SelectTrigger className="w-full text-sm">
                  <SelectValue>{direction === "in" ? "Deposit" : "Withdrawal"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="in">Deposit</SelectItem>
                  <SelectItem value="out">Withdrawal</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="oneOffAmount">Amount</Label>
              <Input
                id="oneOffAmount"
                type="number"
                min="0.01"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0.00"
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="oneOffDate">Date</Label>
              <Input id="oneOffDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="oneOffNotes">Notes</Label>
            <Textarea id="oneOffNotes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>

          {mutation.error && <p className="text-sm text-destructive">{(mutation.error as Error).message}</p>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>
              Cancel
            </Button>
            <Button type="submit" disabled={!valid || mutation.isPending}>
              {mutation.isPending ? "Saving..." : "Save"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------- Card ----------

interface ContributionScheduleCardProps {
  /** Accounts whose deposits come from a schedule (MANUAL_CONTRIBUTION_ACCOUNTS) */
  scheduleAccounts: InvestmentAccount[];
  /** Every investment account, for one-off entries */
  allAccounts: InvestmentAccount[];
  schedules: ContributionSchedule[];
  canEdit: boolean;
}

export function ContributionScheduleCard({
  scheduleAccounts,
  allAccounts,
  schedules,
  canEdit,
}: ContributionScheduleCardProps) {
  const [editing, setEditing] = useState<number | null>(null);
  const [oneOffOpen, setOneOffOpen] = useState(false);
  const [dialogKey, setDialogKey] = useState(0);
  const deleteMutation = useDeleteContributionSchedule();

  if (scheduleAccounts.length === 0 && allAccounts.length === 0) return null;
  const editingAccount = scheduleAccounts.find((a) => a.account_id === editing) ?? null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle className="text-base">Recurring Contributions</CardTitle>
          <p className="text-xs text-muted-foreground">
            For accounts the bank connection can&apos;t see deposits for. Without this, every contribution would count as
            market growth.
          </p>
        </div>
        {canEdit && allAccounts.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setDialogKey((k) => k + 1);
              setOneOffOpen(true);
            }}
          >
            Add one-off
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {scheduleAccounts.map((account) => {
          const list = schedules
            .filter((s) => s.account_id === account.account_id)
            .sort((a, b) => a.effective_date.localeCompare(b.effective_date));
          const current = currentSchedule(list);
          return (
            <div key={account.account_id} className="rounded-lg border border-border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium">{account.account_name}</p>
                  <p className="text-sm text-muted-foreground">
                    {current
                      ? current.amount > 0
                        ? `${formatCurrency(current.amount)} ${describeFrequency(current)} since ${formatDate(current.effective_date)}`
                        : `Stopped since ${formatDate(current.effective_date)}`
                      : "Not set. Returns for this account stay hidden until it is."}
                  </p>
                </div>
                {canEdit && (
                  <Button
                    size="sm"
                    onClick={() => {
                      setDialogKey((k) => k + 1);
                      setEditing(account.account_id);
                    }}
                  >
                    {current ? "Change amount" : "Set amount"}
                  </Button>
                )}
              </div>
              {list.length > 0 && (
                <ul className="mt-3 space-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                  {[...list].reverse().map((s) => (
                    <li key={s.schedule_id} className="flex items-center justify-between gap-2">
                      <span>
                        From {formatDate(s.effective_date)}: {formatCurrency(s.amount)} {describeFrequency(s)}
                        {s.notes ? ` · ${s.notes}` : ""}
                      </span>
                      {canEdit && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0"
                          aria-label="Delete this version"
                          disabled={deleteMutation.isPending}
                          onClick={() => {
                            if (window.confirm("Delete this contribution version?")) deleteMutation.mutate(s.schedule_id);
                          }}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
        {!canEdit && <p className="text-xs text-muted-foreground">Editing is off in demo mode.</p>}
        {deleteMutation.error && (
          <p className="text-sm text-destructive">{(deleteMutation.error as Error).message}</p>
        )}
      </CardContent>

      {editingAccount && (
        <ScheduleDialog
          key={`s-${dialogKey}`}
          open
          onOpenChange={(o) => !o && setEditing(null)}
          account={editingAccount}
          current={currentSchedule(
            schedules
              .filter((s) => s.account_id === editingAccount.account_id)
              .sort((a, b) => a.effective_date.localeCompare(b.effective_date))
          )}
        />
      )}
      {oneOffOpen && (
        <OneOffDialog
          key={`o-${dialogKey}`}
          open
          onOpenChange={setOneOffOpen}
          accounts={allAccounts}
          defaultAccountId={(scheduleAccounts[0] ?? allAccounts[0]).account_id}
        />
      )}
    </Card>
  );
}
