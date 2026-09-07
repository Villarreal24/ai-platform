# RLS Tenant Binding + FastAPI Migration + Profile Dropdown

## Goal

1. **Supabase Schema & RLS**: Sincronizar el schema de Supabase con el modelo multi-tenant real (aplicar `workspace_members`, columnas faltantes en `workspaces`, enriquecer `payments` con `currency`/`method`, y activar las policies RLS).
2. **FastAPI Backend Data Access**: El Frontend consulta **exclusivamente al backend FastAPI** (en vez de queries directas a Supabase con service-role admin o mock data), enviando el JWT de sesión del usuario en cada petición (`Authorization: Bearer <token>`).
3. **Multi-Tenant Data Isolation**: Cada usuario autenticado consume únicamente la data de su propio workspace mediante PostgreSQL RLS evaluado por el backend (`postgrest.auth(jwt)`).
4. **TopBar User Menu**: Profile icon dinámico con dropdown funcional (mostrar nombre completo o email, navegación a perfil y botón de Cerrar sesión).

---

## Live Supabase Diagnostics (Verified via MCP)

La inspección directa mediante el MCP de Supabase reveló inconsistencias críticas en el estado de la base de datos remota:

| Tabla / Objeto | Estado en Supabase | Requerido por Auth / Backend | Diagnóstico & Acción |
|---|---|---|---|
| `public.workspace_members` | **NO EXISTE** | Requerido por `get_tenant_context` en FastAPI | **Crítico**: La migración `001` no fue aplicada. Toda llamada a Tier 1 falla al resolver membresías. |
| `public.workspaces` | Solo `id`, `name`, `created_at` | Faltan `plan`, `is_active`, `ai_interactions_used`, `ai_interactions_limit` | **Crítico**: `workspaces/me` falla al consultar columnas inexistentes. |
| `public.payments` | Existe (`id`, `workspace_id`, `booking_id`, `amount`, `status`, `created_at`) | Falta `currency`, `method`; `booking_id` es `NOT NULL` | Debe agregar `currency DEFAULT 'MXN'`, `method DEFAULT 'Card'` y hacer `booking_id DROP NOT NULL`. |
| **RLS Policies** | **0 policies** (`pg_policies` vacío) | Policies para `authenticated` con `auth.uid()` | **Crítico**: RLS está habilitado pero sin policies; todo query con token de usuario es denegado por defecto. |
| `workspaces` data | 1 fila: `00000000-0000-0000-0000-000000000001` ("Demo Workspace") | Workspace de cada tenant | Se preserva el workspace genérico y sus datos demo (nota registrada en Engram para limpieza futura). Nuevos usuarios auto-provisionan su propio workspace. |

---

## Architecture Flow

```mermaid
graph TD
    subgraph Browser ["Frontend (Next.js 16 / React 19)"]
        A[User Browser] -->|Cookies sb-*-auth-token| B[RSC Page / Server Action]
        B --> C["shared/api/client.ts (apiFetch)"]
        C -->|Extracts User JWT from cookies| D[HTTP Request]
    end

    subgraph Backend ["Backend (FastAPI)"]
        D -->|Authorization: Bearer JWT| E[FastAPI get_current_user]
        E -->|Verify JWT offline HS256| F[AuthenticatedUser]
        F --> G[get_tenant_context]
        G -->|Lookup membership / Auto-provision| H["TenantContext (ctx.db = user_client)"]
        H --> I["Router Handler (bookings, clients, payments, ai-events)"]
    end

    subgraph Database ["Database (Supabase PostgreSQL)"]
        I -->|PostgREST + JWT Bearer| J[PostgreSQL Engine]
        J -->|RLS Policy: auth.uid() IN workspace_members| K[(Tenant Isolated Tables)]
    end
```

---

## Technical Context & Decisions

> [!IMPORTANT]
> **Aplicación de Migraciones en Supabase:**
> `001_multi_tenant_auth.sql` nunca se corrió en la base de datos remota de Supabase, por lo que `workspace_members` no existe y no hay políticas RLS. La fase de ejecución debe aplicar primero `001_multi_tenant_auth.sql` y luego `002_payments_schema_sync.sql` utilizando el MCP de Supabase (`apply_migration` o `execute_sql`).

> [!NOTE]
> **Workspace Genérico (`00000000-0000-0000-0000-000000000001`):**
> Se mantiene intacto en la base de datos para no alterar datos de prueba existentes. Se registró la anotación técnica en Engram para su futura depuración. Los usuarios que inicien sesión tendrán su workspace propio auto-provisionado por FastAPI y verán su data aislada.

---

## Implementation Steps & Proposed Changes

### Step 1 — Supabase Database Migrations

#### 1. Apply `001_multi_tenant_auth.sql`
- Ejecutar la migración existente [001_multi_tenant_auth.sql](file:///Users/Luis.Rios/Documents/projects/ai-platform/supabase/migrations/001_multi_tenant_auth.sql) para:
  - Crear la tabla `workspace_members(id, workspace_id, user_id, role, created_at)`.
  - Añadir columnas a `workspaces` (`plan`, `ai_interactions_used`, `ai_interactions_limit`, `is_active`, `updated_at`).
  - Habilitar RLS y crear policies para `workspaces`, `workspace_members`, `clients`, `bookings`, `payments`, `ai_events`, `integrations`.

#### 2. [NEW] `supabase/migrations/002_payments_schema_sync.sql`
- Sincronizar la tabla `payments` para soportar `currency`, `method`, permitir pagos independientes de un booking, y agregar la política de inserción:

```sql
-- ═══════════════════════════════════════════════════
-- 002_payments_schema_sync.sql
-- ═══════════════════════════════════════════════════

-- 1. Permitir que booking_id sea opcional (pagos directos/facturas)
ALTER TABLE public.payments 
  ALTER COLUMN booking_id DROP NOT NULL;

-- 2. Agregar columnas currency y method
ALTER TABLE public.payments 
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'MXN',
  ADD COLUMN IF NOT EXISTS method TEXT DEFAULT 'Card';

-- 3. RLS policy para INSERT en payments (faltaba en 001)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies 
    WHERE tablename = 'payments' AND policyname = 'payments_insert'
  ) THEN
    CREATE POLICY "payments_insert" ON public.payments
      FOR INSERT TO authenticated
      WITH CHECK (
        workspace_id IN (
          SELECT workspace_id FROM public.workspace_members 
          WHERE user_id = (SELECT auth.uid())
        )
      );
  END IF;
END $$;
```

---

### Step 2 — Backend FastAPI Updates

#### [MODIFY] [apps/api/src/ai_platform_api/schemas/payment.py](file:///Users/Luis.Rios/Documents/projects/ai-platform/apps/api/src/ai_platform_api/schemas/payment.py)
Añadir campos `currency`, `method` y `client_name` al esquema de respuesta:

```python
class PaymentResponse(BaseModel):
    id: str = Field(description="Payment record UUID")
    workspace_id: str = Field(description="Owner workspace UUID")
    booking_id: str | None = Field(default=None, description="Linked booking UUID")
    amount: float = Field(description="Transaction amount")
    status: str = Field(description="Payment status (completed, pending, failed, refunded)")
    currency: str = Field(default="MXN", description="Currency code (e.g. MXN, USD)")
    method: str | None = Field(default="Card", description="Payment method (Card, Transfer, etc.)")
    client_name: str | None = Field(default=None, description="Joined client name if available")
    created_at: datetime | str | None = None
```

#### [MODIFY] [apps/api/src/ai_platform_api/routers/payments.py](file:///Users/Luis.Rios/Documents/projects/ai-platform/apps/api/src/ai_platform_api/routers/payments.py)
Actualizar la consulta para incluir `currency`, `method` y el join a `bookings(clients(name))`:

```python
@router.get(
    "/",
    response_model=ApiResponse[list[PaymentResponse]],
    summary="List workspace payments",
)
async def list_payments(
    ctx: Annotated[TenantContext, Depends(get_tenant_context)],
) -> ApiResponse[list[PaymentResponse]]:
    """List payment transactions for the authenticated tenant workspace."""
    result = (
        ctx.db.table("payments")
        .select(
            "id, workspace_id, booking_id, amount, status, currency, method, created_at, bookings(clients(name))"
        )
        .eq("workspace_id", ctx.workspace_id)
        .order("created_at", desc=True)
        .execute()
    )

    items: list[PaymentResponse] = []
    for row in result.data or []:
        booking = row.get("bookings")
        client_info = booking.get("clients") if isinstance(booking, dict) else None
        client_name = client_info.get("name") if isinstance(client_info, dict) else None

        items.append(
            PaymentResponse(
                id=str(row["id"]),
                workspace_id=str(row["workspace_id"]),
                booking_id=str(row["booking_id"]) if row.get("booking_id") else None,
                amount=float(row.get("amount", 0.0)),
                status=str(row.get("status", "pending")),
                currency=str(row.get("currency", "MXN")),
                method=row.get("method") or "Card",
                client_name=client_name,
                created_at=row.get("created_at"),
            )
        )

    return ApiResponse(
        data=items,
        meta=ApiMeta(count=len(items), workspace_id=ctx.workspace_id),
    )
```

---

### Step 3 — Frontend API Client & Data Service Migration

#### [NEW] `apps/web/src/shared/api/client.ts`
Cliente server-side para FastAPI con inyección automática del token de sesión Supabase:

```typescript
import "server-only";
import { createClient } from "@/utils/supabase/server";

const API_URL = process.env.API_URL ?? "http://localhost:8000";

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; details?: unknown };
  meta?: { count?: number; workspace_id?: string };
}

async function getAccessToken(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<ApiResponse<T>> {
  const token = await getAccessToken();

  if (!token) {
    return {
      ok: false,
      error: { code: "UNAUTHENTICATED", message: "No active session" },
    };
  }

  const url = `${API_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...options?.headers,
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const body = await res.json().catch(() => null);
    return {
      ok: false,
      error: body?.error ?? {
        code: `HTTP_${res.status}`,
        message: res.statusText,
      },
    };
  }

  return res.json() as Promise<ApiResponse<T>>;
}
```

#### [MODIFY] [apps/web/src/shared/services/data-service.ts](file:///Users/Luis.Rios/Documents/projects/ai-platform/apps/web/src/shared/services/data-service.ts)
Reescritura completa:
1. Eliminar importaciones de `createAdminClient()`, `fetchClientsByWorkspace`, `fetchBookingsByWorkspace`, `fetchAIEventsByWorkspace`.
2. Eliminar importaciones de mock data (`shared/data/payments`, `shared/data/ai-events`).
3. Eliminar `FALLBACK_WORKSPACE_ID`.
4. Implementar `getClientsUncached()`, `getBookingsUncached()`, `getPaymentsUncached()`, `getAIEventsUncached()` llamando a `apiFetch("/clients/")`, `apiFetch("/bookings/")`, `apiFetch("/payments/")`, `apiFetch("/ai-events/")`.
5. Mapear las respuestas del backend a los tipos del dominio (`Booking`, `Client`, `Payment`, `AIEvent`).
6. `getPayments()`, `getTotalRevenue()`, `getPendingRevenue()` son asíncronos y consumen datos reales de FastAPI.

#### [MODIFY] [apps/web/src/app/dashboard/payments/page.tsx](file:///Users/Luis.Rios/Documents/projects/ai-platform/apps/web/src/app/dashboard/payments/page.tsx)
Convertir a Server Component asíncrono y esperar pagos y totales:
```diff
- export default function PaymentsPage() {
-   const payments = getPayments();
-   const totalRevenue = getTotalRevenue();
-   const pendingRevenue = getPendingRevenue();
+ export default async function PaymentsPage() {
+   const [payments, totalRevenue, pendingRevenue] = await Promise.all([
+     getPayments(),
+     getTotalRevenue(),
+     getPendingRevenue(),
+   ]);
```

---

### Step 4 — TopBar Profile Dropdown & Logout

#### 1. Instalar Componente shadcn Dropdown
```bash
cd apps/web && bun add @radix-ui/react-dropdown-menu
```
Crear `apps/web/src/components/ui/dropdown-menu.tsx`.

#### 2. [NEW] `apps/web/src/components/layout/user-menu.tsx`
Client component para el avatar interactivo:
- Trigger con iniciales calculadas.
- Dropdown con:
  - Header con nombre completo (o email como fallback).
  - Item "Profile" → redirige a `/dashboard/settings`.
  - Item "Cerrar sesión" / "Log out" → invoca `supabase.auth.signOut()` y `router.replace("/login")`.

#### 3. [MODIFY] [apps/web/src/components/layout/topbar.tsx](file:///Users/Luis.Rios/Documents/projects/ai-platform/apps/web/src/components/layout/topbar.tsx)
- Convertir en Server Component asíncrono.
- Obtener el usuario actual con `supabase.auth.getUser()`.
- Calcular `displayName`: `user.user_metadata?.full_name` con fallback a `user.email`.
- Renderizar `<UserMenu displayName={displayName} initials={initials} />`.

---

### Step 5 — Deprecations & Cleanup

1. **Eliminar mock data**:
   - `apps/web/src/shared/data/payments.ts`
   - `apps/web/src/shared/data/ai-events.ts`
2. **Eliminar servicios locales SSR obsoletos**:
   - `apps/web/src/app/api/clients/_lib/service.ts`
   - `apps/web/src/app/api/bookings/_lib/service.ts`
   - `apps/web/src/app/api/ai-events/_lib/service.ts`
3. **Actualizar Tests**:
   - `apps/web/src/shared/services/data-service.test.ts` para mockear `apiFetch`.

---

## Verification Plan

### Automated Tests
1. **Frontend Tests**:
   ```bash
   cd apps/web && bun run test
   ```
2. **Typecheck & Build**:
   ```bash
   cd apps/web && bun run build
   ```
3. **Backend Tests**:
   ```bash
   cd apps/api && uv run pytest
   ```

### Manual Verification
1. **Migración DB**: Verificar vía MCP `list_tables` y `execute_sql` que `workspace_members` y las policies existan en Supabase.
2. **FastAPI Endpoints**: Probar llamada a `http://localhost:8000/workspaces/me` y `http://localhost:8000/payments/` con el Bearer token del usuario.
3. **Frontend Dashboard**:
   - Iniciar sesión en `/login`.
   - Verificar en `/dashboard` que los datos cargan vía backend FastAPI y están aislados por tenant.
   - Ir a `/dashboard/payments` y comprobar que muestra los registros reales de Supabase.
4. **TopBar Menu**:
   - Presionar sobre el avatar en el TopBar.
   - Validar que el dropdown se despliega mostrando el nombre o email.
   - Presionar "Cerrar sesión" y validar redirección inmediata a `/login` con cookies limpias.
