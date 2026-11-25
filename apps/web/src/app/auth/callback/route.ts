import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { resolvePublicOrigin, sanitizeNextPath } from "@/utils/supabase/url";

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
  const next = sanitizeNextPath(searchParams.get("next"), "/dashboard");

  if (providerError) {
    console.warn("[auth-callback] OAuth provider returned error:", providerError);
    return NextResponse.redirect(
      `${publicOrigin}/login?error=oauth_provider_error`,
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
    `${publicOrigin}/login?error=auth_callback_failed`,
  );
}
