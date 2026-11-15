import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/shared/api/client";
import {
  forwardServiceList,
  forwardServiceMutation,
  invalidServiceIdResponse,
  isValidServiceId,
  statusFromErrorCode,
} from "./service-bff";

vi.mock("@/shared/api/client", () => ({
  apiFetch: vi.fn(),
}));

describe("service-bff helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates UUIDs and builds 422 envelope for invalid IDs", async () => {
    expect(isValidServiceId("11111111-1111-4111-8111-111111111111")).toBe(true);
    expect(isValidServiceId("not-a-uuid")).toBe(false);

    const res = invalidServiceIdResponse();
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({
      ok: false,
      error: { code: "validation_error" },
    });
  });

  it("maps stable backend error codes to HTTP statuses", () => {
    expect(statusFromErrorCode(undefined)).toBe(400);
    expect(statusFromErrorCode("insufficient_workspace_role")).toBe(403);
    expect(statusFromErrorCode("service_not_found")).toBe(404);
    expect(statusFromErrorCode("service_name_conflict")).toBe(409);
    expect(statusFromErrorCode("HTTP_502")).toBe(502);
    expect(statusFromErrorCode("unknown_error")).toBe(400);
  });

  it("forwards list and mutation envelopes cleanly", async () => {
    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: [
        {
          id: "svc-1",
          workspace_id: "ws-1",
          name: "Haircut",
          description: null,
          price: 200,
          currency: "MXN",
          duration_minutes: 30,
          is_active: true,
          deleted_at: null,
        },
      ],
      meta: { count: 1 },
    });

    const listRes = await forwardServiceList(true);
    expect(listRes.status).toBe(200);
    expect((await listRes.json()).data[0].name).toBe("Haircut");

    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: false,
      error: { code: "service_retired", message: "Cannot edit retired service" },
    });
    const errRes = await forwardServiceMutation("/services/svc-1", "PATCH", {
      price: 300,
    });
    expect(errRes.status).toBe(409);

    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "No session" },
    });
    const listErr = await forwardServiceList(false);
    expect(listErr.status).toBe(401);

    vi.mocked(apiFetch).mockResolvedValueOnce({
      ok: true,
      data: {
        id: "svc-1",
        workspace_id: "ws-1",
        name: "Haircut",
        description: "Updated",
        price: 300,
        currency: "MXN",
        duration_minutes: 30,
        is_active: true,
        deleted_at: null,
      },
    });
    const okMut = await forwardServiceMutation("/services/svc-1", "PATCH", {
      price: 300,
    });
    expect(okMut.status).toBe(200);
    expect((await okMut.json()).data.price).toBe(300);
  });

  it("logs warning and returns 502 upstream_unavailable when apiFetch throws", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(apiFetch)
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockRejectedValueOnce(new SyntaxError("Unexpected token <"));

    const listRes = await forwardServiceList(false);
    expect(listRes.status).toBe(502);
    expect(await listRes.json()).toMatchObject({
      ok: false,
      error: { code: "upstream_unavailable" },
    });

    const mutRes = await forwardServiceMutation("/services/", "POST", {
      name: "Cut",
    });
    expect(mutRes.status).toBe(502);
    expect(await mutRes.json()).toMatchObject({
      ok: false,
      error: { code: "upstream_unavailable" },
    });
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });
});
