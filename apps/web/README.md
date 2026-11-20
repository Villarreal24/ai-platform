# AI-Powered SaaS Platform

An interactive SaaS platform that showcases how AI automation can improve real business operations.

This project combines a functional SaaS-style interface (bookings, clients, and AI activity) with simulated automation workflows to demonstrate operational impact and product value. It is intentionally built as a high-conversion experience rather than a production-grade SaaS backend.

---

## Project Description

The platform presents a dashboard-driven environment where users can explore:

- Business metrics and recent operational activity
- Booking and client management workflows
- AI-generated activity signals that mimic automated business assistance

The current implementation uses structured mock data alongside API endpoints backed by Supabase, structured service functions, and resilient fallback handling so the UI behaves like a real product while remaining simple to extend.

---

## Objectives

- Demonstrate the business value of AI-assisted automation in a familiar SaaS context
- Provide a clear, modern UI for stakeholders, demos, and portfolio presentation
- Keep architecture simple and modular for rapid iteration
- Maintain high code quality, test reliability (TDD), and strict architectural guardrails

---

## Current Features

- **Dashboard Overview:** KPI metrics and operational activity panels
- **Bookings Management:** Interactive bookings table with status indicators and AI assistance tracking
- **Clients & AI Activity:** Client rosters and real-time AI signal feeds
- **Product Catalog:** Workspace-scoped informational products with owner/admin management

  Unconfirmed product creations retain a workspace-scoped retry key in the
  current browser tab's session storage, including across reloads. Only a
  hash of the submitted payload is stored with the key. Closing the tab
  removes this protection; a new tab or browser cannot recover the attempt.
  If browser storage is unavailable, creation is blocked rather than sent
  without a recoverable key. After a reload/remount, submitting a matching
  unresolved payload requires **Recover previous creation** before replaying
  its original key; it never silently acts as a new creation. This also covers
  confirmed saves whose completion marker and key removal both failed. Recovery
  remains bounded by the server's configurable receipt retention window.
  Create/edit fields use Python `str.strip` whitespace semantics before validation
  and serialization; creation retry hashes use that exact serialized body.
  Interior text and U+FEFF/U+200B are preserved, empty descriptions become `null`,
  and currency codes are uppercased.
- **Design System:** Reusable app shell with Tailwind CSS tokens and shadcn/ui components
- **API & Mock Layer:** Centralized service layer that mirrors production API contracts with graceful offline fallbacks

---

## Tech Stack

- **Framework:** Next.js 16 (App Router with React Server Components)
- **UI & Components:** React 19 + shadcn/ui
- **Language:** TypeScript 5 (Strict Mode, Zero `any`)
- **Icons:** Lucide React
- **Styling:** Tailwind CSS 4 design tokens + PostCSS
- **Unit & Integration Testing:** Vitest + React Testing Library + jsdom
- **End-to-End Testing:** Playwright (Chromium, Firefox, WebKit)
- **Code Quality & Pre-Commit Hooks:** Gentleman Guardian Angel (GGA) + ESLint
- **Database & Backend:** Supabase (@supabase/ssr & @supabase/supabase-js)

---

## Project Structure

```text
src/
  app/
    api/
      ai-events/
      bookings/
      clients/
    dashboard/
      ai-activity/
      bookings/
      clients/
      settings/
      layout.tsx
      page.tsx
    globals.css
    layout.tsx
    page.tsx
  components/
    layout/
      app-shell.tsx
      sidebar.tsx
      topbar.tsx
    providers/
    ui/
  shared/
    data/
    services/
    types/
    utils/
  test/
    setup.ts
  theme/
    recipes/
    tokens/
    index.ts
e2e/
  smoke.spec.ts
```

---

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) 20+ (recommended) or [Bun](https://bun.sh/) 1.1+
- Package manager: `bun` (recommended) or `npm`

### Installation

```bash
# Using Bun (recommended)
bun install

# Using npm
npm install
```

### Environment Variables

Create a `.env.local` file in the root directory (refer to `.env.example`):

```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-supabase-project>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY=<your-anon-public-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### Run in Development

```bash
# Using Bun
bun run dev

# Using npm
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The root route automatically redirects to `/dashboard`.

---

## Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `dev` | `next dev --webpack` | Start local development server |
| `build` | `next build --webpack` | Create optimized production build |
| `start` | `next start` | Start production server |
| `lint` | `eslint` | Run ESLint checks across the codebase |
| `test` | `vitest run` | Run unit and integration tests |
| `test:watch` | `vitest` | Run unit tests in interactive watch mode |
| `test:coverage` | `vitest run --coverage` | Run unit tests and generate v8 coverage report |
| `test:e2e` | `playwright test` | Run end-to-end tests across all configured browsers |
| `test:e2e:ui` | `playwright test --ui` | Open Playwright interactive UI test runner |
| `test:e2e:chromium` | `playwright test --project=chromium` | Run E2E tests specifically targeting Chromium |
| `test:all` | `bun run test && bun run test:e2e` | Run full test suite (Unit + E2E) |
| `generate:api-types` | `bun run scripts/generate-api-types.ts` | Regenerate TS types from the backend OpenAPI schema (requires the API to be running) |

---

## API Contract (OpenAPI Codegen)

The backend (`apps/api/`) is the single source of truth for the API surface. It exposes `GET /openapi.json` and `GET /docs` (Swagger UI).

When the first backend endpoint is wired into this app, regenerate the typed client:

```bash
# Terminal 1: start the API
bun run dev:api

# Terminal 2: regenerate types
bun run generate:api-types
```

The script writes the generated types to `src/shared/api/types.ts`. Commit the regenerated file alongside any backend change that affects the contract.

If the API is not reachable, the script fails fast with a clear message instead of generating stale or empty types.

## Testing & Quality Assurance

The codebase enforces strict test-driven development (TDD) and multi-layered testing to guarantee stability and prevent regressions.

### 1. Unit & Integration Testing (Vitest)

Unit tests focus on domain logic, data services, utilities, and isolated UI components.

- **Configuration:** [`vitest.config.mts`](./vitest.config.mts)
- **Environment:** `jsdom` with automated browser polyfills (`matchMedia`, `ResizeObserver`, and mock Supabase credentials) configured in [`src/test/setup.ts`](./src/test/setup.ts).
- **Test File Pattern:** `src/**/*.{test,spec}.{ts,tsx}`
- **Coverage Policy:** Enforces a minimum **90% threshold** across all metrics (lines, functions, branches, statements) via the v8 coverage provider.

```bash
# Run all unit tests
bun run test

# Run tests with coverage verification
bun run test:coverage
```

### 2. End-to-End (E2E) Testing (Playwright)

End-to-end tests validate critical user journeys, navigation flows, and rendering integrity across real browser engines.

- **Configuration:** [`playwright.config.ts`](./playwright.config.ts)
- **Test Suites:** Located in the [`e2e/`](./e2e) directory (e.g., [`e2e/smoke.spec.ts`](./e2e/smoke.spec.ts)).
- **Browser Matrix:** Chromium, Firefox, and WebKit.
- **Built-in Web Server:** Playwright automatically starts the local server (`bun run dev`) on `http://localhost:3000` with simulated mock environment variables when running in local or CI test environments.
- **Artifacts:** Captures screenshots on failure and traces on first retry.

```bash
# Run E2E tests across all browsers
bun run test:e2e

# Run E2E tests in Chromium only (faster execution)
bun run test:e2e:chromium

# Launch interactive UI mode for debugging
bun run test:e2e:ui
```

### 3. Code Review (4R — 5 GGA Pillars)

Code review for this app follows the global 4R framework (5 GGA pillars). The canonical rules live at the monorepo root, and the FE-specific overrides live next to this README.

- **Canonical rules:** [`/AGENTS.md`](../../AGENTS.md) at the repo root
- **FE stack overrides:** [`apps/web/AGENTS.md`](./AGENTS.md)
- **Provider / hook config:** [`/`.gga`](../../.gga) (root) + [`apps/web/.gga`](./.gga) (FE scope)
- **Procedural skill:** [`.agents/skills/gga-pillars-enforcer/`](./.agents/skills/gga-pillars-enforcer/) (FE refinement on top of the global 4R wrapper)
- **Pre-push hook:** installed by `make install-hooks` (runs `scripts/4r-prepush.sh` from the repo root)
- **CI workflow:** `.github/workflows/4r-review.yml` runs the same review on every PR

Manual trigger:

```bash
# From the repo root, with the default provider (MiniMax-M3)
make review-4r

# With a different provider for this run
GGA_PROVIDER=claude make review-4r
GGA_PROVIDER=gpt make review-4r
GGA_PROVIDER=kimi-k make review-4r
GGA_PROVIDER=deepseek make review-4r
```

See the root [`README.md`](../../README.md) section "Engineering standards" for the full provider matrix and discovery-by-tool table.

---

## Supabase & API Integration

The application supports real Supabase data integration through Next.js Route Handlers:

- **Bookings API:** `GET /api/bookings`
- **Clients API:** `GET /api/clients`
- **AI Activity API:** `GET /api/ai-events`

### Service Layer & Fallbacks

- **Data Service:** Located at [`src/shared/services/data-service.ts`](./src/shared/services/data-service.ts).
- **Graceful Fallbacks:** If external Supabase queries fail or credentials are unconfigured, the service layer automatically falls back to structured mock data to maintain continuous UI functionality.
- **AI Signal Calculations:** `aiAssisted` metadata on bookings is dynamically computed based on associated AI activity events.

---

## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for full details.
