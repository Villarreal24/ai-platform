export interface SupabasePublicConfig {
  supabaseUrl: string;
  supabasePublishableKey: string;
}

interface ResolvePublicConfigInput {
  url: string | undefined;
  publishableKey: string | undefined;
  nodeEnv: string | undefined;
}

const TEST_MOCK_SUPABASE_URL = "https://mock.supabase.co";
const TEST_MOCK_PUBLISHABLE_KEY = "mock-publishable-key";

export function resolveSupabasePublicConfig({
  url,
  publishableKey,
  nodeEnv,
}: ResolvePublicConfigInput): SupabasePublicConfig {
  const isTestEnv = nodeEnv === "test";
  const resolvedUrl = url?.trim() || (isTestEnv ? TEST_MOCK_SUPABASE_URL : "");
  const resolvedKey =
    publishableKey?.trim() || (isTestEnv ? TEST_MOCK_PUBLISHABLE_KEY : "");

  if (!resolvedUrl) {
    throw new Error(
      "Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL",
    );
  }

  if (!resolvedKey) {
    throw new Error(
      "Missing required environment variable: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY",
    );
  }

  return {
    supabaseUrl: resolvedUrl,
    supabasePublishableKey: resolvedKey,
  };
}

// Static dot-notation access is required so Next.js inlines NEXT_PUBLIC_* into browser bundles.
const { supabaseUrl, supabasePublishableKey } = resolveSupabasePublicConfig({
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  publishableKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY,
  nodeEnv: process.env.NODE_ENV,
});

export { supabaseUrl, supabasePublishableKey };
