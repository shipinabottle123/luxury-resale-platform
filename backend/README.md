# Luxury Resale Platform - Backend

## Architecture Overview

This backend uses a microservices architecture with the following components:

- **API Gateway**: Single entry point for all client requests (port 3000)
- **Auth Service**: User authentication and authorization (port 3001)
- **Search Service**: Product search and filtering with Elasticsearch (port 3002)
- **Scraper Service**: Data acquisition from luxury resale platforms (port 3004)

## Quick Start

### Prerequisites
- Node.js 20+
- Docker & Docker Compose
- npm 10+

### Setup

1. **Start infrastructure services:**
```bash
make up
# or
docker-compose up -d
```

2. **Install dependencies:**
```bash
cd backend
npm install
```

3. **Configure environment:**
```bash
cp backend/.env.example backend/.env
# Edit .env with your configuration
```

4. **Run database migrations:**
```bash
cd backend/services/auth-service
npx prisma generate
npx prisma migrate dev
```

5. **Start development servers:**
```bash
cd backend
npm run dev
```

## Services

### API Gateway (Port 3000)
- Routes requests to appropriate microservices
- Handles authentication middleware
- Rate limiting and security headers
- Health checks at `/health`

### Auth Service (Port 3001)
- User registration and login
- JWT token management
- Password reset functionality
- User profile management

### Search Service (Port 3002)
- Full-text search with Elasticsearch
- Product filtering and faceted search
- Search suggestions and autocomplete
- Visual search (planned)

## API Endpoints

### Authentication
- `POST /api/v1/auth/register` - Register new user
- `POST /api/v1/auth/login` - User login
- `POST /api/v1/auth/refresh` - Refresh access token
- `POST /api/v1/auth/logout` - User logout

### Search
- `GET /api/v1/search` - Search listings
- `GET /api/v1/search/suggest` - Get search suggestions
- `POST /api/v1/search/visual` - Visual similarity search

### Listings
- `GET /api/v1/listings/:id` - Get listing details
- `GET /api/v1/listings/:id/similar` - Get similar listings

## Development

### Running Tests
```bash
npm test
```

### Building for Production
```bash
npm run build
```

### Database Access
```bash
# PostgreSQL
make postgres-shell

# MongoDB
make mongo-shell

# Redis
make redis-cli
```

## Technology Stack

- **Runtime**: Node.js with TypeScript
- **Framework**: Express.js
- **Databases**: PostgreSQL (transactional), MongoDB (catalog), Redis (cache)
- **Search**: Elasticsearch
- **ORM**: Prisma
- **Authentication**: JWT with refresh tokens
- **Message Queue**: RabbitMQ
- **Object Storage**: MinIO (local) / S3 (production)

## Environment Variables

See `.env.example` for all required environment variables.

Key variables:
- `NODE_ENV`: development/staging/production
- `JWT_SECRET`: Secret key for JWT signing
- `DATABASE_URL`: PostgreSQL connection string
- `MONGODB_URL`: MongoDB connection string
- `REDIS_URL`: Redis connection string
- `ELASTICSEARCH_URL`: Elasticsearch endpoint

## Project Structure

```
backend/
├── api-gateway/          # API Gateway service
├── services/             # Microservices
│   ├── auth-service/     # Authentication
│   ├── search-service/   # Search & listings
│   └── scraper-service/  # Data acquisition
├── shared/               # Shared code
│   ├── types/           # TypeScript types
│   ├── utils/           # Utilities
│   └── config/          # Configurations
├── workers/             # Background jobs
└── package.json         # Root package with workspaces
```

## Security Considerations

- All passwords hashed with bcrypt
- JWT tokens with short expiry
- Rate limiting on all endpoints
- Input validation with Joi
- SQL injection prevention with Prisma
- XSS protection with Helmet
- CORS configured for specific origins

## Monitoring

- Health checks: `/health` on each service
- Logging with Winston
- Error tracking (Sentry integration planned)
- Metrics collection (Prometheus planned)