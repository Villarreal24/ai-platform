import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { supabasePublishableKey, supabaseUrl } from "@/utils/supabase/config";

type CookieToSet = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};

const READ_ONLY_COOKIES_ERROR = "Cookies can only be modified";

export async function createClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(
              name,
              value,
              options as Parameters<typeof cookieStore.set>[2],
            );
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          // Server Components cannot mutate cookies; session refresh is handled by src/proxy.ts.
          if (!message.includes(READ_ONLY_COOKIES_ERROR)) {
            console.warn(
              "[supabase-server] Failed to write session cookies:",
              message,
            );
          }
        }
      },
    },
  });
}
