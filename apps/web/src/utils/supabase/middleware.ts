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

  // Trigger a user retrieval so Supabase can refresh auth cookies when needed.
  // Only pay the remote Auth round-trip when a session cookie actually exists;
  // the cookie name embeds the Supabase project ref derived from the API URL.
  const projectRef = new URL(supabaseUrl).hostname.split(".")[0];
  const authCookieName = `sb-${projectRef}-auth-token`;
  if (request.cookies.getAll().some((c) => c.name === authCookieName)) {
    void supabase.auth.getUser();
  }

  return response;
}
