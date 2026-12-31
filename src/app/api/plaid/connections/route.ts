import { NextResponse } from "next/server";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { getVerifiedUser } from "@/lib/supabase/verified-user";

const BASE_COLUMNS = "id:connection_id, institution_name, connection_type, status, inserted_at";
// Defined in sql/01_core_tables.sql
const STATUS_COLUMNS = "last_synced_at, last_error_code, last_error_message, last_error_at";

export async function GET() {
  try {
    const supabase = await getSupabaseServerClient();
    const user = await getVerifiedUser(supabase);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const query = (columns: string) =>
      supabase
        .from("plaid_connections")
        .select(columns)
        .eq("user_id", user.id)
        .order("inserted_at", { ascending: false });

    let { data, error } = await query(`${BASE_COLUMNS}, ${STATUS_COLUMNS}`);

    // 42703 = undefined column: the sync status SQL hasn't been run yet. Show
    // the connections without status rather than nothing.
    if (error?.code === "42703") {
      ({ data, error } = await query(BASE_COLUMNS));
    }

    if (error) throw error;

    return NextResponse.json({ connections: data });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to fetch connections";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
