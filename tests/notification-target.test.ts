import { existsSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readTarget, takeNotificationTarget, watchNotificationTarget } from "@/lib/notification-target";
import { NOTIFICATION_PATHS } from "@/lib/notifications";

const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

afterEach(() => vi.unstubAllGlobals());

describe("readTarget", () => {
  it("accepts every page a notification opens, and each one exists", () => {
    for (const path of NOTIFICATION_PATHS) {
      expect(readTarget({ path, at: NOW }, NOW)).toBe(path);
      expect(existsSync(`src/app/(dashboard)${path}/page.tsx`), path).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const path of ["https://evil.com", "//evil.com", "/budget/../login", "/budget?x=1", "/api/chat", "", null, 5]) {
      expect(readTarget({ path, at: NOW }, NOW), String(path)).toBeNull();
    }
    expect(readTarget(undefined, NOW)).toBeNull();
  });

  it("expires after 10 minutes, or when the time makes no sense", () => {
    const at = (at: unknown) => readTarget({ path: "/budget", at }, NOW);
    expect(at(NOW - 9 * MINUTE)).toBe("/budget");
    expect(at(NOW - 10 * MINUTE)).toBeNull();
    expect(at(NOW + MINUTE)).toBeNull();
    expect(at("now")).toBeNull();
  });
});

describe("a tapped notification", () => {
  // Runs the real public/sw.js with stand-ins for the browser
  async function tap(url: string | undefined) {
    const store = new Map<string, Map<string, Response>>();
    const fakeCaches = {
      has: async (name: string) => store.has(name),
      delete: async (name: string) => store.delete(name),
      open: async (name: string) => {
        if (!store.has(name)) store.set(name, new Map());
        const cache = store.get(name)!;
        return {
          put: async (key: string, value: Response) => void cache.set(key, value),
          match: async (key: string) => cache.get(key),
        };
      },
    };
    vi.stubGlobal("caches", fakeCaches);
    const handlers: Record<string, (event: unknown) => void> = {};
    const openWindow = vi.fn();
    const self = {
      addEventListener: (name: string, handler: (event: unknown) => void) => (handlers[name] = handler),
      location: { origin: "https://app.test" },
      clients: { matchAll: async () => [], openWindow },
    };
    new Function("self", "caches", readFileSync("public/sw.js", "utf8"))(self, fakeCaches);
    let done: Promise<unknown> = Promise.resolve();
    handlers.notificationclick({
      notification: { close: () => {}, data: { url } },
      waitUntil: (promise: Promise<unknown>) => (done = promise),
    });
    await done;
    return openWindow.mock.calls[0][0];
  }

  it("is remembered for after sign-in, once", async () => {
    expect(await tap("/subscriptions")).toBe("https://app.test/subscriptions");
    expect(await takeNotificationTarget()).toBe("/subscriptions");
    expect(await takeNotificationTarget()).toBeNull();
  });

  // Stands in for the browser's page, which starts in the background
  function backgroundPage() {
    const page = Object.assign(new EventTarget(), { visibilityState: "hidden" });
    vi.stubGlobal("document", page);
    return {
      show() {
        page.visibilityState = "visible";
        page.dispatchEvent(new Event("visibilitychange"));
      },
    };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

  it("is kept for after sign-in when its page loads in the background and then locks", async () => {
    await tap("/budget");
    const page = backgroundPage();
    let locking = false;
    const open = vi.fn();
    watchNotificationTarget(() => locking, open);
    await settle();
    locking = true; // away too long, so coming back locks the app
    page.show();
    await settle();
    expect(open).not.toHaveBeenCalled();
    expect(await takeNotificationTarget()).toBe("/budget");
  });

  it("opens once the app comes on screen, if it didn't lock", async () => {
    await tap("/budget");
    const page = backgroundPage();
    const open = vi.fn();
    watchNotificationTarget(() => false, open);
    page.show();
    await settle();
    expect(open.mock.calls).toEqual([["/budget"]]);
  });

  it("is kept for after sign-in when a page already in use comes back on screen", async () => {
    const page = backgroundPage();
    const open = vi.fn();
    watchNotificationTarget(() => false, open);
    page.show(); // in use, before the notification is tapped
    await settle();
    await tap("/budget"); // the session has ended, so this leads to the login page
    page.show();
    await settle();
    expect(open).not.toHaveBeenCalled();
    expect(await takeNotificationTarget()).toBe("/budget");
  });

  it("stops waiting when the page is closed", async () => {
    await tap("/budget");
    const page = backgroundPage();
    const open = vi.fn();
    watchNotificationTarget(() => false, open)();
    page.show();
    await settle();
    expect(open).not.toHaveBeenCalled();
  });

  it("never leads to another website", async () => {
    expect(await tap("https://evil.com/budget")).toBe("https://app.test");
    expect(await takeNotificationTarget()).toBeNull();
  });

  it("goes to the dashboard when nothing was saved or storage is blocked", async () => {
    vi.stubGlobal("caches", undefined);
    expect(await takeNotificationTarget()).toBeNull();
  });
});
