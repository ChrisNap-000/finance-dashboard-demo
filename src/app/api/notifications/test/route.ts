import { NextResponse } from "next/server";
import { TEST_PATH } from "@/lib/notifications";
import { sendPush, vapidKeys } from "@/lib/push";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/supabase/owner";

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

// Sends a test notification to one of the user's own devices: { id }
export async function POST(request: Request) {
  const owner = await requireOwner();
  if ("refusal" in owner) return owner.refusal;

  const keys = vapidKeys();
  if (!keys) return refuse(503, "Notifications aren't set up yet: the VAPID keys are missing on the server.");

  const id = Number((await request.json().catch(() => null))?.id);
  if (!Number.isInteger(id) || id <= 0) return refuse(400, "Choose a device to test.");

  const supabase = getSupabaseAdminClient();
  const { data: device, error } = await supabase
    .from("push_subscriptions")
    .select("endpoint, p256dh_key, auth_secret")
    .eq("push_subscription_id", id)
    .eq("user_id", owner.user.id)
    .maybeSingle();
  if (error) {
    console.error("Notifications: could not load the device:", error.message);
    return refuse(500, "Something went wrong. Try again.");
  }
  if (!device) return refuse(404, "That device isn't getting notifications anymore.");

  const result = await sendPush(
    device,
    { title: "Finance", body: "Notifications are working.", url: TEST_PATH, tag: "test" },
    keys
  );
  if (result === "sent") return NextResponse.json({ success: true });
  if (result === "gone") {
    await supabase.from("push_subscriptions").delete().eq("push_subscription_id", id).eq("user_id", owner.user.id);
    return refuse(410, "This device stopped accepting notifications. Turn them on again.");
  }
  return refuse(502, "The notification couldn't be sent. Try again in a minute.");
}
