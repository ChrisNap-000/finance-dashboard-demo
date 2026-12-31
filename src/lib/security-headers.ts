// Sent with every page (next.config.ts). The content security policy lists the
// only places the app may load from or send data to, so an injected script or
// image can't pass your data to another website. A new outside service has to
// be added here first.

const PLAID_LINK = "https://cdn.plaid.com";

export function contentSecurityPolicy({
  supabaseUrl,
  development,
}: {
  supabaseUrl: string | undefined;
  development: boolean;
}): string {
  const supabase = supabaseUrl ? new URL(supabaseUrl).origin : "";
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Next.js and next-themes add inline scripts. React needs eval in development only
    "script-src": ["'self'", "'unsafe-inline'", development ? "'unsafe-eval'" : "", PLAID_LINK],
    "style-src": ["'self'", "'unsafe-inline'"],
    // data: is the MFA QR code
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    // ws: is the development server's live reload
    "connect-src": ["'self'", supabase, "https://production.plaid.com", development ? "ws:" : ""],
    "frame-src": [PLAID_LINK],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
  };
  return Object.entries(directives)
    .map(([name, sources]) => [name, ...sources.filter(Boolean)].join(" "))
    .join("; ");
}

export function securityHeaders(options: Parameters<typeof contentSecurityPolicy>[0]) {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // The same as frame-ancestors, for older browsers
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ];
}
