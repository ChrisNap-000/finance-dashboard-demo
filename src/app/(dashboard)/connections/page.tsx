"use client";

import { useDemo } from "@/components/providers/demo-provider";
import { ConnectionsManager } from "@/components/plaid/connections-manager";
import { Card, CardContent } from "@/components/ui/card";
import { Info } from "lucide-react";

export default function ConnectionsPage() {
  const { isDemoMode } = useDemo();

  if (isDemoMode) {
    return (
      <div className="py-4">
        <Card className="mx-auto max-w-lg">
          <CardContent className="flex items-center gap-3 p-6">
            <Info className="h-5 w-5 shrink-0 text-finance-blue" />
            <p className="text-sm text-muted-foreground">
              Managing Plaid connections is not available in demo mode.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl py-4">
      <ConnectionsManager />
    </div>
  );
}
