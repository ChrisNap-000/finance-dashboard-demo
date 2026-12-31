/**
 * One-line description of a Supabase database request for the development log,
 * or null for anything else. Sign-in requests are never described, because
 * their bodies hold passwords and codes. Table writes show only the table.
 */
export function describeSupabaseRequest(
  url: string,
  method = "GET",
  body?: unknown
): string | null {
  const { pathname, search } = new URL(url);
  const path = pathname.split("/rest/v1/")[1];
  if (!path) return null;

  if (path.startsWith("rpc/")) {
    const args = typeof body === "string" ? body : "";
    return `rpc ${path.slice(4)} ${args}`.trimEnd();
  }
  return `${method} ${path}${decodeURIComponent(search)}`;
}

/** fetch that also logs each database request to the console. */
export const loggingFetch: typeof fetch = (input, init) => {
  const url = input instanceof Request ? input.url : String(input);
  const line = describeSupabaseRequest(url, init?.method, init?.body);
  if (line) console.log(`[supabase] ${line}`);
  return fetch(input, init);
};
