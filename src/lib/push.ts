// Sends one push message. Server only: used by the API routes and by
// scripts/send-notifications.mjs, which runs this file directly in Node.

import { WebPushError, sendNotification } from "web-push";
import type { PushMessage } from "@/lib/notifications";

/** A device's row in push_subscriptions */
export interface PushDevice {
  endpoint: string;
  p256dh_key: string;
  auth_secret: string;
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

/** Apple and Google ask who is sending. The app's address is enough, so no email goes out. */
const SENDER = "https://example.com";

/** The key pair that proves a message is from this app, or null if it isn't set up. */
export function vapidKeys(): VapidKeys | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  return publicKey && privateKey ? { publicKey, privateKey } : null;
}

/** "gone" means the device turned notifications off or removed the app, so its row can be deleted. */
export async function sendPush(
  device: PushDevice,
  message: PushMessage,
  keys: VapidKeys
): Promise<"sent" | "gone" | "failed"> {
  try {
    await sendNotification(
      { endpoint: device.endpoint, keys: { p256dh: device.p256dh_key, auth: device.auth_secret } },
      JSON.stringify(message),
      {
        vapidDetails: { subject: SENDER, ...keys },
        // Keep trying for half a day if the phone is off
        TTL: 12 * 60 * 60,
        timeout: 10_000,
      }
    );
    return "sent";
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : null;
    if (status === 404 || status === 410) return "gone";
    // No endpoint in the log: it is the device's address
    console.error("Push failed:", status ?? (error instanceof Error ? error.name : "unknown error"));
    return "failed";
  }
}
