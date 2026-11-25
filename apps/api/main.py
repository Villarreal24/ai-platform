"""FastAPI application entrypoint for ai-platform backend API."""

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse, Response

from ai_platform_api.config import settings
from ai_platform_api.errors import register_error_handlers
from ai_platform_api.routers import (
    admin,
    ai_events,
    bookings,
    clients,
    health,
    integrations,
    payments,
    products,
    services,
    webhooks,
    workspaces,
)

app = FastAPI(
    title="ai-platform API",
    description="Multi-tenant backend API for ai-platform business automation",
    version="0.1.0",
    docs_url="/docs" if settings.app_env != "production" else None,
    redoc_url=None,
    openapi_url="/openapi.json",
)

# CORS middleware — always use explicit origins, methods, and headers with allow_credentials=True
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.get_cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "Idempotency-Key",
        "X-Request-Id",
        "X-Webhook-Secret",
    ],
)

# Register uniform error envelope handlers
register_error_handlers(app)


@app.get("/", include_in_schema=False)
async def root() -> Response:
    """Identify the service when interactive API documentation is disabled."""
    if settings.app_env == "production":
        return JSONResponse({"service": "ai-platform-api"})
    return RedirectResponse(url="/docs")


# Mount Tier 0 routers (public / health)
app.include_router(health.router)

# Mount Tier 1 routers (tenant / RLS enforced)
app.include_router(workspaces.router)
app.include_router(services.router)
app.include_router(products.router)
app.include_router(bookings.router)
app.include_router(clients.router)
app.include_router(ai_events.router)
app.include_router(payments.router)
app.include_router(integrations.router)

# Mount Tier 2 routers (system / HMAC)
app.include_router(webhooks.router)

# Mount Tier 3 routers (admin / triple-gated)
app.include_router(admin.router)
