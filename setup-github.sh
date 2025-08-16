#!/bin/bash

echo "🚀 GitHub Repository Setup for Luxury Resale Platform"
echo "======================================================"

# Colors
GREEN='\033[0;32m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
NC='\033[0m'

echo -e "${BLUE}Setting up GitHub repository for shipinabottle123...${NC}"
echo ""

# Remove existing origin if any
echo "Removing any existing git remote..."
git remote remove origin 2>/dev/null || true

# Add the new origin
echo "Adding GitHub repository as origin..."
git remote add origin https://github.com/shipinabottle123/luxury-resale-platform.git

# Check if repository exists by trying to fetch
echo "Checking if GitHub repository exists..."
if git ls-remote origin &> /dev/null; then
    echo -e "${GREEN}✅ Repository found on GitHub${NC}"
else
    echo -e "${YELLOW}⚠️  Repository not found. Please create it first:${NC}"
    echo "1. Go to: https://github.com/new"
    echo "2. Repository name: luxury-resale-platform"
    echo "3. Make it PUBLIC (required for free deployments)"
    echo "4. Don't initialize with README/gitignore"
    echo "5. Click 'Create repository'"
    echo ""
    read -p "Press Enter after creating the repository..."
fi

# Push to GitHub
echo "Pushing code to GitHub..."
git branch -M main

if git push -u origin main; then
    echo -e "${GREEN}✅ Code successfully pushed to GitHub!${NC}"
    echo ""
    echo -e "${BLUE}Your repository is now available at:${NC}"
    echo "https://github.com/shipinabottle123/luxury-resale-platform"
    echo ""
    echo -e "${BLUE}Next steps:${NC}"
    echo "1. Deploy backend to Railway: https://railway.app"
    echo "2. Deploy frontend to Vercel: https://vercel.com"
    echo "3. Or run automated deployment: ./deploy-free-tier.sh"
    echo ""
    echo -e "${GREEN}Ready for 10-minute live deployment! 🚀${NC}"
else
    echo -e "${YELLOW}❌ Push failed. You may need to authenticate.${NC}"
    echo ""
    echo "Try one of these solutions:"
    echo ""
    echo "Option 1: GitHub CLI (recommended)"
    echo "  brew install gh"
    echo "  gh auth login"
    echo "  git push -u origin main"
    echo ""
    echo "Option 2: Personal Access Token"
    echo "  1. Go to: https://github.com/settings/tokens"
    echo "  2. Generate new token with 'repo' scope"
    echo "  3. git remote set-url origin https://TOKEN@github.com/shipinabottle123/luxury-resale-platform.git"
    echo "  4. git push -u origin main"
    echo ""
    echo "Option 3: SSH (if set up)"
    echo "  git remote set-url origin git@github.com:shipinabottle123/luxury-resale-platform.git"
    echo "  git push -u origin main"
fi