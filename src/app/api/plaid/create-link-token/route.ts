import { NextResponse } from "next/server";
import { Configuration, PlaidApi, PlaidEnvironments, Products, CountryCode } from "plaid";
import type { LinkTokenCreateRequest } from "plaid";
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

// Body: { connectionType } to link a new account, or { connectionId } to
// reconnect an existing one. Reconnecting uses Plaid Link "update mode": the
// token is made from the connection's access_token, so logging in again
// repairs the same Item (same access_token and item_id, same account
// mapping) instead of creating a new one.
export async function POST(request: Request) {
  try {
    const supabase = await getSupabaseServerClient();
    const user = await getVerifiedUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { connectionType, connectionId } = await request.json();

    const base = {
      user: { client_user_id: user.id },
      client_name: "Finance Dashboard",
      country_codes: [CountryCode.Us],
      language: "en",
    };

    let linkRequest: LinkTokenCreateRequest;
    if (connectionId != null) {
      const { data: connection, error } = await getSupabaseAdminClient()
        .from("plaid_connections")
        .select("access_token")
        .eq("connection_id", Number(connectionId))
        .eq("user_id", user.id)
        .eq("status", "active")
        .maybeSingle();
      if (error) throw error;
      if (!connection) {
        return NextResponse.json({ error: "Connection not found" }, { status: 404 });
      }
      // Update mode: access_token instead of products.
      linkRequest = { ...base, access_token: connection.access_token };
    } else {
      linkRequest = {
        ...base,
        products: connectionType === "investment" ? [Products.Investments] : [Products.Transactions],
      };
    }

    const response = await plaidClient.linkTokenCreate(linkRequest);

    return NextResponse.json({ link_token: response.data.link_token });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to create link token";
    console.error("Create link token error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
