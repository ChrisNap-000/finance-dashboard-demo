import { updateSession } from "@/lib/supabase/middleware";
import { type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  // sw.js: a browser refuses a service worker that redirects, and signed-out
  // devices still get notifications
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|sw\\.js$|data/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
