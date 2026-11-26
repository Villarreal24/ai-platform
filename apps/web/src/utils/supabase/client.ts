import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabasePublishableKey, supabaseUrl } from "@/utils/supabase/config";

export function createClient(): SupabaseClient {
  return createBrowserClient(supabaseUrl, supabasePublishableKey);
}
