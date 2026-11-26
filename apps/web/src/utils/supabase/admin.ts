import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export interface SupabaseAdminConfig {
  supabaseUrl: string;
  supabaseServiceRoleKey: string;
}

interface ResolveAdminConfigInput {
  url: string | undefined;
  serviceRoleKey: string | undefined;
  nodeEnv: string | undefined;
}

const TEST_MOCK_SUPABASE_URL = "https://mock.supabase.co";
const TEST_MOCK_SERVICE_ROLE_KEY = "mock-service-role-key";

export function resolveSupabaseAdminConfig({
  url,
  serviceRoleKey,
  nodeEnv,
}: ResolveAdminConfigInput): SupabaseAdminConfig {
  const isTestEnv = nodeEnv === "test";
  const resolvedUrl = url?.trim() || (isTestEnv ? TEST_MOCK_SUPABASE_URL : "");
  const resolvedKey =
    serviceRoleKey?.trim() || (isTestEnv ? TEST_MOCK_SERVICE_ROLE_KEY : "");

  if (!resolvedUrl) {
    throw new Error(
      "Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL",
    );
  }

  if (!resolvedKey) {
    throw new Error(
      "Missing required environment variable: SUPABASE_SERVICE_ROLE_KEY",
    );
  }

  return {
    supabaseUrl: resolvedUrl,
    supabaseServiceRoleKey: resolvedKey,
  };
}

export function createAdminClient(): SupabaseClient {
  const { supabaseUrl, supabaseServiceRoleKey } = resolveSupabaseAdminConfig({
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    nodeEnv: process.env.NODE_ENV,
  });

  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
