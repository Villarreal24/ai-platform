import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "@/utils/supabase/config";

type CookieToSet = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};

export function updateSession(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]);
        });
      },
    },
  });

  // Derive the expected auth cookie prefix for this Supabase project.
  // Supabase SSR chunks large sessions (e.g. OAuth with profile metadata) into:
  // `sb-<project-ref>-auth-token.0`, `sb-<project-ref>-auth-token.1`, etc.
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  const authCookiePrefix = `sb-${projectRef}-auth-token`;
  const hasAuthCookie = request.cookies
    .getAll()
    .some(
      (c) =>
        c.name === authCookiePrefix ||
        c.name.startsWith(`${authCookiePrefix}.`),
    );

  if (hasAuthCookie) {
    void supabase.auth.getUser();
  }

  const pathname = request.nextUrl?.pathname;
  if (pathname) {
    if (pathname.startsWith("/dashboard") && !hasAuthCookie) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.searchParams.set("next", pathname);
      return NextResponse.redirect(url);
    }

    if (pathname === "/login" && hasAuthCookie) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
  }

  return response;
}
