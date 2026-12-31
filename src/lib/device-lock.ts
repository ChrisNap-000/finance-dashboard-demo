// "Require sign-in on this device" (Settings, then Sign-In & Security). The
// choice is saved per browser, so a phone can ask every time while a laptop
// stays signed in. SessionLock applies it.

const ENABLED_KEY = "require_sign_in";
// Both are kept in sessionStorage, which starts empty when the app is opened fresh
const SIGNED_IN_KEY = "signed_in_here";
const LEFT_AT_KEY = "left_app_at";

/** How long the app can sit in the background before it locks. */
export const LOCK_AFTER_MS = 5 * 60 * 1000;

export function shouldLock({
  enabled,
  signedInHere,
  leftAt,
  now,
}: {
  enabled: boolean;
  /** Signed in since this window was opened. */
  signedInHere: boolean;
  /** When the app last went to the background, or null if it hasn't. */
  leftAt: number | null;
  now: number;
}): boolean {
  if (!enabled) return false;
  if (!signedInHere) return true;
  if (leftAt === null) return false;
  const away = now - leftAt;
  // Also lock when the time makes no sense, such as after the clock was moved back
  return !(away >= 0 && away < LOCK_AFTER_MS);
}

const listeners = new Set<() => void>();

export function subscribeToLock(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function isLockEnabled(): boolean {
  try {
    return localStorage.getItem(ENABLED_KEY) === "true";
  } catch {
    return false;
  }
}

/** Returns false when the browser blocks storage and the choice can't be saved. */
export function setLockEnabled(enabled: boolean): boolean {
  try {
    // Turning it on shouldn't lock the person who is using the app right now
    markSignedIn();
    localStorage.setItem(ENABLED_KEY, String(enabled));
  } catch {
    return false;
  }
  listeners.forEach((notify) => notify());
  return true;
}

/** Call after every completed sign-in. */
export function markSignedIn() {
  try {
    sessionStorage.setItem(SIGNED_IN_KEY, "true");
    sessionStorage.removeItem(LEFT_AT_KEY);
  } catch {
    // Storage blocked, so the lock can't be on either
  }
}

export function clearSignedIn() {
  try {
    sessionStorage.removeItem(SIGNED_IN_KEY);
    sessionStorage.removeItem(LEFT_AT_KEY);
  } catch {
    // Nothing was saved
  }
}

/**
 * Keeps the first time until the lock is checked. A page in the background can
 * also be closed, such as when a tapped notification loads another page, and
 * that must not restart the timer.
 */
export function markLeft() {
  try {
    if (sessionStorage.getItem(LEFT_AT_KEY) !== null) return;
    sessionStorage.setItem(LEFT_AT_KEY, String(Date.now()));
  } catch {
    // Storage blocked, so the lock can't be on either
  }
}

/**
 * Whether this window has to sign in again now. If not, resets the timer, but
 * only when the app is on screen: a page loading in the background isn't a return.
 */
export function checkLock(visible: boolean): boolean {
  if (!isLockEnabled()) return false;
  // Demo mode only shows sample data
  if (sessionStorage.getItem("demo_mode") === "true") return false;

  const leftAt = sessionStorage.getItem(LEFT_AT_KEY);
  const lock = shouldLock({
    enabled: true,
    signedInHere: sessionStorage.getItem(SIGNED_IN_KEY) === "true",
    leftAt: leftAt === null ? null : Number(leftAt),
    now: Date.now(),
  });
  if (!lock && visible) sessionStorage.removeItem(LEFT_AT_KEY);
  return lock;
}
