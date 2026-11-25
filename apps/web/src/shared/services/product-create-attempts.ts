const STORAGE_PREFIX = "product-create-attempt:v1";
const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function storageKey(workspaceId: string, payload: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  const hash = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${STORAGE_PREFIX}:${workspaceId}:${hash}`;
}

export interface CreateAttempt {
  key: string;
  storageKey: string;
  requiresRecovery: boolean;
}

export async function getCreateAttempt(workspaceId: string, payload: string): Promise<CreateAttempt> {
  const location = await storageKey(workspaceId, payload);
  const stored = sessionStorage.getItem(location);
  if (stored !== null && stored !== "completed") {
    if (!KEY_PATTERN.test(stored)) throw new Error("Invalid stored creation key");
    // Persistence alone cannot distinguish an uncertain request from a completed
    // request whose marker write AND removal failed. Only an explicit replay is safe.
    return { key: stored, storageKey: location, requiresRecovery: true };
  }
  const key = crypto.randomUUID();
  sessionStorage.setItem(location, key);
  return { key, storageKey: location, requiresRecovery: false };
}

export function clearCreateAttempt(location: string): boolean {
  let invalidated = false;
  try {
    sessionStorage.setItem(location, "completed");
    invalidated = true;
  } catch (error) {
    // Removal may still succeed even when storage writes are unavailable.
    console.warn("[products] Unable to mark a creation key completed; attempting removal", error);
  }
  try {
    sessionStorage.removeItem(location);
    return true;
  } catch (error) {
    console.warn("[products] Unable to clear a completed creation key", error);
    return invalidated;
  }
}
