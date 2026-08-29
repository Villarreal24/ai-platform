.PHONY: help setup build rebuild up run down logs logs-api logs-web \
        test test-web test-e2e test-api lint codegen clean

.DEFAULT_GOAL := help

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

setup: build ## First-time setup (build Docker images)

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
	docker compose run --rm web bun run test

test-e2e: ## Run frontend e2e tests
	docker compose run --rm --service-ports web bun run test:e2e

test-api: ## Run backend tests (placeholder)
	@echo "No BE tests yet — add them under apps/api/tests/ when ready."

test: test-web test-e2e ## Run all available tests

lint: ## Lint the frontend
	docker compose run --rm web bun run lint

codegen: ## Regenerate FE types from BE OpenAPI
	docker compose exec web bun run generate:api-types

clean: ## Stop services, remove containers, volumes, artifacts
	docker compose down -v --remove-orphans
	rm -rf apps/web/.next apps/web/coverage apps/web/test-results apps/web/playwright-report
