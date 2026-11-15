import { describe, it, expect } from 'vitest';
import {
  formatCurrency,
  formatDate,
  formatDateTimeUtc,
  formatDuration,
  formatTime,
  timeAgo,
} from './formatters';

describe('formatters utility', () => {
  describe('formatCurrency', () => {
    it('formats numbers as MXN currency by default and supports custom ISO currency', () => {
      expect(formatCurrency(1500)).toContain('1,500');
      expect(formatCurrency(12.5, 'USD')).toContain('12.50');
      expect(formatCurrency(100, 'invalid')).toContain('100');
    });
  });

  describe('formatDuration', () => {
    it('formats minutes, hours, and invalid durations cleanly', () => {
      expect(formatDuration(30)).toBe('30 min');
      expect(formatDuration(60)).toBe('1h');
      expect(formatDuration(90)).toBe('1h 30m');
      expect(formatDuration(0)).toBe('—');
    });
  });

  describe('formatDate', () => {
    it('returns fallback dash for empty/undefined inputs', () => {
      expect(formatDate(undefined)).toBe('—');
      expect(formatDate('')).toBe('—');
    });

    it('formats plain calendar YYYY-MM-DD properly in UTC', () => {
      const formatted = formatDate('2026-03-22');
      expect(formatted).toBe('Mar 22, 2026');
    });

    it('formats ISO timestamps properly', () => {
      const formatted = formatDate('2026-03-22T10:00:00.000Z');
      expect(formatted).toBe('Mar 22, 2026');
    });

    it('returns fallback dash for unparseable date strings', () => {
      expect(formatDate('not-a-valid-date')).toBe('—');
    });
  });

  describe('formatDateTimeUtc', () => {
    it('returns fallback dash for empty/undefined inputs', () => {
      expect(formatDateTimeUtc(undefined)).toBe('—');
      expect(formatDateTimeUtc('')).toBe('—');
    });

    it('returns fallback dash for unparseable timestamp strings', () => {
      expect(formatDateTimeUtc('not-a-valid-timestamp')).toBe('—');
    });

    it('formats UTC ISO timestamp with date and time', () => {
      const formatted = formatDateTimeUtc('2026-03-22T14:30:00.000Z');
      expect(formatted).toContain('Mar 22, 2026');
      expect(formatted).toContain('2:30 PM');
    });
  });

  describe('formatTime', () => {
    it('returns N/A for invalid inputs', () => {
      expect(formatTime(undefined)).toBe('N/A');
      expect(formatTime('')).toBe('N/A');
      expect(formatTime('invalid')).toBe('N/A');
      expect(formatTime('aa:bb')).toBe('N/A');
    });

    it('formats 24-hour time to 12-hour AM/PM format', () => {
      expect(formatTime('09:15')).toBe('9:15 AM');
      expect(formatTime('14:30')).toBe('2:30 PM');
      expect(formatTime('00:00')).toBe('12:00 AM');
      expect(formatTime('12:00')).toBe('12:00 PM');
    });
  });

  describe('timeAgo', () => {
    it('returns "just now" for current timestamp', () => {
      const now = new Date().toISOString();
      expect(timeAgo(now)).toBe('just now');
    });

    it('returns minutes ago for recent timestamps', () => {
      const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      expect(timeAgo(fiveMinsAgo)).toBe('5m ago');
    });

    it('returns hours ago for timestamps earlier today', () => {
      const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
      expect(timeAgo(twoHoursAgo)).toBe('2h ago');
    });

    it('returns days ago for older timestamps', () => {
      const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      expect(timeAgo(threeDaysAgo)).toBe('3d ago');
    });
  });
});
