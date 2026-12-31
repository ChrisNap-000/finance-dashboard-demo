// Remembers the page of a tapped notification while the user signs in.
// public/sw.js saves it when a notification is tapped. It only says where to go
// after signing in, and is never used to decide whether someone is signed in.

import { NOTIFICATION_PATHS } from "@/lib/notifications";

// Both are also in public/sw.js, which can't import this file
const CACHE = "notification-target";
const KEY = "/notification-target";

/** Long enough to find a 6-digit code. After that, a sign-in is about something else. */
const VALID_FOR_MS = 10 * 60 * 1000;

/** The page to open, or null if what was saved is old or isn't a notification's page. */
export function readTarget(saved: unknown, now: number): string | null {
  const { path, at } = (saved ?? {}) as { path?: unknown; at?: unknown };
  if (typeof path !== "string" || !NOTIFICATION_PATHS.includes(path)) return null;
  if (typeof at !== "number" || !(now - at >= 0 && now - at < VALID_FOR_MS)) return null;
  return path;
}

/** Returns the tapped notification's page once, then forgets it. Null if there is none. */
export async function takeNotificationTarget(): Promise<string | null> {
  try {
    if (!(await caches.has(CACHE))) return null;
    const saved = await (await caches.open(CACHE)).match(KEY);
    await caches.delete(CACHE);
    return readTarget(await saved?.json(), Date.now());
  } catch {
    // Storage blocked, so nothing was saved either
    return null;
  }
}

/**
 * Opens a tapped notification's page the first time this page is on screen: now,
 * or later if it loaded in the background. The saved page is left alone while
 * the app is locking, and by a page that was already in use, because the app may
 * still ask for a sign-in, which needs it afterwards.
 * Returns a function that stops watching.
 */
export function watchNotificationTarget(isLocking: () => boolean, open: (path: string) => void): () => void {
  const stop = () => document.removeEventListener("visibilitychange", check);
  function check() {
    if (document.visibilityState !== "visible") return;
    stop();
    if (isLocking()) return;
    takeNotificationTarget().then((path) => {
      if (path) open(path);
    });
  }
  document.addEventListener("visibilitychange", check);
  check();
  return stop;
}
