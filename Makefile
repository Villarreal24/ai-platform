.PHONY: help setup build rebuild up run down logs logs-api logs-web \
        test test-web test-e2e test-api lint codegen clean \
        install-hooks review-4r

.DEFAULT_GOAL := help

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

setup: build install-hooks ## First-time setup (build Docker images, install 4R pre-push hook)

install-hooks: ## Install the 4R pre-push git hook
	./scripts/install-hooks.sh

review-4r: ## Run the 4R code review against the current branch (manual trigger)
	./scripts/build-gga-rules.sh all
	./scripts/4r-prepush.sh

build: ## Build Docker images
	docker compose build

rebuild: ## Rebuild from scratch (no cache)
	docker compose build --no-cache

up: ## Start all services (FE :3000, BE :8000)
	docker compose up -d
	@echo ""
	@echo "Frontend: http://localhost:3000"
	@echo "Backend:  http://localhost:8000/docs"

run: up ## Alias for up

down: ## Stop all services
	docker compose down

logs: ## Tail logs from all services
	docker compose logs -f

logs-api: ## Tail backend logs
	docker compose logs -f api

logs-web: ## Tail frontend logs
	docker compose logs -f web

test-web: ## Run frontend unit tests
	docker compose run --rm web bun --cwd apps/web test

test-e2e: ## Run frontend e2e tests
	# Playwright starts its own Next.js dev server inside the test container
	# (via the `webServer` block in playwright.config.ts), then navigates to
	# localhost:3000 inside that container. No service-ports or baseURL
	# override needed. The dev server in the test container is independent
	# of any running web service.
	docker compose run --rm web bun --cwd apps/web test:e2e

test-api: ## Run backend tests with 90%+ coverage enforcement
	cd apps/api && uv run pytest --cov

test: test-web test-api test-e2e ## Run all available tests

lint: ## Lint frontend (ESLint) and backend (Ruff)
	cd apps/web && bun run lint
	cd apps/api && uv run ruff check src/ tests/ main.py

codegen: ## Regenerate FE types from BE OpenAPI
	docker compose exec web bun run generate:api-types

clean: ## Stop services, remove containers, volumes, artifacts
	docker compose down -v --remove-orphans
	rm -rf apps/web/.next apps/web/coverage apps/web/test-results apps/web/playwright-report
