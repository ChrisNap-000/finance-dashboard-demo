import { afterEach, describe, expect, it, vi } from "vitest";
import { LOCK_AFTER_MS, checkLock, markLeft, markSignedIn, setLockEnabled, shouldLock } from "@/lib/device-lock";

const now = 1_000_000_000;
const inUse = { enabled: true, signedInHere: true, leftAt: null, now };

describe("shouldLock", () => {
  it("never locks a device with the setting off", () => {
    expect(shouldLock({ enabled: false, signedInHere: false, leftAt: 0, now })).toBe(false);
  });

  it("locks when the app is opened fresh", () => {
    expect(shouldLock({ ...inUse, signedInHere: false })).toBe(true);
  });

  it("stays open while in use and after a short break", () => {
    expect(shouldLock(inUse)).toBe(false);
    expect(shouldLock({ ...inUse, leftAt: now - LOCK_AFTER_MS + 1 })).toBe(false);
  });

  it("locks once the time limit is reached", () => {
    expect(shouldLock({ ...inUse, leftAt: now - LOCK_AFTER_MS })).toBe(true);
  });

  it("locks when the saved time can't be trusted", () => {
    expect(shouldLock({ ...inUse, leftAt: now + 1000 })).toBe(true);
    expect(shouldLock({ ...inUse, leftAt: NaN })).toBe(true);
  });
});

describe("the time away", () => {
  const storage = () => {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    };
  };
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("isn't restarted when a page in the background is closed", () => {
    vi.useFakeTimers();
    vi.stubGlobal("localStorage", storage());
    vi.stubGlobal("sessionStorage", storage());
    setLockEnabled(true);

    markLeft(); // the app goes to the background
    vi.advanceTimersByTime(LOCK_AFTER_MS);
    markLeft(); // a tapped notification replaces the page
    expect(checkLock(true)).toBe(true);

    markSignedIn();
    markLeft();
    vi.advanceTimersByTime(LOCK_AFTER_MS - 1);
    expect(checkLock(true)).toBe(false);
    // Coming back in time does restart it
    markLeft();
    vi.advanceTimersByTime(LOCK_AFTER_MS - 1);
    expect(checkLock(true)).toBe(false);
  });

  it("isn't restarted when a page loads in the background", () => {
    vi.useFakeTimers();
    vi.stubGlobal("localStorage", storage());
    vi.stubGlobal("sessionStorage", storage());
    setLockEnabled(true);
    markSignedIn();

    markLeft(); // the app goes to the background
    vi.advanceTimersByTime(LOCK_AFTER_MS - 1);
    // A tapped notification loads a page that isn't on screen yet
    expect(checkLock(false)).toBe(false);
    markLeft();
    vi.advanceTimersByTime(1);
    expect(checkLock(true)).toBe(true);
  });
});
