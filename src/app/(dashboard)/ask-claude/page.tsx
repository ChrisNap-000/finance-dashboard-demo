"use client";

import { useDemo } from "@/components/providers/demo-provider";
import { AskClaude } from "@/components/chat/ask-claude";
import { Card, CardContent } from "@/components/ui/card";
import { Info } from "lucide-react";

export default function AskClaudePage() {
  const { isDemoMode } = useDemo();

  if (isDemoMode) {
    return (
      <div className="py-4">
        <Card className="mx-auto max-w-lg">
          <CardContent className="flex items-center gap-3 p-6">
            <Info className="h-5 w-5 shrink-0 text-finance-blue" />
            <p className="text-sm text-muted-foreground">
              Ask Claude is not available in demo mode.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-8rem)] overflow-hidden max-sm:h-[calc(100dvh-5.5rem)] md:pointer-fine:h-[calc(100vh-10rem)]">
      <AskClaude />
    </div>
  );
}
