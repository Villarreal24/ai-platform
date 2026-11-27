import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getPayments,
  getTotalRevenue,
  getPendingRevenue,
  getClients,
  getClientById,
  getBookings,
  getBookingsByStatus,
  getUpcomingBookings,
  getRecentBookings,
  getAIEvents,
  getRecentAIEvents,
  getAIEventsByBookingId,
  getDashboardStats,
  getServices,
  getServicesUncached,
  getWorkspaceSettings,
  getWorkspaceSettingsUncached,
  getClientsUncached,
  getBookingsUncached,
  getPaymentsUncached,
  getAIEventsUncached,
} from "./data-service";
import { apiFetch } from "@/shared/api/client";

// Mock React.cache() to behave as a memoizer in the test runner
const cacheState = vi.hoisted(() => ({
  store: new WeakMap<object, Map<string, unknown>>(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();

  function memoizer<Fn extends (...args: unknown[]) => unknown>(fn: Fn): Fn {
    const wrapped = (...args: Parameters<Fn>): ReturnType<Fn> => {
      let keyMap = cacheState.store.get(fn as unknown as object);
      if (!keyMap) {
        keyMap = new Map();
        cacheState.store.set(fn as unknown as object, keyMap);
      }
      const key = JSON.stringify(args);
      if (!keyMap.has(key)) {
        keyMap.set(key, fn(...args));
      }
      return keyMap.get(key) as ReturnType<Fn>;
    };
    return wrapped as Fn;
  }

  return {
    ...actual,
    cache: memoizer as typeof actual.cache,
  };
});

vi.mock("@/shared/api/client", () => ({
  apiFetch: vi.fn(),
}));

describe("DataService with FastAPI backend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cacheState.store = new WeakMap();

    // Default mock responses for each router
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/bookings/") {
        return {
          ok: true,
          data: [
            {
              id: "b1",
              workspace_id: "ws-1",
              client_id: "c1",
              title: "Initial Consultation",
              date: "2026-03-25T10:00:00.000Z",
              status: "confirmed",
              notes: "Test booking",
              client_name: "Alice Walker",
              created_at: "2026-03-20T08:00:00.000Z",
            },
            {
              id: "b2",
              workspace_id: "ws-1",
              client_id: "c2",
              title: "Follow-up Call",
              date: "2026-03-26T14:00:00.000Z",
              status: "completed",
              notes: null,
              client_name: "Bob Jones",
              created_at: "2026-03-21T09:00:00.000Z",
            },
          ],
        };
      }
      if (path === "/clients/") {
        return {
          ok: true,
          data: [
            {
              id: "c1",
              workspace_id: "ws-1",
              name: "Jane Doe",
              email: "jane@example.com",
              phone: "123456",
              notes: null,
              created_at: "2026-03-01T00:00:00.000Z",
            },
            {
              id: "c2",
              workspace_id: "ws-1",
              name: "John Smith",
              email: "john@example.com",
              phone: null,
              notes: null,
              created_at: "2026-03-02T00:00:00.000Z",
            },
          ],
        };
      }
      if (path === "/payments/") {
        return {
          ok: true,
          data: [
            {
              id: "p1",
              workspace_id: "ws-1",
              booking_id: "b1",
              amount: 1500,
              status: "paid",
              currency: "MXN",
              method: "Card",
              client_name: "Alice Walker",
              created_at: "2026-03-25T10:00:00.000Z",
            },
            {
              id: "p2",
              workspace_id: "ws-1",
              booking_id: null,
              amount: 500,
              status: "pending",
              currency: "MXN",
              method: "Transfer",
              client_name: null,
              created_at: "2026-03-26T11:00:00.000Z",
            },
          ],
        };
      }
      if (path === "/ai-events/") {
        return {
          ok: true,
          data: [
            {
              id: "evt-1",
              workspace_id: "ws-1",
              type: "booking.created",
              message: "New booking created",
              metadata: { bookingId: "b1" },
              created_at: "2026-03-22T10:00:00.000Z",
            },
            {
              id: "evt-2",
              workspace_id: "ws-1",
              type: "agent.response",
              message: "AI responded",
              metadata: {},
              created_at: "2026-03-22T11:00:00.000Z",
            },
          ],
        };
      }
      if (path === "/workspaces/me") {
        return {
          ok: true,
          data: {
            id: "ws-1",
            slug: "barberia-piloto",
            name: "Barberia Piloto",
            plan: "starter",
            role: "owner",
            is_active: true,
            timezone: "America/Mexico_City",
            currency: "MXN",
            locale: "es-MX",
            ai_interactions_used: 12,
            ai_interactions_limit: 400,
            suspended_reason: null,
          },
        };
      }
      if (path.startsWith("/services/")) {
        return {
          ok: true,
          data: [
            {
              id: "svc-1",
              workspace_id: "ws-1",
              name: "Corte Clasico",
              description: "Tijera y maquina",
              price: 250,
              currency: "MXN",
              duration_minutes: 30,
              is_active: true,
              deleted_at: null,
            },
          ],
        };
      }
      return { ok: false, error: { code: "NOT_FOUND", message: "Not found" } };
    });
  });

  describe("Revenue & Payments", () => {
    it("fetches and maps payments via apiFetch", async () => {
      const payments = await getPayments();
      expect(Array.isArray(payments)).toBe(true);
      expect(payments).toHaveLength(2);

      const p1 = payments[0];
      expect(p1.id).toBe("p1");
      expect(p1.amount).toBe(1500);
      expect(p1.status).toBe("paid");
      expect(p1.currency).toBe("MXN");
      expect(p1.method).toBe("Card");
      expect(p1.clientName).toBe("Alice Walker");
      expect(apiFetch).toHaveBeenCalledWith("/payments/");
    });

    it("calculates total revenue from paid payments", async () => {
      const total = await getTotalRevenue();
      expect(total).toBe(1500);
    });

    it("calculates pending revenue from pending payments", async () => {
      const pending = await getPendingRevenue();
      expect(pending).toBe(500);
    });

    it("returns empty array and logs warning when getPaymentsUncached encounters exception", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Connection reset"));
      const payments = await getPaymentsUncached();
      expect(payments).toEqual([]);
    });
  });

  describe("Clients Service", () => {
    it("returns client list mapped from FastAPI /clients/ rows", async () => {
      const clients = await getClients();
      expect(clients).toHaveLength(2);
      expect(clients[0]).toMatchObject({
        id: "c1",
        name: "Jane Doe",
        email: "jane@example.com",
        phone: "123456",
      });
      expect(apiFetch).toHaveBeenCalledWith("/clients/");
    });

    it("finds client by ID when available", async () => {
      const client = await getClientById("c1");
      expect(client).toBeDefined();
      expect(client?.name).toBe("Jane Doe");
    });

    it("returns empty array when apiFetch reports failure", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: false,
        error: { code: "UNAUTHENTICATED", message: "Session expired" },
      });

      const clients = await getClients();
      expect(clients).toEqual([]);
    });

    it("returns empty array and logs warning when getClientsUncached encounters exception", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Network timeout"));
      const clients = await getClientsUncached();
      expect(clients).toEqual([]);
    });
  });

  describe("Bookings Service", () => {
    it("fetches and maps bookings correctly from FastAPI /bookings/", async () => {
      const bookings = await getBookings();
      expect(bookings).toHaveLength(2);
      expect(bookings[0].clientName).toBe("Alice Walker");
      expect(bookings[0].service).toBe("Initial Consultation");
      expect(bookings[0].status).toBe("confirmed");
      expect(apiFetch).toHaveBeenCalledWith("/bookings/");
    });

    it("filters bookings by status", async () => {
      const confirmed = await getBookingsByStatus("confirmed");
      expect(confirmed).toHaveLength(1);
      expect(confirmed[0].id).toBe("b1");
    });

    it("returns upcoming bookings", async () => {
      const upcoming = await getUpcomingBookings();
      expect(upcoming).toHaveLength(1);
      expect(upcoming[0].id).toBe("b1");
    });

    it("returns recent bookings bounded by limit", async () => {
      const recent = await getRecentBookings(1);
      expect(recent).toHaveLength(1);
    });

    it("returns empty array and logs warning when getBookingsUncached encounters exception", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Fetch failed"));
      const bookings = await getBookingsUncached();
      expect(bookings).toEqual([]);
    });
  });

  describe("AI Events Service", () => {
    it("returns recent AI events bounded by limit", async () => {
      const recent = await getRecentAIEvents(1);
      expect(recent).toHaveLength(1);
      expect(recent[0].id).toBe("evt-1");
      expect(recent[0].type).toBe("booking.created");
      expect(apiFetch).toHaveBeenCalledWith("/ai-events/");
    });

    it("filters AI events by booking id", async () => {
      const byBooking = await getAIEventsByBookingId("b1");
      expect(byBooking).toHaveLength(1);
    });

    it("returns empty array when apiFetch reports an error", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "Server error" },
      });

      const events = await getAIEvents();
      expect(events).toEqual([]);
    });

    it("returns empty array and logs warning when getAIEventsUncached encounters exception", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Server error"));
      const events = await getAIEventsUncached();
      expect(events).toEqual([]);
    });
  });

  describe("Request-scoped dedupe (React.cache)", () => {
    it("fetches bookings once across repeated getBookings() calls", async () => {
      await getBookings();
      await getBookings();
      expect(vi.mocked(apiFetch).mock.calls.filter((c) => c[0] === "/bookings/")).toHaveLength(1);
    });

    it("dedupes bookings across getDashboardStats internal callers", async () => {
      await getDashboardStats();
      expect(vi.mocked(apiFetch).mock.calls.filter((c) => c[0] === "/bookings/")).toHaveLength(1);
    });
  });

  describe("Dashboard Stats Calculation", () => {
    it("computes stats from uncached API endpoints", async () => {
      const stats = await getDashboardStats();
      expect(stats.totalClients).toBe(2);
      expect(stats.totalBookings).toBe(2);
      expect(stats.upcomingBookings).toBe(1);
      expect(stats.completionRate).toBe(50);
      expect(stats.totalRevenue).toBe(1500);
      expect(stats.pendingRevenue).toBe(500);
    });
  });

  describe("Workspace Settings Service", () => {
    it("fetches and maps /workspaces/me settings", async () => {
      const result = await getWorkspaceSettings();
      expect(result.errorCode).toBeNull();
      expect(result.workspace).toMatchObject({
        id: "ws-1",
        slug: "barberia-piloto",
        name: "Barberia Piloto",
        timezone: "America/Mexico_City",
        currency: "MXN",
        locale: "es-MX",
        isActive: true,
      });
    });

    it("surfaces workspace_not_provisioned error code cleanly", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: false,
        error: {
          code: "workspace_not_provisioned",
          message: "Access requires a workspace invitation",
        },
      });

      const result = await getWorkspaceSettingsUncached();
      expect(result.workspace).toBeNull();
      expect(result.errorCode).toBe("workspace_not_provisioned");
    });

    it("handles network exceptions gracefully", async () => {
      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Offline"));
      const result = await getWorkspaceSettingsUncached();
      expect(result.workspace).toBeNull();
      expect(result.errorCode).toBe("NETWORK_ERROR");
    });
  });

  describe("Services Catalog Service", () => {
    it("fetches active services and supports includeRetired flag", async () => {
      const active = await getServices();
      const all = await getServices(true);

      expect(active.errorCode).toBeNull();
      expect(active.services).toHaveLength(1);
      expect(active.services[0].name).toBe("Corte Clasico");
      expect(all.errorCode).toBeNull();
      expect(all.services).toHaveLength(1);
      expect(vi.mocked(apiFetch)).toHaveBeenCalledWith("/services/");
      expect(vi.mocked(apiFetch)).toHaveBeenCalledWith(
        "/services/?include_retired=true",
      );
    });

    it("surfaces errorCode when apiFetch fails or throws instead of masquerading as empty", async () => {
      vi.mocked(apiFetch).mockResolvedValueOnce({
        ok: false,
        error: { code: "unauthorized", message: "Denied" },
      });
      expect(await getServicesUncached()).toEqual({
        services: [],
        errorCode: "unauthorized",
      });

      vi.mocked(apiFetch).mockRejectedValueOnce(new Error("Timeout"));
      expect(await getServicesUncached()).toEqual({
        services: [],
        errorCode: "NETWORK_ERROR",
      });
    });
  });

  describe("Next.js framework signal propagation", () => {
    const fetchers = [
      ["getClientsUncached", () => getClientsUncached()],
      ["getBookingsUncached", () => getBookingsUncached()],
      ["getPaymentsUncached", () => getPaymentsUncached()],
      ["getAIEventsUncached", () => getAIEventsUncached()],
      ["getWorkspaceSettingsUncached", () => getWorkspaceSettingsUncached()],
      ["getServicesUncached", () => getServicesUncached()],
    ] as const;

    it.each(fetchers)(
      "rethrows DYNAMIC_SERVER_USAGE in %s without logging a warning",
      async (_name, invoke) => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const dynamicError = Object.assign(
          new Error("Dynamic server usage"),
          { digest: "DYNAMIC_SERVER_USAGE" },
        );
        vi.mocked(apiFetch).mockRejectedValueOnce(dynamicError);

        await expect(invoke()).rejects.toBe(dynamicError);
        expect(warnSpy).not.toHaveBeenCalled();
        warnSpy.mockRestore();
      },
    );

    it.each(fetchers)(
      "logs a [data-service] warning on genuine runtime errors in %s",
      async (_name, invoke) => {
        const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
        const runtimeError = new Error("Upstream socket hang up");
        vi.mocked(apiFetch).mockRejectedValueOnce(runtimeError);

        await invoke();
        expect(warnSpy).toHaveBeenCalledWith(
          expect.stringContaining("[data-service]"),
          runtimeError,
        );
        warnSpy.mockRestore();
      },
    );
  });
});
