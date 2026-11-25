const DEFAULT_AUTH_REDIRECT_PATH = "/dashboard";
const DEFAULT_LOCAL_ORIGIN = "http://localhost:3000";
const VALID_HOST_PATTERN = /^[a-zA-Z0-9.-]+(?::\d{1,5})?$/;
const LOOPBACK_HOSTNAMES = new Set(["localhost", "127.0.0.1", "0.0.0.0", "::1"]);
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
  nodeEnv?: string;
}

function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function isUsableBrowserOrigin(rawOrigin: string | null | undefined): rawOrigin is string {
  if (!rawOrigin) {
    return false;
  }
  try {
    const parsed = new URL(rawOrigin);
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname !== "0.0.0.0"
    );
  } catch {
    return false;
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

  const baseOrigin = isUsableBrowserOrigin(windowOrigin)
    ? normalizeBaseUrl(windowOrigin)
    : configuredSiteUrl?.trim()
      ? normalizeBaseUrl(configuredSiteUrl)
      : configuredVercelUrl?.trim()
        ? normalizeBaseUrl(configuredVercelUrl)
        : DEFAULT_LOCAL_ORIGIN;

  const callbackUrl = new URL("/auth/callback", `${baseOrigin}/`);
  const safeNext = sanitizeNextPath(options.nextPath, DEFAULT_AUTH_REDIRECT_PATH);
  if (safeNext !== DEFAULT_AUTH_REDIRECT_PATH) {
    callbackUrl.searchParams.set("next", safeNext);
  }
  return callbackUrl.toString();
}

export function resolvePublicOrigin(
  request: Request,
  env: ResolveOriginEnv = {},
): string {
  const rawForwardedHost = request.headers.get("x-forwarded-host");
  const firstForwardedHost = rawForwardedHost?.split(",")[0]?.trim();

  if (firstForwardedHost && VALID_HOST_PATTERN.test(firstForwardedHost)) {
    const rawProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const hostWithoutPort = firstForwardedHost.split(":")[0].toLowerCase();
    const isLoopback = LOOPBACK_HOSTNAMES.has(hostWithoutPort);
    const protocol =
      rawProto === "http" || rawProto === "https"
        ? rawProto
        : isLoopback
          ? "http"
          : "https";
    return `${protocol}://${firstForwardedHost}`;
  }

  const parsedRequestUrl = new URL(request.url);
  const nodeEnv = env.nodeEnv ?? process.env.NODE_ENV;
  const configuredSiteUrl = env.siteUrl ?? process.env.NEXT_PUBLIC_SITE_URL;
  const configuredVercelUrl = env.vercelUrl ?? process.env.NEXT_PUBLIC_VERCEL_URL;

  if (
    nodeEnv === "production" &&
    LOOPBACK_HOSTNAMES.has(parsedRequestUrl.hostname.toLowerCase())
  ) {
    const fallbackOrigin = configuredSiteUrl?.trim() || configuredVercelUrl?.trim();
    if (fallbackOrigin) {
      return normalizeBaseUrl(fallbackOrigin);
    }
  }

  return parsedRequestUrl.origin;
}
