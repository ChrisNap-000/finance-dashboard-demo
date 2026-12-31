import { NextResponse } from "next/server";
import { Configuration, PlaidApi, PlaidEnvironments } from "plaid";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

const plaidConfig = new Configuration({
  basePath: PlaidEnvironments[process.env.PLAID_ENV as keyof typeof PlaidEnvironments] || PlaidEnvironments.production,
  baseOptions: {
    headers: {
      "PLAID-CLIENT-ID": process.env.PLAID_CLIENT_ID!,
      "PLAID-SECRET": process.env.PLAID_SECRET!,
    },
  },
});
const plaidClient = new PlaidApi(plaidConfig);

// Called after Plaid Link update mode finishes (Reconnect on the Connections
// page). Asks Plaid whether the Item is healthy now; if it is, clears the
// error the sync saved, so the Reconnect prompt goes away before the next
// sync runs. The next sync stamps last_synced_at as usual.
export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await getSupabaseServerClient();
    const user = await getVerifiedUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const connectionId = parseInt(id);

    const adminSupabase = getSupabaseAdminClient();
    const { data: connection, error: fetchError } = await adminSupabase
      .from("plaid_connections")
      .select("access_token")
      .eq("connection_id", connectionId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (fetchError) throw fetchError;
    if (!connection) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    const { data: itemData } = await plaidClient.itemGet({ access_token: connection.access_token });
    const itemError = itemData.item.error;

    const { error: updateError } = await adminSupabase
      .from("plaid_connections")
      .update(
        itemError
          ? {
              last_error_code: itemError.error_code,
              last_error_message: itemError.error_message,
              last_error_at: new Date().toISOString(),
            }
          : { last_error_code: null, last_error_message: null, last_error_at: null }
      )
      .eq("connection_id", connectionId)
      .eq("user_id", user.id);

    if (updateError) throw updateError;

    if (itemError) {
      return NextResponse.json(
        { error: `Still not connected: ${itemError.error_code} — ${itemError.error_message}` },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to update connection";
    console.error("Reconnect connection error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const supabase = await getSupabaseServerClient();
    const user = await getVerifiedUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    const adminSupabase = getSupabaseAdminClient();

    const { data: connection, error: fetchError } = await adminSupabase
      .from("plaid_connections")
      .select("access_token, user_id")
      .eq("connection_id", parseInt(id))
      .single();

    if (fetchError || !connection) {
      return NextResponse.json({ error: "Connection not found" }, { status: 404 });
    }

    if (connection.user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Remove the item from Plaid
    try {
      await plaidClient.itemRemove({ access_token: connection.access_token });
    } catch {
      // Item may already be removed on Plaid's side — continue with DB cleanup
    }

    // Mark as disconnected in the database
    const { error: updateError } = await adminSupabase
      .from("plaid_connections")
      .update({ status: "disconnected" })
      .eq("connection_id", parseInt(id));

    if (updateError) throw updateError;

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to remove connection";
    console.error("Remove connection error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
