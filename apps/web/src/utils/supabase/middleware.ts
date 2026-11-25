import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabasePublishableKey, supabaseUrl } from "@/utils/supabase/config";
import { sanitizeNextPath } from "@/utils/supabase/url";

type CookieToSet = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};

type AuthErrorLike = {
  name?: string;
  message: string;
  status?: number;
};

function isAuthServiceError(error: AuthErrorLike): boolean {
  return (
    error.name === "AuthRetryableFetchError" ||
    error.status === 0 ||
    (typeof error.status === "number" && error.status >= 500)
  );
}

function createRedirectWithCookies(
  url: URL,
  cookiesToApply: CookieToSet[],
): NextResponse {
  const redirectResponse = NextResponse.redirect(url);
  cookiesToApply.forEach(({ name, value, options }) => {
    redirectResponse.cookies.set(
      name,
      value,
      options as Parameters<typeof redirectResponse.cookies.set>[2],
    );
  });
  return redirectResponse;
}

export async function updateSession(
  request: NextRequest,
): Promise<NextResponse> {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });
  const pendingCookies = new Map<string, CookieToSet>();

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value, options }) => {
          request.cookies.set(name, value);
          pendingCookies.set(name, { name, value, options });
        });
        response = NextResponse.next({
          request,
        });
        pendingCookies.forEach(({ name, value, options }) => {
          response.cookies.set(
            name,
            value,
            options as Parameters<typeof response.cookies.set>[2],
          );
        });
      },
    },
  });

  // Always await getUser() so @supabase/ssr can verify the session and flush
  // refreshed/cleared cookies onto `response` (or any redirect response).
  let user: unknown = null;
  let authServiceUnavailable = false;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error) {
      console.warn("[proxy] Failed to verify user session:", error.message);
      if (isAuthServiceError(error)) {
        authServiceUnavailable = true;
      }
    }
    user = data.user;
  } catch (err) {
    authServiceUnavailable = true;
    console.warn(
      "[proxy] Unexpected auth error during session check:",
      err instanceof Error ? err.message : "unknown_error",
    );
  }

  const pathname = request.nextUrl?.pathname;
  if (pathname) {
    const isDashboardRoute =
      pathname === "/dashboard" || pathname.startsWith("/dashboard/");

    if (isDashboardRoute && authServiceUnavailable) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: "AUTH_SERVICE_UNAVAILABLE",
            message:
              "Authentication service is temporarily unavailable. Please retry.",
          },
        },
        { status: 503 },
      );
    }

    if (isDashboardRoute && !user) {
      const url = request.nextUrl.clone();
      const rawDestination = `${pathname}${request.nextUrl.search ?? ""}`;
      const safeNext = sanitizeNextPath(rawDestination, "/dashboard");
      url.pathname = "/login";
      url.search = "";
      url.searchParams.set("next", safeNext);
      return createRedirectWithCookies(url, Array.from(pendingCookies.values()));
    }

    if (pathname === "/login" && user) {
      const requestedNext = request.nextUrl.searchParams?.get("next");
      const safeNext = sanitizeNextPath(requestedNext, "/dashboard");
      const baseUrl = request.nextUrl.clone();
      baseUrl.pathname = "/";
      baseUrl.search = "";
      const targetUrl = new URL(safeNext, baseUrl);
      return createRedirectWithCookies(
        targetUrl,
        Array.from(pendingCookies.values()),
      );
    }
  }

  return response;
}
