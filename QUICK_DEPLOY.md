# Quick Deploy - Live Demo in 10 Minutes

## Option 1: One-Click Demo (Recommended)

### Step 1: Copy Deployment Script
Run this in your terminal:

```bash
cd /Users/lilyeribes/AI\ Projects/Treasure\ Hunt\ Attempt\ 2
./deploy-free-tier.sh
```

### Step 2: GitHub Setup (2 minutes)
1. Go to https://github.com/new
2. Repository name: `luxury-resale-platform`
3. Make it **Public** (required for free tiers)
4. Click "Create repository"
5. Follow script prompts

### Step 3: Railway Deployment (5 minutes)
1. Go to https://railway.app
2. Login with GitHub
3. "New Project" → "Deploy from GitHub repo"
4. Select your repository

**Deploy 3 services in order:**

**Service 1: Scraper Service**
- Root Directory: `backend/services/scraper-service`
- Will auto-detect Node.js and use `railway.json`

**Service 2: Auth Service**  
- Root Directory: `backend/services/auth-service`
- Add PostgreSQL database (Railway will provide free tier)

**Service 3: API Gateway**
- Root Directory: `backend/api-gateway`
- Link to other services via environment variables

### Step 4: Vercel Frontend (2 minutes)
1. Go to https://vercel.com
2. "New Project" → Import from GitHub
3. Root Directory: `frontend`
4. Set environment variable: `NEXT_PUBLIC_API_URL=https://your-railway-gateway.up.railway.app/api`

### Step 5: Test Your Live Platform (1 minute)
Visit your Vercel URL and test:
- Search for "Jordan" - should show Air Jordan 1
- Search for "Supreme" - should show Supreme Box Logo Hoodie
- Search for "Rolex" - should show Rolex Submariner

---

## Option 2: Local Demo (2 minutes)

If you want to demo locally first:

```bash
# Terminal 1: Start scraper service
cd backend/services/scraper-service
npm run dev

# Terminal 2: Start API Gateway
cd backend/api-gateway  
npm run dev

# Terminal 3: Start frontend
cd frontend
npm run dev
```

**Test URLs:**
- Frontend: http://localhost:3001
- StockX API: http://localhost:3000/api/scraper/stockx/search?query=Jordan
- Health Check: http://localhost:3000/health

---

## Expected Results

### Working Features ✅
- Product search with mock data
- StockX integration (3 products: Jordan, Supreme, Rolex)
- Responsive design
- API Gateway routing
- Health monitoring

### Demo Data Available ✅
- **Air Jordan 1 Retro High OG Chicago** - $450
- **Supreme Box Logo Hoodie Black** - $850  
- **Rolex Submariner Date 41mm** - $14,500

### What Users Can Do ✅
1. Search for luxury products
2. View product details
3. See real-time pricing (mock data)
4. Browse categories
5. Responsive mobile experience

---

## Deployment URLs

After deployment, you'll have:

**Frontend**: `https://luxury-resale-platform.vercel.app`
**API**: `https://api-gateway-production-xyz.up.railway.app`
**Database**: Included in Railway PostgreSQL free tier

---

## Free Tier Limits

- **Vercel**: Unlimited static sites, 100GB bandwidth
- **Railway**: 512 hours/month, 1GB RAM, 1GB storage
- **MongoDB Atlas**: 512MB storage (if used)

**Cost: $0/month** for MVP testing and demos

---

## Troubleshooting

**Build Fails?**
- Check Node.js version (use 18 or 20)
- Verify package.json exists in root directories

**API Not Connecting?**
- Update CORS origins in API Gateway
- Check environment variable URLs

**Database Issues?**
- Use Railway's PostgreSQL addon
- Check connection strings

---

## Production Ready?

This deployment is **production-ready** for:
- ✅ MVP demos and user testing
- ✅ Investor presentations  
- ✅ Early customer validation
- ✅ Technical proof-of-concept

**Scale when ready**: Upgrade to paid tiers for unlimited usage.

---

## Support

If deployment fails, check:
1. Repository is public on GitHub
2. All environment variables are set
3. Services are in correct directories
4. Railway/Vercel build logs for errors

**Ready to deploy? Run `./deploy-free-tier.sh` now!** 🚀