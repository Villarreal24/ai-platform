import { describe, expect, it } from "vitest";
import {
  mapApiAIEventToAIEvent,
  mapApiBookingToBooking,
  mapApiClientToClient,
  mapApiPaymentToPayment,
  mapApiServiceToService,
} from "./mappers";

describe("domain mappers", () => {
  describe("mapApiClientToClient", () => {
    it("maps ClientDto fields to Client domain object", () => {
      const client = mapApiClientToClient({
        id: "client-1",
        workspace_id: "ws-1",
        name: "Carlos Sanchez",
        email: "carlos@example.com",
        phone: "+521234567890",
        created_at: "2026-09-01T12:00:00Z",
      });

      expect(client).toEqual({
        id: "client-1",
        name: "Carlos Sanchez",
        email: "carlos@example.com",
        phone: "+521234567890",
        createdAt: "2026-09-01T12:00:00Z",
        bookingsCount: 0,
        totalSpent: 0,
        lastVisit: null,
        tags: [],
      });
    });

    it("handles nullable email and phone gracefully", () => {
      const client = mapApiClientToClient({
        id: "client-2",
        workspace_id: "ws-1",
        name: "No Contact",
        email: null,
        phone: null,
        created_at: null,
      });

      expect(client.email).toBe("");
      expect(client.phone).toBe("");
      expect(client.createdAt).toBeDefined();
    });
  });

  describe("mapApiBookingToBooking", () => {
    it("parses date and time from valid ISO string", () => {
      const booking = mapApiBookingToBooking({
        id: "book-1",
        workspace_id: "ws-1",
        client_id: "client-1",
        title: "Strategy Session",
        date: "2026-09-10T14:30:00Z",
        status: "confirmed",
        notes: "Bring presentation",
        created_at: "2026-09-01T10:00:00Z",
        client_name: "Carlos Sanchez",
      });

      expect(booking.id).toBe("book-1");
      expect(booking.clientName).toBe("Carlos Sanchez");
      expect(booking.service).toBe("Strategy Session");
      expect(booking.status).toBe("confirmed");
      expect(booking.date).toBe("2026-09-10");
      expect(booking.time).toBeDefined();
    });

    it("falls back to raw date and default time on non-ISO date string", () => {
      const booking = mapApiBookingToBooking({
        id: "book-2",
        workspace_id: "ws-1",
        client_id: "client-2",
        title: "",
        date: "2026-10-15",
        status: "",
        created_at: null,
      });

      expect(booking.service).toBe("Untitled");
      expect(booking.status).toBe("pending");
      expect(booking.clientName).toBe("Unknown Client");
    });

    it("falls back to 00:00 when date string is unparseable", () => {
      const booking = mapApiBookingToBooking({
        id: "book-unparseable",
        workspace_id: "ws-1",
        client_id: "client-1",
        title: "TBD",
        date: "unparseable-date",
        status: "pending",
        created_at: null,
      });

      expect(booking.date).toBe("unparseable-date");
      expect(booking.time).toBe("00:00");
    });
  });

  describe("mapApiPaymentToPayment", () => {
    it("normalizes statuses and maps all fields", () => {
      const paymentCompleted = mapApiPaymentToPayment({
        id: "pay-1",
        workspace_id: "ws-1",
        booking_id: "book-1",
        amount: 2500,
        status: "completed",
        currency: "USD",
        method: "Stripe",
        client_name: "Acme Corp",
        created_at: "2026-09-02T10:00:00Z",
      });

      expect(paymentCompleted.status).toBe("paid");
      expect(paymentCompleted.amount).toBe(2500);
      expect(paymentCompleted.currency).toBe("USD");
      expect(paymentCompleted.method).toBe("Stripe");
      expect(paymentCompleted.clientName).toBe("Acme Corp");

      const paymentFailed = mapApiPaymentToPayment({
        id: "pay-fail",
        workspace_id: "ws-1",
        booking_id: null,
        amount: 100,
        status: "failed",
        currency: "MXN",
        method: null,
        created_at: null,
      });
      expect(paymentFailed.status).toBe("failed");

      const paymentRefunded = mapApiPaymentToPayment({
        id: "pay-2",
        workspace_id: "ws-1",
        booking_id: null,
        amount: 500,
        status: "refunded",
        currency: "MXN",
        method: null,
        created_at: null,
      });

      expect(paymentRefunded.status).toBe("refunded");
      expect(paymentRefunded.clientName).toBe("Direct Payment");
      expect(paymentRefunded.method).toBe("Card");
    });
  });

  describe("mapApiAIEventToAIEvent", () => {
    it("maps known AI event types and preserves metadata", () => {
      const event = mapApiAIEventToAIEvent({
        id: "evt-1",
        workspace_id: "ws-1",
        type: "booking.confirmed",
        message: "Booking confirmed via agent",
        metadata: { bookingId: "b-123" },
        created_at: "2026-09-03T11:00:00Z",
      });

      expect(event.type).toBe("booking.confirmed");
      expect(event.message).toBe("Booking confirmed via agent");
      expect(event.metadata).toEqual({ bookingId: "b-123" });
    });

    it("falls back to agent.response for unknown event types", () => {
      const event = mapApiAIEventToAIEvent({
        id: "evt-unknown",
        workspace_id: "ws-1",
        type: "unknown.type.event",
        message: "Some action",
        created_at: null,
      });

      expect(event.type).toBe("agent.response");
    });
  });

  describe("mapApiServiceToService", () => {
    it("maps ServiceResponse fields including deleted_at and snapshot bookings", () => {
      const service = mapApiServiceToService({
        id: "svc-1",
        workspace_id: "ws-1",
        name: "Classic Haircut",
        description: null,
        price: 250,
        currency: "MXN",
        duration_minutes: 30,
        is_active: true,
        deleted_at: null,
        created_at: "2026-11-15T10:00:00Z",
        updated_at: "2026-11-15T10:00:00Z",
      });

      expect(service).toMatchObject({
        id: "svc-1",
        name: "Classic Haircut",
        price: 250,
        currency: "MXN",
        durationMinutes: 30,
        isActive: true,
        deletedAt: null,
      });

      const snapBooking = mapApiBookingToBooking({
        id: "book-snap",
        workspace_id: "ws-1",
        client_id: "c-1",
        service_id: "svc-1",
        title: "Old Title",
        service_name_snapshot: "Agreed Cut",
        service_price_snapshot: 250,
        service_currency_snapshot: "MXN",
        service_duration_minutes_snapshot: 30,
        date: "2026-11-16T10:00:00Z",
        status: "confirmed",
        created_at: "2026-11-15T10:00:00Z",
      });

      expect(snapBooking.service).toBe("Agreed Cut");
      expect(snapBooking.servicePriceSnapshot).toBe(250);
      expect(snapBooking.serviceDurationMinutesSnapshot).toBe(30);
    });
  });
});
