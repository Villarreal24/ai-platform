import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearCreateAttempt, getCreateAttempt } from "./product-create-attempts";

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("crypto", webcrypto);
});
afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("product creation attempts", () => {
  it("stores only a payload hash and key scoped by workspace until success", async () => {
    const payload = '{"name":"private product"}';
    const first = await getCreateAttempt("workspace-a", payload);
    expect(first.requiresRecovery).toBe(false);
    expect(await getCreateAttempt("workspace-a", payload)).toEqual({ ...first, requiresRecovery: true });
    const other = await getCreateAttempt("workspace-b", payload);
    expect(other.key).not.toBe(first.key);
    expect(first.storageKey).not.toContain("private product");
    expect(sessionStorage.getItem(first.storageKey)).toBe(first.key);
    clearCreateAttempt(first.storageKey);
    expect(sessionStorage.getItem(first.storageKey)).toBeNull();
    expect(sessionStorage.getItem(other.storageKey)).toBe(other.key);
  });

  it("requires recovery when both completion marker and removal fail", async () => {
    const payload = '{"name":"Oil"}';
    const first = await getCreateAttempt("workspace-a", payload);
    const values = new Map([[first.storageKey, first.key]]);
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: () => { throw new Error("write denied"); },
      removeItem: () => { throw new Error("remove denied"); },
      clear: () => values.clear(),
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(clearCreateAttempt(first.storageKey)).toBe(false);
    expect(await getCreateAttempt("workspace-a", payload)).toEqual({ ...first, requiresRecovery: true });
    expect(sessionStorage.getItem(first.storageKey)).toBe(first.key);
  });

  it("clears normally if marking completion fails but removal succeeds", async () => {
    const first = await getCreateAttempt("workspace-a", "payload");
    const values = new Map([[first.storageKey, first.key]]);
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: () => { throw new Error("write denied"); },
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
    });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(clearCreateAttempt(first.storageKey)).toBe(true);
    expect(sessionStorage.getItem(first.storageKey)).toBeNull();
  });

  it("rejects corrupt saved keys rather than silently generating another", async () => {
    const first = await getCreateAttempt("workspace-a", '{"name":"Oil"}');
    sessionStorage.setItem(first.storageKey, "invalid");
    await expect(getCreateAttempt("workspace-a", '{"name":"Oil"}')).rejects.toThrow("Invalid stored creation key");
    expect(sessionStorage.getItem(first.storageKey)).toBe("invalid");
  });

  it("uses a fresh key after success when removing the saved key fails", async () => {
    const payload = '{"name":"Oil"}';
    const first = await getCreateAttempt("workspace-a", payload);
    const values = new Map<string, string>([[first.storageKey, first.key]]);
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: () => { throw new Error("storage removal unavailable"); },
      clear: () => values.clear(),
    });
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    clearCreateAttempt(first.storageKey);
    const next = await getCreateAttempt("workspace-a", payload);
    expect(next.key).not.toBe(first.key);
    expect(next.requiresRecovery).toBe(false);
    warning.mockRestore();
  });
});
