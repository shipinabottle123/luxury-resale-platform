# Makefile for Luxury Resale Platform

.PHONY: help install dev up down clean test build deploy

help: ## Show this help message
	@echo 'Usage: make [target]'
	@echo ''
	@echo 'Available targets:'
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-15s %s\n", $$1, $$2}'

install: ## Install all dependencies
	cd backend && npm install
	@echo "Dependencies installed"

dev: ## Start development environment with Docker
	docker-compose up -d
	@echo "Waiting for services to be healthy..."
	@sleep 15
	@echo "Initializing LocalStack resources..."
	@docker exec luxury_localstack sh -c "cd /etc/localstack/init/ready.d && sh 01-init-aws-resources.sh" || true
	cd backend && npm run dev

up: ## Start Docker services
	docker-compose up -d
	@echo "Docker services started"

down: ## Stop Docker services
	docker-compose down
	@echo "Docker services stopped"

clean: ## Clean up Docker volumes and node_modules
	docker-compose down -v
	find . -name "node_modules" -type d -prune -exec rm -rf {} +
	find . -name "dist" -type d -prune -exec rm -rf {} +
	@echo "Cleanup complete"

test: ## Run tests
	cd backend && npm test

build: ## Build all services
	cd backend && npm run build

logs: ## Show Docker logs
	docker-compose logs -f

ps: ## Show Docker container status
	docker-compose ps

db-migrate: ## Run database migrations
	cd backend/services/auth-service && npx prisma migrate dev

db-seed: ## Seed database with sample data
	cd backend/services/auth-service && npx prisma db seed

restart: down up ## Restart all services

backend-shell: ## Open shell in backend container
	docker exec -it luxury_backend sh

postgres-shell: ## Open PostgreSQL shell
	docker exec -it luxury_postgres psql -U luxury_user -d luxury_resale

mongo-shell: ## Open MongoDB shell
	docker exec -it luxury_mongodb mongosh -u admin -p admin_pass

redis-cli: ## Open Redis CLI
	docker exec -it luxury_redis redis-cli