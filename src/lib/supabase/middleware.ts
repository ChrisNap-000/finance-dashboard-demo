import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isVerifiedSession } from "@/lib/session-assurance";
import { IS_SHOWCASE, showcaseAction } from "@/lib/showcase";

export async function updateSession(request: NextRequest) {
  if (IS_SHOWCASE) {
    const action = showcaseAction(request.nextUrl.pathname);
    if (action === "block") {
      return NextResponse.json({ error: "Not available in the showcase." }, { status: 404 });
    }
    if (action === "dashboard") return NextResponse.redirect(new URL("/dashboard", request.url));
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isDemoMode = request.cookies.get("demo_mode")?.value === "true";
  const pathname = request.nextUrl.pathname;
  const isLoginPage = pathname.startsWith("/login");

  if (!user && !isDemoMode && !isLoginPage) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  // A password alone isn't enough. This applies in local development too: the
  // database returns no rows to an unverified session.
  if (user && !isLoginPage) {
    const { data: assurance } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

    if (!isVerifiedSession(assurance)) {
      const hasTotpFactor = (user.factors ?? []).some(
        (factor) => factor.factor_type === "totp" && factor.status === "verified"
      );
      const url = request.nextUrl.clone();
      url.pathname = hasTotpFactor ? "/login/mfa" : "/login/mfa-enroll";
      return NextResponse.redirect(url);
    }
  }

  const isEnrollPage = pathname.startsWith("/login/mfa-enroll");
  if (user && isLoginPage && !isEnrollPage && !pathname.startsWith("/login/mfa")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
