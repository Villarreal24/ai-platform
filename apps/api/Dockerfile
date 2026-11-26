# syntax=docker/dockerfile:1.7
# Production-ready Dockerfile for the FastAPI backend.
# Defaults to fail-closed production mode (`APP_ENV=production`) for Railway deployment.
# Local development via docker-compose.yml overrides `command:` (`fastapi dev`) and
# explicitly sets `environment: APP_ENV=development` (pass `--build-arg APP_ENV=development`
# when building a standalone local dev image without Compose runtime env overrides).

ARG PYTHON_VERSION=3.14.7

# ─── Stage 1: builder ─────────────────────────────────────
FROM python:${PYTHON_VERSION}-slim-bookworm AS builder

# Install uv from the official image
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /usr/local/bin/

WORKDIR /builder

ENV UV_LINK_MODE=copy \
    UV_COMPILE_BYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1

# Install tini for proper PID 1 / signal handling
RUN apt-get update && \
    apt-get install -y --no-install-recommends tini && \
    rm -rf /var/lib/apt/lists/*

# Copy root manifests (for workspace context) and the full api app.
# We copy the api app entirely here (not just pyproject.toml) so that uv's
# workspace resolution finds apps/api as a directory member.
COPY pyproject.toml uv.lock ./
COPY apps/api ./apps/api

# uv quirk: in a workspace, `uv sync` from the root only syncs the root package
# (which has no deps). To install the api member's deps, we must `cd` into the
# member directory. Setting VIRTUAL_ENV points the install at the workspace-root
# venv path so the runtime stage can COPY it without nesting.
RUN --mount=type=cache,target=/root/.cache/uv \
    cd apps/api && VIRTUAL_ENV=/builder/.venv uv sync --frozen --no-dev

# ─── Stage 2: runtime ──────────────────────────────────────
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime

# Non-root user with stable UID (predictable volume mount ownership across hosts)
RUN groupadd --system --gid 10001 app && \
    useradd --system --uid 10001 --gid 10001 \
        --create-home --home-dir /home/app --shell /bin/bash app && \
    install -d -o app -g app /app

WORKDIR /app

# Copy only what we need from the builder: tini, the venv, and the api source.
COPY --from=builder /usr/bin/tini /usr/bin/tini
COPY --from=builder --chown=app:app /builder/.venv /app/.venv
COPY --from=builder --chown=app:app /builder/apps/api /app/apps/api

ARG APP_ENV=production

ENV PATH="/app/.venv/bin:${PATH}" \
    APP_ENV=${APP_ENV} \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app/apps/api/src:/app/apps/api:/app

USER app

EXPOSE 8000

# Healthcheck hits the dedicated /health/ endpoint.
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/health/', timeout=2).read()"

# Production command. Railway terminates TLS at the edge, so --proxy-headers
# is required for correct request.client / request.url.scheme behind their proxy.
# `--workers 4` enables multi-core utilization within the single container.
# tini ensures proper signal forwarding for graceful shutdown.
#
# We invoke via `python -m fastapi` instead of the `fastapi` CLI directly because
# the venv's bin scripts have shebangs pointing to the BUILDER stage's Python
# path (`/builder/.venv/bin/python`). After the multi-stage COPY, those paths
# are stale and exec fails. `python -m` uses the runtime's Python interpreter
# and finds the installed module correctly.
CMD ["tini", "--", "python", "-m", "fastapi", "run", "apps/api/main.py", \
     "--host", "0.0.0.0", "--port", "8000", \
     "--workers", "4", "--proxy-headers"]
