import { describe, it, expect, vi, beforeEach } from 'vitest';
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
  getRecentAIEvents,
  getAIEventsByBookingId,
  getDashboardStats,
} from './data-service';
import { fetchBookingsByWorkspace } from '@/app/api/bookings/_lib/service';
import { fetchClientsByWorkspace } from '@/app/api/clients/_lib/service';
import { fetchAIEventsByWorkspace } from '@/app/api/ai-events/_lib/service';

// React.cache() is a passthrough outside a Server Component render (no cache
// dispatcher), so we install a faithful per-function memoizer to unit-test the
// request-scoped dedupe contract: repeated calls to a cache()-wrapped fetcher
// must hit the underlying Supabase service only once.
const cacheState = vi.hoisted(() => ({
  store: new WeakMap<object, Map<string, unknown>>(),
}));

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();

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

vi.mock('@/app/api/bookings/_lib/service', () => ({
  fetchBookingsByWorkspace: vi.fn().mockResolvedValue({
    data: [
      {
        id: 'b1',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        client_id: 'c1',
        title: 'Initial Consultation',
        date: '2026-03-25T10:00:00.000Z',
        status: 'confirmed',
        notes: 'Test booking',
        created_at: '2026-03-20T08:00:00.000Z',
        clients: { name: 'Alice Walker' },
      },
      {
        id: 'b2',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        client_id: 'c2',
        title: 'Follow-up Call',
        date: '2026-03-26T14:00:00.000Z',
        status: 'completed',
        notes: null,
        created_at: '2026-03-21T09:00:00.000Z',
        clients: { name: 'Bob Jones' },
      },
    ],
    errorMessage: null,
  }),
}));

vi.mock('@/app/api/clients/_lib/service', () => ({
  fetchClientsByWorkspace: vi.fn().mockResolvedValue({
    data: [
      {
        id: 'c1',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        name: 'Jane Doe',
        email: 'jane@example.com',
        phone: '123456',
        created_at: '2026-03-01T00:00:00.000Z',
      },
      {
        id: 'c2',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        name: 'John Smith',
        email: 'john@example.com',
        phone: null,
        created_at: '2026-03-02T00:00:00.000Z',
      },
    ],
    errorMessage: null,
  }),
}));

vi.mock('@/app/api/ai-events/_lib/service', () => ({
  fetchAIEventsByWorkspace: vi.fn().mockResolvedValue({
    data: [
      {
        id: 'evt-1',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        type: 'booking.created',
        message: 'New booking created',
        metadata: { bookingId: 'b1' },
        created_at: '2026-03-22T10:00:00.000Z',
      },
      {
        id: 'evt-2',
        workspace_id: '00000000-0000-0000-0000-000000000001',
        type: 'agent.response',
        message: 'AI responded',
        metadata: null,
        created_at: '2026-03-22T11:00:00.000Z',
      },
    ],
    errorMessage: null,
  }),
}));

describe('DataService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cacheState.store = new WeakMap();
  });

  describe('Revenue & Payments', () => {
    it('should return payments list with valid payment objects', () => {
      const payments = getPayments();
      expect(Array.isArray(payments)).toBe(true);
      expect(payments.length).toBeGreaterThan(0);

      const sample = payments[0];
      expect(sample).toHaveProperty('id');
      expect(sample).toHaveProperty('amount');
      expect(sample).toHaveProperty('status');
    });

    it('should calculate total revenue strictly from paid transactions', () => {
      const total = getTotalRevenue();
      const payments = getPayments();
      const expected = payments
        .filter((p) => p.status === 'paid')
        .reduce((sum, p) => sum + p.amount, 0);

      expect(total).toBe(expected);
      expect(total).toBeGreaterThanOrEqual(0);
    });

    it('should calculate pending revenue strictly from pending transactions', () => {
      const pending = getPendingRevenue();
      const payments = getPayments();
      const expected = payments
        .filter((p) => p.status === 'pending')
        .reduce((sum, p) => sum + p.amount, 0);

      expect(pending).toBe(expected);
      expect(pending).toBeGreaterThanOrEqual(0);
    });
  });

  describe('Clients Service', () => {
    it('returns client list mapped from fetchClientsByWorkspace rows', async () => {
      const clients = await getClients();
      expect(clients).toHaveLength(2);
      expect(clients[0]).toMatchObject({
        id: 'c1',
        name: 'Jane Doe',
        email: 'jane@example.com',
        phone: '123456',
      });
      expect(fetchClientsByWorkspace).toHaveBeenCalledTimes(1);
    });

    it('finds client by ID when available', async () => {
      const client = await getClientById('c1');
      expect(client).toBeDefined();
      expect(client?.name).toBe('Jane Doe');
    });

    it('returns empty array when the service reports an error', async () => {
      vi.mocked(fetchClientsByWorkspace).mockResolvedValueOnce({
        data: null,
        errorMessage: 'query failed',
      });

      const clients = await getClients();
      expect(clients).toEqual([]);
    });
  });

  describe('Bookings Service', () => {
    it('fetches and maps bookings correctly', async () => {
      const bookings = await getBookings();
      expect(bookings).toHaveLength(2);
      expect(bookings[0].clientName).toBe('Alice Walker');
      expect(bookings[0].service).toBe('Initial Consultation');
      expect(bookings[0].status).toBe('confirmed');
    });

    it('filters bookings by status', async () => {
      const confirmed = await getBookingsByStatus('confirmed');
      expect(confirmed).toHaveLength(1);
      expect(confirmed[0].id).toBe('b1');
    });

    it('returns upcoming bookings', async () => {
      const upcoming = await getUpcomingBookings();
      expect(upcoming).toHaveLength(1);
      expect(upcoming[0].id).toBe('b1');
    });

    it('returns recent bookings bounded by limit', async () => {
      const recent = await getRecentBookings(1);
      expect(recent).toHaveLength(1);
    });
  });

  describe('AI Events Service', () => {
    it('returns recent AI events bounded by limit', async () => {
      const recent = await getRecentAIEvents(1);
      expect(recent).toHaveLength(1);
      expect(recent[0].id).toBe('evt-1');
      expect(recent[0].type).toBe('booking.created');
    });

    it('filters AI events by booking id', async () => {
      const byBooking = await getAIEventsByBookingId('b1');
      expect(byBooking).toHaveLength(1);
    });

    it('returns empty array when the service reports an error', async () => {
      vi.mocked(fetchAIEventsByWorkspace).mockResolvedValueOnce({
        data: null,
        errorMessage: 'query failed',
      });

      const recent = await getRecentAIEvents(1);
      expect(recent).toEqual([]);
    });
  });

  describe('Request-scoped dedupe (React.cache)', () => {
    it('fetches bookings once across repeated getBookings() calls', async () => {
      await getBookings();
      await getBookings();
      expect(fetchBookingsByWorkspace).toHaveBeenCalledTimes(1);
    });

    it('dedupes bookings across getDashboardStats internal callers', async () => {
      await getDashboardStats();
      expect(fetchBookingsByWorkspace).toHaveBeenCalledTimes(1);
    });
  });

  describe('Dashboard Stats Calculation', () => {
    it('computes totalClients from getClients() without an override', async () => {
      const stats = await getDashboardStats();
      expect(stats.totalClients).toBe(2);
      expect(stats.totalBookings).toBe(2);
      expect(stats.upcomingBookings).toBe(1);
      expect(stats.completionRate).toBe(50); // 1 completed out of 2
      expect(stats).toHaveProperty('totalRevenue');
      expect(stats).toHaveProperty('pendingRevenue');
    });
  });
});
