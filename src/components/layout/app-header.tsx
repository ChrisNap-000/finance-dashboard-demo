"use client";

import { MobileSidebar } from "./mobile-sidebar";
import { DemoBanner } from "./demo-banner";
import { ConnectionAlert } from "./connection-alert";
import { PendingToggle } from "./pending-toggle";

export function AppHeader() {
  return (
    <header className="flex h-14 items-center gap-4 border-b border-border bg-background px-6 max-sm:gap-2 max-sm:px-4">
      <MobileSidebar />
      <div className="min-w-0 flex-1">
        <DemoBanner />
        <ConnectionAlert />
      </div>
      <PendingToggle />
    </header>
  );
}
