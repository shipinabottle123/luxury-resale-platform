#!/bin/bash

# Test OAuth Implementation
echo "Testing Google OAuth Implementation"
echo "===================================="

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Service URL
BASE_URL="http://localhost:3001"

# Check if service is running
echo -n "Checking if auth service is running... "
if curl -s "$BASE_URL/health" > /dev/null 2>&1; then
    echo -e "${GREEN}✓${NC}"
else
    echo -e "${RED}✗${NC}"
    echo "Please start the auth service first: npm run dev:auth"
    exit 1
fi

# Test OAuth initiation
echo -n "Testing OAuth initiation endpoint... "
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/auth/oauth/google")
if [ "$RESPONSE" = "302" ]; then
    echo -e "${GREEN}✓${NC} (Redirects to Google)"
else
    echo -e "${RED}✗${NC} (Expected 302, got $RESPONSE)"
fi

# Test OAuth status endpoint (requires JWT)
echo -n "Testing OAuth status endpoint... "
# This will fail without a valid JWT, which is expected
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL/auth/oauth/status")
if [ "$RESPONSE" = "401" ]; then
    echo -e "${GREEN}✓${NC} (Requires authentication)"
else
    echo -e "${RED}✗${NC} (Expected 401, got $RESPONSE)"
fi

echo ""
echo "OAuth Setup Instructions:"
echo "========================="
echo "1. Create Google OAuth credentials at: https://console.cloud.google.com/"
echo "2. Add credentials to .env file:"
echo "   GOOGLE_CLIENT_ID=your-client-id"
echo "   GOOGLE_CLIENT_SECRET=your-client-secret"
echo "   GOOGLE_CALLBACK_URL=$BASE_URL/auth/oauth/google/callback"
echo ""
echo "3. Test OAuth flow:"
echo "   Open browser to: $BASE_URL/auth/oauth/google"
echo ""
echo "4. For frontend integration:"
echo "   - Success callback: /auth/success?token=<token>&refreshToken=<refresh>"
echo "   - Error callback: /auth/error?message=<error>&provider=google"