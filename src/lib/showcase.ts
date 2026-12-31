/**
 * Showcase mode: with no database configured, the app only ever shows the sample
 * data in public/data. There is no sign-in, and every API route is off.
 */
export const IS_SHOWCASE = !process.env.NEXT_PUBLIC_SUPABASE_URL;

/** .invalid is reserved and never resolves, so a stray call can't reach anything. */
export const NO_DATABASE_URL = "https://showcase.invalid";

export type ShowcaseAction = "block" | "dashboard" | "continue";

/** What to do with a request in showcase mode. */
export function showcaseAction(pathname: string): ShowcaseAction {
  if (pathname === "/api" || pathname.startsWith("/api/")) return "block";
  if (pathname === "/login" || pathname.startsWith("/login/")) return "dashboard";
  return "continue";
}
