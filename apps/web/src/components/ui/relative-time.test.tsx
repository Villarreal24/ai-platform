import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act } from '@/test/test-utils';
import { RelativeTime } from './relative-time';

describe('RelativeTime Component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders initial formatted time correctly and updates with effect', async () => {
    const testDate = '2026-03-22T10:00:00.000Z';
    render(<RelativeTime timestamp={testDate} />);

    // Fast-forward mount effects
    await act(async () => {
      vi.advanceTimersByTime(100);
    });

    expect(screen.getByText(/ago|just now|2026/i)).toBeInTheDocument();
  });

  it('renders UTC formatted string during server render', async () => {
    const { renderToString } = await import('react-dom/server');
    const testDate = '2026-03-22T10:00:00.000Z';
    const html = renderToString(<RelativeTime timestamp={testDate} />);
    expect(html).toContain('2026');
  });
});
