"use client";

import { cadenceLabel, type NotSubscription } from "@/lib/recurring-charges";
import { useRestoreSubscription } from "@/hooks/use-recurring-charges";
import { formatCurrency, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Undo2 } from "lucide-react";

interface NotSubscriptionsCardProps {
  items: NotSubscription[];
  /** False in demo mode, which can't save */
  canEdit: boolean;
}

/** Everything marked "not a subscription", each with a way to undo it. */
export function NotSubscriptionsCard({ items, canEdit }: NotSubscriptionsCardProps) {
  const restore = useRestoreSubscription();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Not Subscriptions</CardTitle>
        <p className="text-xs text-muted-foreground">
          Charges you marked as not a subscription. They&apos;re left out of the list and totals above, but still count
          as spending everywhere else.
        </p>
      </CardHeader>
      <CardContent>
        {restore.error && (
          <p className="mb-2 text-sm text-destructive">Couldn&apos;t restore it: {restore.error.message}</p>
        )}
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Vendor</TableHead>
              <TableHead className="hidden md:table-cell">Account</TableHead>
              <TableHead className="hidden sm:table-cell">Schedule</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="hidden lg:table-cell">Last Charged</TableHead>
              {canEdit && (
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={item.id}>
                <TableCell className="font-medium">{item.vendor}</TableCell>
                <TableCell className="hidden md:table-cell">{item.account}</TableCell>
                <TableCell className="hidden sm:table-cell">
                  {item.cadence ? cadenceLabel(item.cadence) : "No longer regular"}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatCurrency(item.lastAmount)}</TableCell>
                <TableCell className="hidden lg:table-cell">{formatDate(item.lastDate)}</TableCell>
                {canEdit && (
                  <TableCell className="text-right">
                    <Button
                      variant="outline"
                      size="xs"
                      disabled={restore.isPending}
                      onClick={() => restore.mutate(item.flaggedIds)}
                      aria-label={`Remove the not a subscription flag from ${item.vendor}`}
                    >
                      <Undo2 />
                      Restore
                    </Button>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
