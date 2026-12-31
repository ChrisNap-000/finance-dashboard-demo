import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SETTINGS, type NotificationSettings } from "@/lib/notifications";

const COLUMNS = Object.keys(DEFAULT_SETTINGS).join(", ");

export async function fetchNotificationSettings(supabase: SupabaseClient): Promise<NotificationSettings> {
  const { data, error } = await supabase.from("notification_settings").select(COLUMNS).maybeSingle();
  if (error) throw error;
  return { ...DEFAULT_SETTINGS, ...(data as Partial<NotificationSettings> | null) };
}

// user_id defaults to auth.uid() in the database, but the upsert needs it to
// find the row.
export async function saveNotificationSettings(
  supabase: SupabaseClient,
  userId: string,
  changes: Partial<NotificationSettings>
): Promise<void> {
  const { error } = await supabase
    .from("notification_settings")
    .upsert({ ...changes, user_id: userId }, { onConflict: "user_id" });
  if (error) throw error;
}
