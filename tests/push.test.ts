import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebPushError } from "web-push";
import { deviceName, isPushEndpoint, parseSubscription } from "@/lib/push-device";

const sendNotification = vi.fn();
vi.mock("web-push", async (original) => ({
  ...(await original<typeof import("web-push")>()),
  sendNotification: (...args: unknown[]) => sendNotification(...args),
}));

const getUser = vi.fn();
const getAuthenticatorAssuranceLevel = vi.fn();
vi.mock("@/lib/supabase/server", () => ({
  getSupabaseServerClient: async () => ({ auth: { getUser, mfa: { getAuthenticatorAssuranceLevel } } }),
}));

// Records each query as [method, ...args] and answers with `result`
const calls: unknown[][] = [];
let result: { data: unknown; error: { message: string } | null };
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => {
    const query: unknown = new Proxy(
      {},
      {
        get: (_target, method: string) =>
          method === "then"
            ? (resolve: (value: unknown) => void) => resolve(result)
            : (...args: unknown[]) => {
                calls.push([method, ...args]);
                return query;
              },
      }
    );
    return query;
  },
}));

const devices = await import("@/app/api/notifications/devices/route");
const test = await import("@/app/api/notifications/test/route");

const ENDPOINT = "https://web.push.apple.com/abc";
const SUBSCRIPTION = {
  endpoint: ENDPOINT,
  keys: { p256dh: Buffer.alloc(65, 4).toString("base64url"), auth: Buffer.alloc(16, 1).toString("base64url") },
};
const session = (currentLevel: string) => ({ data: { currentLevel, currentAuthenticationMethods: [] } });
const request = (method: string, body?: unknown, query = "") =>
  new Request(`http://localhost/api/notifications/devices${query}`, {
    method,
    headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => {
  vi.stubEnv("SUPABASE_USER_ID", "owner");
  vi.stubEnv("VAPID_PUBLIC_KEY", "public-key");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private-key");
  vi.spyOn(console, "error").mockImplementation(() => {});
  getUser.mockResolvedValue({ data: { user: { id: "owner" } } });
  getAuthenticatorAssuranceLevel.mockResolvedValue(session("aal2"));
  result = { data: [], error: null };
  calls.length = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  sendNotification.mockReset();
});

describe("isPushEndpoint", () => {
  it("accepts the browsers' push services", () => {
    for (const url of [
      ENDPOINT,
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://wns2-bn3p.notify.windows.com/w/?token=abc",
    ]) {
      expect(isPushEndpoint(url), url).toBe(true);
    }
  });

  it("refuses anything else", () => {
    for (const url of [
      "http://web.push.apple.com/abc",
      "https://web.push.apple.com:8443/abc",
      "https://web.push.apple.com.evil.com/abc",
      "https://web.push.apple.com@evil.com/abc",
      "https://evil.com/?web.push.apple.com",
      "https://169.254.169.254/latest",
      "https://localhost/abc",
      "not a url",
      null,
    ]) {
      expect(isPushEndpoint(url), String(url)).toBe(false);
    }
  });
});

describe("parseSubscription", () => {
  it("reads a browser's subscription and refuses bad keys", () => {
    expect(parseSubscription(SUBSCRIPTION)).toEqual({
      endpoint: ENDPOINT,
      p256dh_key: SUBSCRIPTION.keys.p256dh,
      auth_secret: SUBSCRIPTION.keys.auth,
    });
    expect(parseSubscription({ ...SUBSCRIPTION, keys: { ...SUBSCRIPTION.keys, auth: "short" } })).toBeNull();
    expect(parseSubscription({ endpoint: ENDPOINT })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
  });
});

it("names a device from its browser", () => {
  expect(deviceName("Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)")).toBe("iPhone");
  expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows computer");
  expect(deviceName(null)).toBe("Other device");
});

describe("notification routes", () => {
  it("refuse a visitor, a password-only session, another user and an unset owner", async () => {
    const routes = [
      () => devices.GET(),
      () => devices.POST(request("POST", SUBSCRIPTION)),
      () => devices.DELETE(request("DELETE", undefined, "?id=1")),
      () => test.POST(request("POST", { id: 1 })),
    ];
    for (const route of routes) {
      getUser.mockResolvedValueOnce({ data: { user: null } });
      expect((await route()).status).toBe(401);
      getAuthenticatorAssuranceLevel.mockResolvedValueOnce(session("aal1"));
      expect((await route()).status).toBe(401);
      getUser.mockResolvedValueOnce({ data: { user: { id: "someone-else" } } });
      expect((await route()).status).toBe(403);
      vi.stubEnv("SUPABASE_USER_ID", "");
      expect((await route()).status).toBe(403);
      vi.stubEnv("SUPABASE_USER_ID", "owner");
    }
    expect(calls).toEqual([]);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("lists devices without their keys, and never returns the private key", async () => {
    result.data = [{ push_subscription_id: 1, endpoint: ENDPOINT, device_name: "iPhone", inserted_at: "2026-12-30" }];
    const text = await (await devices.GET()).text();
    expect(JSON.parse(text)).toEqual({
      publicKey: "public-key",
      devices: [{ id: 1, endpoint: ENDPOINT, name: "iPhone", addedAt: "2026-12-30" }],
    });
    expect(text).not.toContain("private-key");
    expect(calls).toContainEqual(["eq", "user_id", "owner"]);
  });

  it("saves a device for the signed-in user, whatever the body says", async () => {
    expect((await devices.POST(request("POST", { ...SUBSCRIPTION, user_id: "someone-else" }))).status).toBe(201);
    expect(calls.find(([method]) => method === "upsert")![1]).toEqual({
      endpoint: ENDPOINT,
      p256dh_key: SUBSCRIPTION.keys.p256dh,
      auth_secret: SUBSCRIPTION.keys.auth,
      device_name: "iPhone",
      user_id: "owner",
    });
    expect((await devices.POST(request("POST", { ...SUBSCRIPTION, endpoint: "https://evil.com/x" }))).status).toBe(400);
  });

  it("removes and tests only the user's own devices", async () => {
    expect((await devices.DELETE(request("DELETE", undefined, "?id=5"))).status).toBe(200);
    expect(calls).toContainEqual(["eq", "user_id", "owner"]);
    expect((await devices.DELETE(request("DELETE"))).status).toBe(400);
    result.data = null;
    expect((await test.POST(request("POST", { id: 5 }))).status).toBe(404);
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("sends a test, and drops a device that stopped accepting them", async () => {
    result.data = { endpoint: ENDPOINT, p256dh_key: "p", auth_secret: "a" };
    expect((await test.POST(request("POST", { id: 5 }))).status).toBe(200);
    expect(sendNotification.mock.calls[0][0]).toEqual({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } });

    sendNotification.mockRejectedValueOnce(new WebPushError("gone", 410, {}, "", ENDPOINT));
    expect((await test.POST(request("POST", { id: 5 }))).status).toBe(410);
    expect(calls).toContainEqual(["delete"]);

    sendNotification.mockRejectedValueOnce(new Error("timed out"));
    expect((await test.POST(request("POST", { id: 5 }))).status).toBe(502);
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    expect((await test.POST(request("POST", { id: 5 }))).status).toBe(503);
  });
});
