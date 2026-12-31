// Checks a device's request to receive notifications.

/** The push services browsers use: Apple, Google, Mozilla and Microsoft. */
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

/** Only these addresses are accepted, so the server can't be told to send requests anywhere else. */
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 1000) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.port === "" &&
      url.username === "" &&
      url.password === "" &&
      PUSH_HOSTS.some((host) => host.test(url.hostname))
    );
  } catch {
    return false;
  }
}

const isKey = (value: unknown, bytes: number): value is string =>
  typeof value === "string" && /^[\w-]+={0,2}$/.test(value) && Buffer.from(value, "base64url").length === bytes;

/** Reads what PushSubscription.toJSON() gives, or null if it isn't one. */
export function parseSubscription(body: unknown) {
  const input = (body ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } | null };
  const { endpoint } = input;
  const p256dh = input.keys?.p256dh;
  const auth = input.keys?.auth;
  if (!isPushEndpoint(endpoint) || !isKey(p256dh, 65) || !isKey(auth, 16)) return null;
  return { endpoint, p256dh_key: p256dh, auth_secret: auth };
}

/** A name for the device list, from the browser's User-Agent. */
export function deviceName(userAgent: string | null): string {
  const ua = userAgent ?? "";
  if (/iPhone/.test(ua)) return "iPhone";
  if (/iPad/.test(ua)) return "iPad";
  if (/Android/.test(ua)) return "Android device";
  if (/Macintosh/.test(ua)) return "Mac";
  if (/Windows/.test(ua)) return "Windows computer";
  return "Other device";
}
