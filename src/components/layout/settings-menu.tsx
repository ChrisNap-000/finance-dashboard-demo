"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Bell, ChevronUp, LogOut, MessageSquarePlus, Moon, Settings, ShieldCheck, Smartphone, Sun } from "lucide-react";
import { FeedbackDialog } from "@/components/feedback/feedback-dialog";
import { useAuth } from "@/components/providers/auth-provider";
import { useDemo } from "@/components/providers/demo-provider";
import { useIsLaptop } from "@/hooks/use-is-laptop";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

const ITEM = "gap-2 px-2 py-2";

/**
 * Settings button at the bottom of the desktop sidebar and the phone menu.
 * onLeave runs when an item leaves the page, so the phone menu can close.
 */
export function SettingsMenu({ onLeave }: { onLeave?: () => void }) {
  const pathname = usePathname();
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  // Laptops have the floating FeedbackButton instead
  const isLaptop = useIsLaptop();
  const { signOut } = useAuth();
  const { isDemoMode, canExitDemo, exitDemoMode } = useDemo();
  // Only read inside the popup, which never renders on the server, so there is
  // no hydration mismatch to guard against.
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  const handleLogout = async () => {
    onLeave?.();
    if (isDemoMode) {
      exitDemoMode();
    } else {
      await signOut();
      window.location.href = "/login";
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              className={cn(
                "w-full justify-start gap-3 px-3",
                pathname.startsWith("/settings") ? "text-finance-green-light" : "text-foreground"
              )}
            >
              <Settings className="h-4 w-4" />
              Settings
              <ChevronUp className="ml-auto h-4 w-4 text-muted-foreground" />
            </Button>
          }
        />
        <DropdownMenuContent side="top">
          <DropdownMenuItem className={ITEM} onClick={() => setTheme(isDark ? "light" : "dark")}>
            {isDark ? <Sun /> : <Moon />}
            {isDark ? "Light Mode" : "Dark Mode"}
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} render={<Link href="/settings" />} onClick={onLeave}>
            <Smartphone />
            Home Screen Icon
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} render={<Link href="/settings/security" />} onClick={onLeave}>
            <ShieldCheck />
            Sign-In &amp; Security
          </DropdownMenuItem>
          <DropdownMenuItem className={ITEM} render={<Link href="/settings/notifications" />} onClick={onLeave}>
            <Bell />
            Notifications
          </DropdownMenuItem>
          {!isLaptop && (
            <DropdownMenuItem className={ITEM} onClick={() => setFeedbackOpen(true)}>
              <MessageSquarePlus />
              Send Feedback
            </DropdownMenuItem>
          )}
          {(canExitDemo || !isDemoMode) && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem className={ITEM} onClick={handleLogout}>
                <LogOut />
                {isDemoMode ? "Exit Demo" : "Sign Out"}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
    </>
  );
}
