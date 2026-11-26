import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { resolvePublicOrigin, sanitizeNextPath } from "@/utils/supabase/url";

const DEFAULT_POST_AUTH_PATH = "/dashboard";

function buildLoginErrorUrl(
  publicOrigin: string,
  errorCode: string,
  safeNext: string,
): string {
  const loginUrl = new URL("/login", `${publicOrigin}/`);
  loginUrl.searchParams.set("error", errorCode);
  if (safeNext !== DEFAULT_POST_AUTH_PATH) {
    loginUrl.searchParams.set("next", safeNext);
  }
  return loginUrl.toString();
}

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);

  let publicOrigin: string;
  try {
    publicOrigin = resolvePublicOrigin(request);
  } catch (err) {
    console.warn(
      "[auth-callback] Failed to resolve canonical public origin:",
      err instanceof Error ? err.message : "unknown_error",
    );
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "AUTH_ORIGIN_MISCONFIGURED",
          message: "Server public URL is not configured.",
        },
      },
      { status: 500 },
    );
  }

  const code = searchParams.get("code");
  const providerError = searchParams.get("error");
  const next = sanitizeNextPath(
    searchParams.get("next"),
    DEFAULT_POST_AUTH_PATH,
  );

  if (providerError) {
    console.warn("[auth-callback] OAuth provider returned error:", providerError);
    return NextResponse.redirect(
      buildLoginErrorUrl(publicOrigin, "oauth_provider_error", next),
    );
  }

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(`${publicOrigin}${next}`);
      }
      console.warn(
        "[auth-callback] Failed to exchange OAuth code:",
        error.message,
      );
    } catch (err) {
      console.warn(
        "[auth-callback] Unexpected error during OAuth code exchange:",
        err instanceof Error ? err.message : "unknown_error",
      );
    }
  }

  return NextResponse.redirect(
    buildLoginErrorUrl(publicOrigin, "auth_callback_failed", next),
  );
}
