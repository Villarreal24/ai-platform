import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { expect, test } from '@playwright/test';

interface MockService {
  id: string;
  workspace_id: string;
  name: string;
  description: string | null;
  price: number;
  currency: string;
  duration_minutes: number;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

function buildMockAuthCookie(): string {
  const session = {
    access_token: 'e2e-mock-access-token',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    refresh_token: 'e2e-mock-refresh-token',
    user: {
      id: 'u-e2e-1',
      aud: 'authenticated',
      role: 'authenticated',
      email: 'owner@example.com',
      app_metadata: { provider: 'email' },
      user_metadata: { full_name: 'Pilot Owner' },
    },
  };
  return `base64-${Buffer.from(JSON.stringify(session), 'utf8').toString('base64url')}`;
}

test.describe('Service Catalog E2E', () => {
  test('redirects unauthenticated visitors from /dashboard/services to /login', async ({
    page,
  }) => {
    await page.goto('/dashboard/services', { waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fservices/);
    await expect(page).toHaveTitle(/NexusAI/i);
  });

  test('authenticated owner creates, edits, and soft-retires a service end-to-end', async ({
    context,
    page,
  }) => {
    const services: MockService[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        workspace_id: 'ws-e2e-1',
        name: 'Classic Haircut',
        description: 'Scissor and clipper cut',
        price: 250,
        currency: 'MXN',
        duration_minutes: 30,
        is_active: true,
        deleted_at: null,
        created_at: '2026-11-15T10:00:00Z',
        updated_at: '2026-11-15T10:00:00Z',
      },
    ];

    const server = createServer(async (req, res) => {
      const url = req.url ?? '/';
      if (url === '/workspaces/me' && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          data: {
            id: 'ws-e2e-1',
            name: 'Barberia E2E',
            role: 'owner',
            timezone: 'America/Mexico_City',
            currency: 'MXN',
            locale: 'es-MX',
          },
        });
        return;
      }

      if (url.startsWith('/services/') && req.method === 'GET') {
        sendJson(res, 200, {
          ok: true,
          data: services,
          meta: { count: services.length, workspace_id: 'ws-e2e-1' },
        });
        return;
      }

      if (url === '/services/' && req.method === 'POST') {
        const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>;
        const created: MockService = {
          id: '22222222-2222-4222-8222-222222222222',
          workspace_id: 'ws-e2e-1',
          name: String(body.name ?? ''),
          description: body.description ? String(body.description) : null,
          price: Number(body.price ?? 0),
          currency: String(body.currency ?? 'MXN'),
          duration_minutes: Number(body.duration_minutes ?? 30),
          is_active: Boolean(body.is_active ?? true),
          deleted_at: null,
          created_at: '2026-11-15T11:00:00Z',
          updated_at: '2026-11-15T11:00:00Z',
        };
        services.push(created);
        sendJson(res, 201, { ok: true, data: created });
        return;
      }

      const patchMatch = url.match(/^\/services\/([0-9a-f-]+)$/i);
      if (patchMatch && req.method === 'PATCH') {
        const body = JSON.parse(await readRequestBody(req)) as Record<string, unknown>;
        const existing = services.find((item) => item.id === patchMatch[1]);
        if (!existing) {
          sendJson(res, 404, { ok: false, error: { code: 'service_not_found', message: 'Not found' } });
          return;
        }
        Object.assign(existing, body, { updated_at: '2026-11-15T11:05:00Z' });
        sendJson(res, 200, { ok: true, data: existing });
        return;
      }

      const retireMatch = url.match(/^\/services\/([0-9a-f-]+)\/retire$/i);
      if (retireMatch && req.method === 'POST') {
        const existing = services.find((item) => item.id === retireMatch[1]);
        if (!existing) {
          sendJson(res, 404, { ok: false, error: { code: 'service_not_found', message: 'Not found' } });
          return;
        }
        existing.is_active = false;
        existing.deleted_at = '2026-11-15T11:10:00Z';
        sendJson(res, 200, { ok: true, data: existing });
        return;
      }

      sendJson(res, 404, { ok: false, error: { code: 'not_found', message: 'Unhandled route' } });
    });

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(8000, '127.0.0.1', () => resolve());
    });

    try {
      await context.addCookies([
        {
          name: 'sb-mock-auth-token',
          value: buildMockAuthCookie(),
          domain: 'localhost',
          path: '/',
        },
      ]);

      await page.goto('/dashboard/services', { waitUntil: 'domcontentloaded' });
      await expect(page.getByRole('heading', { name: 'Service Catalog' })).toBeVisible();
      await expect(page.locator('nav').getByRole('link', { name: 'Services' })).toBeVisible();
      await expect(page.getByText('Classic Haircut')).toBeVisible();

      await page.getByRole('button', { name: /Add Service/i }).click();
      await page.getByLabel('Name').fill('Beard Trim');
      await page.getByLabel('Price').fill('180');
      await page.getByLabel('Duration (minutes)').fill('20');
      await page.getByRole('button', { name: 'Create Service' }).click();

      await expect(page.getByText('Beard Trim')).toBeVisible();

      await page.getByRole('button', { name: 'Edit Beard Trim' }).click();
      await page.getByLabel('Price').fill('220');
      await page.getByRole('button', { name: 'Save Changes' }).click();

      await expect(page.getByText(/\$220/)).toBeVisible();

      await page.getByRole('button', { name: 'Retire Beard Trim' }).click();
      await expect(page.getByText('Beard Trim')).not.toBeVisible();

      await page.getByRole('button', { name: 'retired' }).click();
      await expect(page.getByText('Beard Trim')).toBeVisible();
      await expect(page.getByText(/^Retired\b/)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Reactivate Beard Trim' })).toBeVisible();
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
