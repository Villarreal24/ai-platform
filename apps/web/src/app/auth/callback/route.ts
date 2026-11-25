import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { resolvePublicOrigin, sanitizeNextPath } from "@/utils/supabase/url";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const publicOrigin = resolvePublicOrigin(request);
  const code = searchParams.get("code");
  const providerError = searchParams.get("error");
  const next = sanitizeNextPath(searchParams.get("next"), "/dashboard");

  if (providerError) {
    return NextResponse.redirect(
      `${publicOrigin}/login?error=oauth_provider_error`,
    );
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${publicOrigin}${next}`);
    }
  }

  return NextResponse.redirect(
    `${publicOrigin}/login?error=auth_callback_failed`,
  );
}
