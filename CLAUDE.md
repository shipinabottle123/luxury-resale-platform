# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Repository Overview

Luxury Resale Aggregation Platform - A web-based platform that aggregates listings from 9+ luxury resale websites with smart agents, advanced search tools, and personalized shopping experiences. The project uses a microservices architecture with Node.js/TypeScript backend and is designed for scalability and legal compliance.

## Architecture

### Backend Services (Node.js/TypeScript)
The platform uses a microservices pattern with the following structure:
- **API Gateway** (`/backend/api-gateway/`) - Kong/Express gateway handling routing, rate limiting, auth
- **Auth Service** (`/backend/services/auth-service/`) - Authentication/authorization using Prisma + PostgreSQL
- **Search Service** (`/backend/services/search-service/`) - Elasticsearch-powered search with caching
- **Scraper Service** (`/backend/services/scraper-service/`) - Legal compliance and data acquisition orchestration
- **Payment Service** (`/backend/services/payment-service/`) - Payment processing
- **Notification Service** (`/backend/services/notification-service/`) - Alert and notification management

### Subagent System
- **Meta-Agent Creator** (`meta-agent.py`) - Tool for generating specialized AI agents
- Planned agents include: Shopping, Legal Compliance, Image Search, Recommendation, Price Analytics, UX Styling
- Each agent gets its own directory under `/Users/lilyeribes/AI Projects/` with configuration and implementation

### Infrastructure
- **Docker Compose** for local development (PostgreSQL, MongoDB, Redis, Elasticsearch, RabbitMQ, LocalStack)
- **Database**: PostgreSQL (transactional), MongoDB (catalog), Redis (cache), Elasticsearch (search)
- **Event Streaming**: RabbitMQ/Kafka for async communication
- **Testing**: Jest for unit and integration tests

## Commands

### Development
```bash
# Install dependencies (uses npm workspaces)
make install

# Start full development environment
make dev

# Start/stop Docker services only
make up
make down

# View logs
make logs

# Clean up Docker volumes and node_modules
make clean
```

### Testing
```bash
# Run all tests
make test

# Run tests with watch mode
cd backend && npm run test:watch

# Run tests with coverage
cd backend && npm run test:coverage

# Run unit tests only
cd backend && npm run test:unit

# Run integration tests only
cd backend && npm run test:integration
```

### Code Quality
```bash
# Run linter
cd backend && npm run lint

# Format code
cd backend && npm run format
```

### Database Operations
```bash
# Run Prisma migrations
make db-migrate

# Seed database
make db-seed

# Access database shells
make postgres-shell
make mongo-shell
make redis-cli
```

### Build
```bash
# Build all services
make build
```

### Creating New Subagents
```python
python3 meta-agent.py
# Modify main() function to create different agent types
```

## Target Platforms for Scraping

The platform aggregates from these luxury resale sites:
- Vestiaire Collective, The RealReal, Fashionphile, Rebag
- StockX (has API), Poshmark, eBay (has API), ThredUp, What Goes Around NYC

**Legal Compliance**: Always check robots.txt, respect rate limits, use official APIs when available.

## Development Workflow

### Code Standards
- TypeScript with strict mode enabled
- ESLint + Prettier for formatting (configured)
- Workspaces structure for monorepo management
- Node.js 20+ and npm 10+ required
- Husky pre-commit hooks configured

### Service Development
Each microservice follows this structure:
```
/service-name/
  /src/
    index.ts         # Service entry point
    config.ts        # Configuration
    /routes/         # Express routes
    /middleware/     # Express middleware
    /utils/          # Utilities
  /tests/           # Test files
  package.json      # Service dependencies
  tsconfig.json     # TypeScript config
```

### Running Individual Services
```bash
# Run specific service in development
npm run dev:gateway      # API Gateway
npm run dev:auth        # Auth Service
npm run dev:search      # Search Service
npm run dev:payment     # Payment Service
npm run dev:notification # Notification Service
```

## Key Implementation Notes

### Search Service Architecture
- Elasticsearch mapping defined in BUILD_PLAN.txt:208-230
- Supports fuzzy matching, faceted search, autocomplete
- Dense vector embeddings for similarity search
- Redis caching layer for performance

### Authentication Flow
- JWT-based authentication with refresh tokens
- Prisma ORM with PostgreSQL
- Database schema in `/backend/services/auth-service/prisma/schema.prisma`
- MFA support with TOTP
- Session management with configurable expiry

### Scraping Strategy
- Never store copyrighted images (hot-link only)
- Implement rate limiting and user-agent rotation
- Use official APIs for eBay and StockX
- Compliance monitoring via Legal Compliance Agent
- Respect robots.txt and terms of service

## Current State

The project is in early development:
- Backend infrastructure is scaffolded with basic services
- Database migrations are set up for auth service
- Docker Compose environment is configured
- Frontend is not yet implemented
- Most agent implementations are pending

## Common Development Tasks

### Adding a New Backend Service
1. Create directory under `/backend/services/`
2. Add workspace to `/backend/package.json` workspaces array
3. Follow existing service structure (see auth-service)
4. Update docker-compose.yml if needed
5. Add to Makefile dev command
6. Add to backend package.json dev script

### Implementing a New Agent
1. Use `meta-agent.py` to generate boilerplate
2. Define capabilities in config JSON
3. Implement primary function logic
4. Add integration points with other agents
5. Document workflow steps in generated README

### Setting Up Elasticsearch Mapping
Refer to BUILD_PLAN.txt lines 208-230 for the complete listing schema including fields for title, brand, price, condition, embeddings, etc.

## Important Files

- `BUILD_PLAN.txt` - Comprehensive 900+ line technical roadmap with detailed implementation phases
- `docker-compose.yml` - Local development environment configuration
- `Makefile` - Development commands and shortcuts
- `/backend/package.json` - Workspace configuration for monorepo
- `/backend/services/auth-service/prisma/schema.prisma` - Database schema for user management