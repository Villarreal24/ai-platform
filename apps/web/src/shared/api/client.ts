import "server-only";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

const API_URL = process.env.API_URL ?? "http://localhost:8000";

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
  meta?: { count?: number; workspace_id?: string };
}

async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error || !user) {
      return null;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  } catch (err) {
    unstable_rethrow(err);
    console.warn("[api-client] Failed to get session token:", err);
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<ApiResponse<T>> {
  const token = await getAccessToken();

  if (!token) {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "No active session" },
    };
  }

  const callerHeaders = new Headers(options?.headers);
  const sanitizedHeaders: Record<string, string> = {};
  callerHeaders.forEach((value, key) => {
    if (key.toLowerCase() !== "authorization") {
      sanitizedHeaders[key] = value;
    }
  });

  const url = `${API_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...sanitizedHeaders,
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: { code: string; message: string; details?: unknown };
    } | null;
    return {
      ok: false,
      error: body?.error ?? {
        code: `HTTP_${res.status}`,
        message: res.statusText,
      },
    };
  }

  return (await res.json()) as ApiResponse<T>;
}
