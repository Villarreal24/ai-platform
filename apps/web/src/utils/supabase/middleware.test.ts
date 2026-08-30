import { describe, it, expect, vi, beforeEach } from 'vitest';

const { getUserMock, createServerClientMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  createServerClientMock: vi.fn(() => ({ auth: { getUser: getUserMock } })),
}));

vi.mock('@supabase/ssr', () => ({
  createServerClient: createServerClientMock,
}));

vi.mock('next/server', () => ({
  NextResponse: {
    next: vi.fn(() => ({ cookies: { set: vi.fn() } })),
  },
}));

import { updateSession } from './middleware';
import { supabaseUrl } from '@/utils/supabase/config';
import type { NextRequest } from 'next/server';

// Derive the expected auth cookie name the same way production middleware will:
// `sb-<project-ref>-auth-token`, ref taken from the supabaseUrl hostname.
const authCookieName = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

function makeRequest(cookies: { name: string; value: string }[]): NextRequest {
  return {
    headers: new Headers(),
    cookies: {
      getAll: () => cookies,
      set: vi.fn(),
    },
  } as unknown as NextRequest;
}

describe('updateSession middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips auth.getUser when no Supabase auth-token cookie is present', () => {
    updateSession(makeRequest([]));
    expect(getUserMock).not.toHaveBeenCalled();
  });

  it('calls auth.getUser when the auth-token cookie is present', () => {
    updateSession(makeRequest([{ name: authCookieName, value: 'jwt-token' }]));
    expect(getUserMock).toHaveBeenCalledTimes(1);
  });
});
