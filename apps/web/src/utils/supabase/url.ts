const DEFAULT_AUTH_REDIRECT_PATH = "/dashboard";
const DEFAULT_LOCAL_ORIGIN = "http://localhost:3000";
const LOOPBACK_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "[::1]",
]);
const SCHEME_PREFIX_PATTERN = /^https?:\/\//i;
const CONTROL_CHAR_PATTERN = /[\u0000-\u001F\u007F]/;

export interface BrowserCallbackUrlOptions {
  nextPath?: string | null;
  windowOrigin?: string | null;
  siteUrl?: string | null;
  vercelUrl?: string | null;
}

export interface ResolveOriginEnv {
  siteUrl?: string;
  vercelUrl?: string;
  vercelBranchUrl?: string;
  vercelProductionUrl?: string;
  nodeEnv?: string;
}

function parseNormalizedOrigin(rawUrl: string | null | undefined): string | null {
  const trimmed = rawUrl?.trim();
  if (!trimmed) {
    return null;
  }
  const withScheme = SCHEME_PREFIX_PATTERN.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function isLoopbackHostname(hostname: string): boolean {
  return LOOPBACK_HOSTNAMES.has(hostname.toLowerCase());
}

function isUsableBrowserOrigin(rawOrigin: string | null | undefined): string | null {
  if (!rawOrigin) {
    return null;
  }
  try {
    const parsed = new URL(rawOrigin);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname !== "0.0.0.0"
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeNextPath(
  rawNext: string | null | undefined,
  fallback = DEFAULT_AUTH_REDIRECT_PATH,
): string {
  if (!rawNext) {
    return fallback;
  }
  const trimmed = rawNext.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    CONTROL_CHAR_PATTERN.test(trimmed)
  ) {
    return fallback;
  }

  const pathnameOnly = trimmed.split(/[?#]/, 1)[0].toLowerCase();
  if (
    pathnameOnly === "/login" ||
    pathnameOnly.startsWith("/login/") ||
    pathnameOnly === "/auth" ||
    pathnameOnly.startsWith("/auth/")
  ) {
    return fallback;
  }

  return trimmed;
}

export function getBrowserAuthCallbackUrl(
  options: BrowserCallbackUrlOptions = {},
): string {
  const windowOrigin =
    options.windowOrigin !== undefined
      ? options.windowOrigin
      : typeof window !== "undefined"
        ? window.location.origin
        : null;

  // Static dot-notation preserves Next.js build-time NEXT_PUBLIC_* inlining.
  const configuredSiteUrl =
    options.siteUrl !== undefined
      ? options.siteUrl
      : process.env.NEXT_PUBLIC_SITE_URL;
  const configuredVercelUrl =
    options.vercelUrl !== undefined
      ? options.vercelUrl
      : process.env.NEXT_PUBLIC_VERCEL_URL;

  const baseOrigin =
    isUsableBrowserOrigin(windowOrigin) ??
    parseNormalizedOrigin(configuredSiteUrl) ??
    parseNormalizedOrigin(configuredVercelUrl) ??
    DEFAULT_LOCAL_ORIGIN;

  const callbackUrl = new URL("/auth/callback", `${baseOrigin}/`);
  const safeNext = sanitizeNextPath(options.nextPath, DEFAULT_AUTH_REDIRECT_PATH);
  if (safeNext !== DEFAULT_AUTH_REDIRECT_PATH) {
    callbackUrl.searchParams.set("next", safeNext);
  }
  return callbackUrl.toString();
}

function parseTrustedForwardedOrigin(
  rawForwardedHost: string | null,
  trustedHosts: Set<string>,
): string | null {
  const firstForwardedHost = rawForwardedHost?.split(",")[0]?.trim();
  if (!firstForwardedHost) {
    return null;
  }

  try {
    // Reject anything containing schemes, slashes, userinfo, whitespace, or invalid ports.
    if (
      firstForwardedHost.includes("/") ||
      firstForwardedHost.includes("@") ||
      firstForwardedHost.includes("?") ||
      firstForwardedHost.includes("#") ||
      /\s/.test(firstForwardedHost)
    ) {
      return null;
    }

    const probe = new URL(`https://${firstForwardedHost}`);
    if (!trustedHosts.has(probe.host.toLowerCase())) {
      return null;
    }

    const protocol = isLoopbackHostname(probe.hostname) ? "http:" : "https:";
    return `${protocol}//${probe.host}`;
  } catch {
    return null;
  }
}

export function resolvePublicOrigin(
  request: Request,
  env: ResolveOriginEnv = {},
): string {
  const parsedRequestUrl = new URL(request.url);
  const nodeEnv = env.nodeEnv ?? process.env.NODE_ENV;

  if (nodeEnv === "development") {
    return parsedRequestUrl.origin;
  }

  const configuredOrigins = [
    parseNormalizedOrigin(
      env.siteUrl !== undefined ? env.siteUrl : process.env.NEXT_PUBLIC_SITE_URL,
    ),
    parseNormalizedOrigin(
      env.vercelProductionUrl !== undefined
        ? env.vercelProductionUrl
        : process.env.VERCEL_PROJECT_PRODUCTION_URL,
    ),
    parseNormalizedOrigin(
      env.vercelUrl !== undefined
        ? env.vercelUrl
        : (process.env.NEXT_PUBLIC_VERCEL_URL ?? process.env.VERCEL_URL),
    ),
    parseNormalizedOrigin(
      env.vercelBranchUrl !== undefined
        ? env.vercelBranchUrl
        : process.env.VERCEL_BRANCH_URL,
    ),
  ].filter((origin): origin is string => origin !== null);

  const canonicalOrigin = configuredOrigins[0] ?? null;
  const trustedHosts = new Set<string>(
    configuredOrigins.map((origin) => new URL(origin).host.toLowerCase()),
  );

  // Never trust incoming Host or X-Forwarded-Host unless explicitly matched against server-configured origins.
  const trustedForwardedOrigin = parseTrustedForwardedOrigin(
    request.headers.get("x-forwarded-host"),
    trustedHosts,
  );
  if (trustedForwardedOrigin) {
    return trustedForwardedOrigin;
  }

  if (canonicalOrigin) {
    return canonicalOrigin;
  }

  if (nodeEnv === "production") {
    throw new Error(
      "Missing required environment variable: NEXT_PUBLIC_SITE_URL or NEXT_PUBLIC_VERCEL_URL",
    );
  }

  return parsedRequestUrl.origin;
}
