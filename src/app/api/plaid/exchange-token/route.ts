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

export async function POST(request: Request) {
  try {
    const supabase = await getSupabaseServerClient();
    const user = await getVerifiedUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { public_token, institution, connectionType } = await request.json();

    const exchangeResponse = await plaidClient.itemPublicTokenExchange({
      public_token,
    });

    const accessToken = exchangeResponse.data.access_token;
    const itemId = exchangeResponse.data.item_id;

    const { error } = await getSupabaseAdminClient().from("plaid_connections").insert({
      user_id: user.id,
      access_token: accessToken,
      item_id: itemId,
      institution_name: institution?.name || "Unknown",
      connection_type: connectionType || "bank",
      status: "active",
    });

    if (error) throw error;

    return NextResponse.json({ success: true, item_id: itemId });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to exchange token";
    console.error("Exchange token error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
