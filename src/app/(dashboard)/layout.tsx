"use client";

import { SessionLock } from "@/components/auth/session-lock";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { AppHeader } from "@/components/layout/app-header";
import { ErrorBoundary } from "@/components/error-boundary";
import { DataFreshnessNote } from "@/components/layout/data-freshness-note";
import { FeedbackButton } from "@/components/feedback/feedback-button";
import { PendingProvider } from "@/components/providers/pending-provider";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionLock>
      <PendingProvider>
        <div className="flex h-screen overflow-hidden max-sm:h-dvh">
          <AppSidebar />
          <div className="flex flex-1 flex-col overflow-hidden">
            <AppHeader />
            {/* Extra space at the bottom on laptops keeps content clear of FeedbackButton */}
            <main className="flex-1 overflow-y-auto p-4 sm:p-6 md:pointer-fine:pb-20">
              <DataFreshnessNote />
              <ErrorBoundary>{children}</ErrorBoundary>
            </main>
          </div>
          <FeedbackButton />
        </div>
      </PendingProvider>
    </SessionLock>
  );
}
