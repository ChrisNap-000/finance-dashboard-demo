"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { checkLock, isLockEnabled, markLeft } from "@/lib/device-lock";
import { watchNotificationTarget } from "@/lib/notification-target";
import { signOutThisDevice } from "@/lib/supabase/sign-out";

/**
 * Signs this device out when the app is opened fresh or comes back after
 * LOCK_AFTER_MS in the background, if "Require sign-in on this device" is on.
 * Also covers the page while the app is in the background, so balances don't
 * flash up before the check runs.
 */
export function SessionLock({ children }: { children: React.ReactNode }) {
  const [covered, setCovered] = useState(false);
  const locking = useRef(false);
  const router = useRouter();

  // Layout effect: runs before the first paint, so nothing shows before the check
  useLayoutEffect(() => {
    function check() {
      if (locking.current) return;
      const lock = checkLock(document.visibilityState === "visible");
      setCovered(lock);
      if (!lock) return;
      locking.current = true;
      // A full page load, so no data stays in memory
      signOutThisDevice().finally(() => window.location.replace("/login"));
    }
    function leave() {
      if (locking.current || !isLockEnabled()) return;
      markLeft();
      setCovered(true);
    }
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") leave();
      else check();
    }
    function onPageShow(event: PageTransitionEvent) {
      if (!event.persisted) return;
      // The Back button can bring back a page that was already locked
      if (locking.current) window.location.reload();
      else check();
    }

    check();
    // Loaded in the background: start the timer if it isn't running, since no event will
    if (document.visibilityState === "hidden") leave();
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  // A tapped notification's page, if the app opened on another one. Has to stay
  // after the effect above, so the lock is checked first when the app comes on
  // screen. A device that is locking keeps the page for after sign-in.
  useEffect(
    () =>
      watchNotificationTarget(
        () => locking.current,
        (path) => {
          if (path !== window.location.pathname) router.replace(path);
        }
      ),
    [router]
  );

  return (
    <>
      {children}
      {covered && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-background">
          <Lock className="h-8 w-8 text-muted-foreground" aria-label="Locked" />
        </div>
      )}
    </>
  );
}
