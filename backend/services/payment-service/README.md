# Payment Service API

A comprehensive payment processing service supporting Stripe and PayPal integrations.

## Features

- ✅ Payment processing (sync/async)
- ✅ Refund management
- ✅ Payment method management
- ✅ Subscription handling
- ✅ Transaction history
- ✅ Webhook processing
- ✅ Worker integration for async processing

## API Endpoints

### Health Check
- `GET /health` - Basic health check
- `GET /health/detailed` - Detailed health with dependency checks

### Payments
- `POST /api/payments` - Process a payment
- `POST /api/payments/refund` - Process a refund
- `GET /api/payments/:transactionId` - Get transaction details
- `GET /api/payments/customer/:customerId` - Get customer transactions
- `POST /api/payments/calculate-fee` - Calculate processing fees

### Payment Methods
- `GET /api/payment-methods` - Get user's payment methods
- `POST /api/payment-methods` - Add new payment method
- `DELETE /api/payment-methods/:id` - Delete payment method
- `PUT /api/payment-methods/:id/default` - Set as default

### Subscriptions
- `GET /api/subscriptions/plans` - Get available plans
- `POST /api/subscriptions` - Create subscription
- `GET /api/subscriptions/:id` - Get subscription details
- `PUT /api/subscriptions/:id/cancel` - Cancel subscription
- `PUT /api/subscriptions/:id/reactivate` - Reactivate subscription

### Transactions
- `GET /api/transactions` - Get transaction history
- `GET /api/transactions/stats` - Get transaction statistics
- `POST /api/transactions/export` - Export transactions (CSV/JSON)
- `GET /api/transactions/admin/summary` - Admin summary (admin only)

### Webhooks
- `POST /webhooks/stripe` - Stripe webhook endpoint
- `POST /webhooks/paypal` - PayPal webhook endpoint

## Setup

### Environment Variables

```env
# Server
PORT=3004
NODE_ENV=development

# Database
DATABASE_URL=postgresql://user:pass@localhost:5432/payment_db

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# RabbitMQ
RABBITMQ_URL=amqp://localhost

# Stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# PayPal
PAYPAL_CLIENT_ID=...
PAYPAL_CLIENT_SECRET=...
PAYPAL_MODE=sandbox

# JWT
JWT_SECRET=your-secret-key
```

### Installation

```bash
npm install
npm run prisma:generate
npm run prisma:migrate
```

### Running

```bash
# Development
npm run dev

# Production
npm run build
npm start
```

## Integration with Workers

The service integrates with the existing worker infrastructure for:
- Async payment processing
- Notification queuing
- Reconciliation jobs

## Security

- JWT authentication required for most endpoints
- Rate limiting on all endpoints
- Webhook signature verification
- Input validation with Zod
- SQL injection prevention via Prisma

## Testing

```bash
npm test
npm run test:coverage
```

## Architecture

The service follows a clean architecture pattern:
- Routes handle HTTP requests
- Services contain business logic
- Workers handle async processing
- Middleware handles cross-cutting concerns

## Performance

- Redis caching for payment methods
- Connection pooling for database
- Async processing for heavy operations
- Circuit breaker pattern for external services