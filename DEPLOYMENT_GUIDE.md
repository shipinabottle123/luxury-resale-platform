# MVP Deployment Guide

## Quick Start - Free Hosting

### 1. Frontend Deployment (Vercel)

**Prerequisites:**
- GitHub account
- Vercel account (free tier)

**Steps:**
1. Push repository to GitHub
2. Connect Vercel to your GitHub repository
3. Configure build settings:
   - Build Command: `cd frontend && npm run build`
   - Output Directory: `frontend/.next`
   - Root Directory: `/`

**Environment Variables on Vercel:**
```
NEXT_PUBLIC_API_URL=https://your-backend-url.com/api
```

### 2. Backend Services Deployment (Railway/Render)

**Option A: Railway (Recommended)**
```bash
# Install Railway CLI
npm install -g @railway/cli

# Login and initialize
railway login
railway init

# Deploy each service
cd backend/services/scraper-service
railway up

cd ../auth-service  
railway up

cd ../../api-gateway
railway up
```

**Option B: Render.com**
1. Create account on Render.com
2. Connect GitHub repository
3. Use the `render.yaml` blueprint for auto-deployment

### 3. Database Setup (Free Tiers)

**PostgreSQL:**
- Railway PostgreSQL (free tier)
- Supabase (free tier)
- ElephantSQL (free tier)

**MongoDB:**
- MongoDB Atlas (free tier - 512MB)

**Redis:**
- Railway Redis (free tier)
- Upstash (free tier)

**Elasticsearch:**
- Bonsai (free tier - limited)
- For MVP: Use simple MongoDB search instead

## Environment Variables Setup

### Backend Services

**Scraper Service:**
```env
NODE_ENV=production
PORT=3004
MONGODB_URL=mongodb+srv://user:pass@cluster.mongodb.net/luxury_resale
EBAY_CLIENT_ID=your_ebay_client_id
EBAY_CLIENT_SECRET=your_ebay_client_secret
STOCKX_API_KEY=test_key
AUTO_START_SYNC=true
```

**Auth Service:**
```env
NODE_ENV=production
PORT=3001
DATABASE_URL=postgresql://user:pass@host:5432/luxury_resale
JWT_SECRET=your_very_secure_jwt_secret_here
JWT_REFRESH_SECRET=your_very_secure_refresh_secret_here
```

**API Gateway:**
```env
NODE_ENV=production
PORT=3000
AUTH_SERVICE_URL=https://auth-service-url.railway.app
SCRAPER_SERVICE_URL=https://scraper-service-url.railway.app
ALLOWED_ORIGINS=https://your-frontend.vercel.app
```

## Simplified MVP Deployment (No External Dependencies)

For the fastest MVP deployment without external APIs:

### 1. Use Mock Data Only
```env
# Scraper Service
STOCKX_API_KEY=test_key  # Uses mock data
EBAY_CLIENT_ID=test      # Uses mock data
```

### 2. Use SQLite for Development
```env
# Auth Service  
DATABASE_URL=file:./dev.db
```

### 3. Skip Elasticsearch
Remove Elasticsearch dependency and use MongoDB text search

## Testing Deployment

**Health Checks:**
```bash
# Check API Gateway
curl https://your-gateway.railway.app/health

# Check individual services
curl https://scraper-service.railway.app/health
curl https://auth-service.railway.app/health

# Test StockX integration with mock data
curl "https://scraper-service.railway.app/api/scraper/stockx/search?query=Jordan"
```

## Deployment Checklist

### Pre-Deployment
- [ ] All environment variables configured
- [ ] Database migrations run
- [ ] Build commands tested locally
- [ ] CORS origins configured correctly

### Frontend (Vercel)
- [ ] Repository connected to Vercel
- [ ] Build succeeds
- [ ] API URL environment variable set
- [ ] Custom domain configured (optional)

### Backend (Railway)
- [ ] All services deployed
- [ ] Health checks passing
- [ ] Database connections working
- [ ] Inter-service communication working

### Post-Deployment
- [ ] End-to-end testing
- [ ] Search functionality working
- [ ] Mock data loading correctly
- [ ] Frontend-backend integration working

## Cost Estimate (Free Tier)

**Monthly Costs:**
- Vercel: $0 (hobby plan)
- Railway: $0 (first 512 hours free)
- MongoDB Atlas: $0 (512MB free tier)
- Domain (optional): $12-15/year

**Total: $0/month for MVP testing**

## Production Scaling

When ready for production traffic:

### Paid Hosting Options
- Railway Pro: $20/month per service
- Render: $7-25/month per service
- AWS/Google Cloud: $50-200/month
- Dedicated domain: $15/year

### Performance Monitoring
- Add Sentry for error tracking
- Use Railway/Render built-in metrics
- Set up Uptime monitoring

## Troubleshooting

**Common Issues:**

1. **Build Failures**
   - Check Node.js version (use 18 or 20)
   - Verify all dependencies in package.json
   - Check for missing environment variables

2. **CORS Errors**
   - Add frontend domain to ALLOWED_ORIGINS
   - Check API URL in frontend environment

3. **Database Connection Issues**
   - Verify connection strings
   - Check firewall/network access
   - Test connections from local environment first

4. **Service Communication**
   - Use internal service URLs on Railway
   - Check service names and ports
   - Verify health endpoints

## Next Steps

After MVP deployment:
1. Set up custom domain
2. Configure SSL certificates
3. Set up monitoring and logging
4. Implement CI/CD pipeline
5. Add real API integrations (eBay, StockX)
6. Scale to production-grade infrastructure