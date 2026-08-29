# syntax=docker/dockerfile:1.7
# Production-ready Dockerfile for the FastAPI backend.
# Used by Railway for production deployment and by docker compose for local dev
# (with `command:` override in docker-compose.yml using `fastapi dev`).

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

# Copy manifests first for layer caching.
# The root pyproject.toml + uv.lock are needed for workspace resolution.
# apps/api/pyproject.toml is the actual project manifest.
COPY pyproject.toml uv.lock ./
COPY apps/api/pyproject.toml ./apps/api/pyproject.toml
COPY apps/api/README.md ./apps/api/README.md

# Resolve third-party dependencies without installing the local project.
# `--no-install-project` lets us copy source separately in the next step.
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# Now copy the api source and install the local project into the venv.
COPY apps/api ./apps/api
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev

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

ENV PATH="/app/.venv/bin:${PATH}" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONPATH=/app

USER app

EXPOSE 8000

# Healthcheck hits the Swagger UI endpoint. FastAPI auto-exposes /docs and /openapi.json.
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/docs', timeout=2).read()"

# Production command. Railway terminates TLS at the edge, so --proxy-headers
# is required for correct request.client / request.url.scheme behind their proxy.
# `--workers 4` enables multi-core utilization within the single container.
# tini ensures proper signal forwarding for graceful shutdown.
CMD ["tini", "--", "fastapi", "run", "apps/api/main.py", \
     "--host", "0.0.0.0", "--port", "8000", \
     "--workers", "4", "--proxy-headers"]
