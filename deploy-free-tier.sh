#!/bin/bash

echo "🚀 Free Tier Deployment Script for Luxury Resale Platform"
echo "========================================================="

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

echo -e "${BLUE}This script will guide you through deploying to free hosting providers${NC}"
echo ""

# Step 1: GitHub Repository
echo -e "${YELLOW}Step 1: GitHub Repository Setup${NC}"
echo "1. Go to https://github.com/new"
echo "2. Create a new repository named 'luxury-resale-platform'"
echo "3. Make it public (required for free Vercel/Railway)"
echo "4. Don't initialize with README (we have files already)"
echo ""
read -p "Press Enter when you've created the GitHub repository..."

# Step 2: Push to GitHub
echo -e "${YELLOW}Step 2: Pushing Code to GitHub${NC}"
git remote remove origin 2>/dev/null || true
read -p "Enter your GitHub username: " github_username
git remote add origin "https://github.com/$github_username/luxury-resale-platform.git"

echo "Pushing code to GitHub..."
git branch -M main
git push -u origin main

if [ $? -eq 0 ]; then
    echo -e "${GREEN}✅ Code pushed to GitHub successfully${NC}"
else
    echo -e "${RED}❌ Failed to push to GitHub. Please check your credentials.${NC}"
    echo "You may need to:"
    echo "1. Set up a Personal Access Token: https://github.com/settings/tokens"
    echo "2. Use: git remote set-url origin https://TOKEN@github.com/$github_username/luxury-resale-platform.git"
    exit 1
fi

# Step 3: Database Setup (MongoDB Atlas)
echo ""
echo -e "${YELLOW}Step 3: Database Setup (MongoDB Atlas - Free)${NC}"
echo "1. Go to https://cloud.mongodb.com/v2/register"
echo "2. Create a free account"
echo "3. Create a new cluster (free tier M0)"
echo "4. Create a database user"
echo "5. Whitelist 0.0.0.0/0 for IP access (or use Railway's IPs)"
echo "6. Get your connection string"
echo ""
read -p "Enter your MongoDB connection string: " mongodb_url

# Step 4: Railway Deployment
echo ""
echo -e "${YELLOW}Step 4: Railway Backend Deployment${NC}"
echo "1. Go to https://railway.app/login"
echo "2. Sign up/login with GitHub"
echo "3. Click 'New Project'"
echo "4. Select 'Deploy from GitHub repo'"
echo "5. Choose your 'luxury-resale-platform' repository"
echo ""
echo "Deploy these services in this order:"
echo ""

echo -e "${BLUE}4a. Auth Service:${NC}"
echo "   - Root Directory: backend/services/auth-service"
echo "   - Build Command: npm install"
echo "   - Start Command: npm run dev"
echo "   - Environment Variables:"
echo "     NODE_ENV=production"
echo "     PORT=3001"
echo "     DATABASE_URL=postgresql://postgres:password@railway.postgres:5432/luxury_resale"
echo "     JWT_SECRET=$(openssl rand -base64 32)"
echo "     JWT_REFRESH_SECRET=$(openssl rand -base64 32)"
echo ""

echo -e "${BLUE}4b. Scraper Service:${NC}"
echo "   - Root Directory: backend/services/scraper-service"
echo "   - Build Command: npm install"
echo "   - Start Command: npm run dev"
echo "   - Environment Variables:"
echo "     NODE_ENV=production"
echo "     PORT=3004"
echo "     MONGODB_URL=$mongodb_url"
echo "     EBAY_CLIENT_ID=test_client_id"
echo "     EBAY_CLIENT_SECRET=test_client_secret"
echo "     STOCKX_API_KEY=test_api_key"
echo "     AUTO_START_SYNC=true"
echo ""

echo -e "${BLUE}4c. API Gateway:${NC}"
echo "   - Root Directory: backend/api-gateway"
echo "   - Build Command: npm install"
echo "   - Start Command: npm run dev"
echo "   - Environment Variables:"
echo "     NODE_ENV=production"
echo "     PORT=3000"
echo "     AUTH_SERVICE_URL=https://auth-service-url.railway.app"
echo "     SCRAPER_SERVICE_URL=https://scraper-service-url.railway.app"
echo "     ALLOWED_ORIGINS=https://your-frontend.vercel.app"
echo ""

read -p "Press Enter when Railway services are deployed..."

# Step 5: Get Railway URLs
echo ""
read -p "Enter your API Gateway Railway URL (e.g., https://api-gateway-production-xyz.up.railway.app): " api_gateway_url

# Step 6: Vercel Frontend Deployment
echo ""
echo -e "${YELLOW}Step 5: Vercel Frontend Deployment${NC}"
echo "1. Go to https://vercel.com/signup"
echo "2. Sign up/login with GitHub"
echo "3. Click 'New Project'"
echo "4. Import your 'luxury-resale-platform' repository"
echo "5. Configure settings:"
echo "   - Framework Preset: Next.js"
echo "   - Root Directory: frontend"
echo "   - Build Command: npm run build"
echo "   - Output Directory: .next"
echo ""
echo "6. Add Environment Variables:"
echo "   NEXT_PUBLIC_API_URL=$api_gateway_url/api"
echo ""

read -p "Press Enter when Vercel deployment is complete..."

# Step 7: Test Deployment
echo ""
echo -e "${YELLOW}Step 6: Testing Deployment${NC}"
read -p "Enter your Vercel frontend URL: " frontend_url

echo ""
echo -e "${GREEN}🎉 Deployment Complete!${NC}"
echo ""
echo -e "${BLUE}Your Platform URLs:${NC}"
echo "Frontend: $frontend_url"
echo "API Gateway: $api_gateway_url"
echo ""
echo -e "${BLUE}Test Endpoints:${NC}"
echo "Health Check: $api_gateway_url/health"
echo "StockX Search: $api_gateway_url/api/scraper/stockx/search?query=Jordan"
echo ""
echo -e "${BLUE}Next Steps:${NC}"
echo "1. Test the frontend search functionality"
echo "2. Register a user account"
echo "3. Search for products (Jordan, Supreme, Rolex)"
echo "4. Check that mock data is loading"
echo ""
echo -e "${GREEN}Your luxury resale platform is now live! 🚀${NC}"