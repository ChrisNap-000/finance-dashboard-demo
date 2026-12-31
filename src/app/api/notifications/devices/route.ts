import { NextResponse } from "next/server";
import { vapidKeys } from "@/lib/push";
import { deviceName, parseSubscription } from "@/lib/push-device";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { requireOwner } from "@/lib/supabase/owner";

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status });

function failed(action: string, error: { message: string }) {
  console.error(`Notifications: could not ${action}:`, error.message);
  return refuse(500, "Something went wrong. Has sql/08_notifications.sql been run?");
}

// The devices that get notifications, and the public key a browser needs to
// join them. publicKey is null until the keys are set on the server.
export async function GET() {
  const owner = await requireOwner();
  if ("refusal" in owner) return owner.refusal;

  const { data, error } = await getSupabaseAdminClient()
    .from("push_subscriptions")
    .select("push_subscription_id, endpoint, device_name, inserted_at")
    .eq("user_id", owner.user.id)
    .order("inserted_at");
  if (error) return failed("load devices", error);

  return NextResponse.json({
    publicKey: vapidKeys()?.publicKey ?? null,
    devices: data.map((d) => ({
      id: d.push_subscription_id,
      endpoint: d.endpoint,
      name: d.device_name,
      addedAt: d.inserted_at,
    })),
  });
}

// Turns notifications on for the device that sends this.
export async function POST(request: Request) {
  const owner = await requireOwner();
  if ("refusal" in owner) return owner.refusal;

  const subscription = parseSubscription(await request.json().catch(() => null));
  if (!subscription) return refuse(400, "This browser's notification address isn't supported.");

  const { error } = await getSupabaseAdminClient()
    .from("push_subscriptions")
    .upsert(
      { ...subscription, device_name: deviceName(request.headers.get("user-agent")), user_id: owner.user.id },
      { onConflict: "endpoint" }
    );
  if (error) return failed("save the device", error);
  return NextResponse.json({ success: true }, { status: 201 });
}

// Turns notifications off for one device: ?id=<number>
export async function DELETE(request: Request) {
  const owner = await requireOwner();
  if ("refusal" in owner) return owner.refusal;

  const id = Number(new URL(request.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return refuse(400, "Choose a device to remove.");

  const { error } = await getSupabaseAdminClient()
    .from("push_subscriptions")
    .delete()
    .eq("push_subscription_id", id)
    .eq("user_id", owner.user.id);
  if (error) return failed("remove the device", error);
  return NextResponse.json({ success: true });
}
