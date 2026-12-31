import { createBrowserClient } from "@supabase/ssr";
import { loggingFetch } from "@/lib/supabase/dev-log";
import { IS_SHOWCASE, NO_DATABASE_URL } from "@/lib/showcase";

let client: ReturnType<typeof createBrowserClient> | null = null;

export function getSupabaseBrowserClient() {
  if (client) return client;
  client = createBrowserClient(
    IS_SHOWCASE ? NO_DATABASE_URL : process.env.NEXT_PUBLIC_SUPABASE_URL!,
    IS_SHOWCASE ? "none" : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      // Supabase still calls passkeys experimental, so they need this switch
      auth: { experimental: { passkey: true } },
      // These calls go straight to Supabase, so the dev server never sees them.
      // Log them here and browserToTerminal (next.config.ts) shows them there.
      ...(process.env.NODE_ENV === "development" && { global: { fetch: loggingFetch } }),
    }
  );
  return client;
}
