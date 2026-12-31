import { clearSignedIn } from "@/lib/device-lock";
import { clearSavedChats } from "@/lib/saved-chats";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

const SESSION_COOKIE = /^sb-.+-auth-token/;

/** Signs out this device only. Other devices stay signed in. */
export async function signOutThisDevice() {
  clearSignedIn();
  clearSavedChats();
  try {
    await Promise.race([
      getSupabaseBrowserClient().auth.signOut({ scope: "local" }),
      new Promise((resolve) => setTimeout(resolve, 3000)),
    ]);
  } catch {
    // The cookies below still go
  }
  // Supabase keeps the session when its server can't be reached, so remove the
  // cookies here too. That way signing out also works offline.
  for (const cookie of document.cookie.split("; ")) {
    const name = cookie.split("=")[0];
    if (SESSION_COOKIE.test(name)) document.cookie = `${name}=; path=/; max-age=0`;
  }
}
