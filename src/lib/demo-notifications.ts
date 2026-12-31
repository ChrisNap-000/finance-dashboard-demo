import { DEFAULT_SETTINGS, type NotificationSettings } from "@/lib/notifications";

/** Sample choices for demo mode, which never sends anything. */
export function demoNotificationSettings(): NotificationSettings {
  return { ...DEFAULT_SETTINGS };
}
