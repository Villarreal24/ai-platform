# AI-Powered SaaS Platform

An interactive SaaS platform that showcases how AI automation can improve real business operations.

This project combines a functional SaaS-style interface (bookings, clients, payments, and AI activity) with simulated automation workflows to demonstrate operational impact and product value. It is intentionally built as a high-conversion experience rather than a production-grade SaaS backend.

## Project Description

The platform presents a dashboard-driven environment where users can explore:

- business metrics and recent operational activity
- booking and client management workflows
- payment visibility
- AI-generated activity signals that mimic automated business assistance

The current implementation uses structured mock data and synchronous service functions so the UI behaves like a real product while remaining simple to extend toward API-backed integrations.

## Objectives

- Demonstrate the business value of AI-assisted automation in a familiar SaaS context
- Provide a clear, modern UI for stakeholders, demos, and portfolio presentation
- Keep architecture simple and modular for rapid iteration
- Enable easy migration from mock data to real APIs in future versions

## Current Features

- Dashboard overview with KPIs and activity panels
- Bookings management table with status indicators
- Clients, payments, AI activity, and settings pages
- Reusable app shell with sidebar and top navigation
- Theme-driven design system using Chakra UI tokens and semantic colors
- Mock service layer that mirrors API-like signatures for future scalability

## Tech Stack

- **Framework:** Next.js 16 (App Router)
- **UI:** React 19 + Chakra UI 3
- **Language:** TypeScript
- **Icons:** Lucide React
- **Styling:** Chakra theming + global CSS
- **Linting:** ESLint (Next.js config)

## Project Structure

```text
src/
  app/
    dashboard/
      ai-activity/
      bookings/
      clients/
      payments/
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
  shared/
    data/
    services/
    types/
    utils/
  theme/
    recipes/
    tokens/
    index.ts
```

## Getting Started

### Prerequisites

- Node.js 20+ (recommended)
- npm (or a compatible package manager)

### Installation

```bash
npm install
```

### Run in Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The root route redirects to `/dashboard`.

## Available Scripts

- `npm run dev` - start local development server
- `npm run build` - create production build
- `npm run start` - run production server
- `npm run lint` - run ESLint checks

## Notes

- Service functions are designed to ease migration to real API calls.
- It is optimized for demonstrations of capability, UX quality, and business storytelling.

## Supabase + API integration

En esta rama, la aplicación consume datos reales de Supabase mediante endpoints API centralizados. Cada módulo del dashboard tiene su API personalizada y lee datos desde Supabase:

- Bookings: `GET /api/bookings` (datos reales desde Supabase)
- Clients: `GET /api/clients` (datos reales desde Supabase)
- AI Activity: `GET /api/ai-events` (datos reales desde Supabase)

El módulo `Payments` aún está pendiente de concretar su API con Supabase en esta rama.

### Environment variables (esenciales)

```env
NEXT_PUBLIC_SUPABASE_URL=<your-supabase-url>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-secret>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY=<your-anon-public-key>
NEXT_PUBLIC_SITE_URL=http://localhost:3000
```

### Frontend service layer

- `src/shared/services/data-service.ts`:
  - `getBookings()` obtiene `/api/bookings`
  - `getAIEvents()` obtiene `/api/ai-events` y aplica fallback si falla
  - `getAIEventsByBookingId(bookingId)` filtra por `metadata.bookingId`
  - `aiAssisted` en bookings se calcula a partir de eventos AI

## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for full details.
