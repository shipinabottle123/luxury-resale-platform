# eBay API Integration Guide

## Overview
The scraper service includes a complete eBay API integration using the official eBay Browse API for searching and retrieving luxury items.

## Setup Instructions

### 1. Get eBay Developer Credentials

1. Go to [eBay Developer Program](https://developer.ebay.com/)
2. Sign up for a developer account (free)
3. Create an application:
   - Navigate to "My Account" → "Application Keys"
   - Click "Create Application"
   - Choose "Production" or "Sandbox" environment
   - Select application type: "Buying and Selling"

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and add your eBay credentials:

```bash
# eBay API Configuration
EBAY_CLIENT_ID=your_app_id_here
EBAY_CLIENT_SECRET=your_cert_id_here
EBAY_PRODUCTION=false  # Use 'true' for production
EBAY_SYNC_SCHEDULE="0 */6 * * *"  # Sync every 6 hours
AUTO_START_SYNC=true  # Enable automatic syncing
```

### 3. Install Dependencies

```bash
cd backend/services/scraper-service
npm install
```

### 4. Test Your Configuration

```bash
# Test eBay credentials
curl http://localhost:3003/api/scraper/ebay/test

# Expected response:
# {"success":true,"message":"eBay API credentials are valid"}
```

## API Endpoints

### Search Products
```bash
GET /api/scraper/ebay/search?query=Chanel+bag&minPrice=500&maxPrice=5000

# Query parameters:
# - query: Search term (required)
# - category: eBay category ID
# - minPrice: Minimum price in USD
# - maxPrice: Maximum price in USD
# - condition: Comma-separated conditions (NEW,LIKE_NEW,VERY_GOOD,GOOD)
# - brand: Comma-separated brand names
# - size: Comma-separated sizes
# - color: Comma-separated colors
# - sortBy: price_asc, price_desc, ending_soonest, newly_listed
# - limit: Results per page (max 100)
# - offset: Pagination offset
```

### Get Product Details
```bash
GET /api/scraper/ebay/product/{itemId}

# Returns detailed product information including description
```

### Get Categories
```bash
GET /api/scraper/ebay/categories
GET /api/scraper/ebay/categories?parentId=169291

# Returns fashion-related categories for filtering
```

### Sync Management
```bash
# Start automatic syncing
POST /api/scraper/ebay/sync/start

# Stop syncing
POST /api/scraper/ebay/sync/stop

# Get sync status
GET /api/scraper/ebay/sync/status

# Force immediate sync
POST /api/scraper/ebay/sync/force

# Update sync configuration
PUT /api/scraper/ebay/sync/config
{
  "enabled": true,
  "schedule": "0 */4 * * *",
  "searchQueries": [
    {
      "query": "luxury handbag",
      "category": "169291",
      "brands": ["Chanel", "Louis Vuitton"],
      "minPrice": 100,
      "maxPrice": 50000
    }
  ]
}
```

## Default Sync Configuration

The system automatically syncs the following luxury categories:

1. **Handbags & Purses**
   - Brands: Chanel, Louis Vuitton, Hermès, Gucci, Prada, Dior
   - Category: 169291 (Women's Bags & Handbags)
   - Price Range: $100 - $50,000

2. **Designer Shoes**
   - Brands: Christian Louboutin, Jimmy Choo, Manolo Blahnik, Balenciaga
   - Category: 3034 (Women's Shoes)
   - Price Range: $50 - $5,000

3. **Luxury Watches**
   - Brands: Rolex, Omega, Cartier, Patek Philippe, Audemars Piguet
   - Category: 31387 (Wristwatches)
   - Price Range: $500 - $100,000

## Data Schema

Products are mapped to our internal schema:

```typescript
{
  id: "ebay_123456789",
  platform: "ebay",
  externalId: "123456789",
  title: "Chanel Classic Flap Bag",
  brand: "Chanel",
  description: "...",
  price: 5500.00,
  currency: "USD",
  originalPrice: 6000.00,
  discount: 8,
  condition: "excellent",
  size: "Medium",
  color: "Black",
  material: "Lambskin",
  category: ["Fashion", "Bags", "Shoulder Bags"],
  images: ["https://..."],
  url: "https://www.ebay.com/itm/...",
  seller: {
    name: "luxury_seller",
    rating: 99.8,
    reviewCount: 1250
  },
  shipping: {
    price: 0,
    estimatedDays: 3
  },
  metadata: {
    listingType: "fixed_price",
    endDate: "2024-12-31T23:59:59Z",
    bidCount: 0,
    watchers: 25
  },
  scrapedAt: "2024-01-15T10:30:00Z",
  lastUpdated: "2024-01-15T10:30:00Z"
}
```

## Testing

Run the test suite:

```bash
npm test -- ebay.test.ts
```

## Rate Limits

eBay API rate limits:
- Browse API: 5,000 calls per day
- 5 requests per second
- The integration automatically handles rate limiting

## Troubleshooting

### Invalid Credentials Error
- Verify your App ID and Cert ID are correct
- Check if you're using sandbox vs production credentials
- Ensure your app has the required scopes

### No Results Returned
- Check if the category ID is valid
- Verify price range is reasonable
- Try broader search terms

### Rate Limit Errors
- The sync manager automatically handles rate limiting
- Reduce `RATE_LIMIT_REQUESTS_PER_SECOND` if needed

## Monitoring

The integration provides detailed logging:
- Successful syncs logged to console
- Failed requests logged with error details
- Sync statistics available via `/api/scraper/ebay/sync/status`

## Legal Compliance

This integration uses only official eBay APIs and complies with:
- eBay API Terms of Use
- eBay Developer Agreement
- All data is obtained through authorized API calls
- No web scraping of eBay website

## Next Steps

1. **Production Setup**:
   - Get production API credentials
   - Set `EBAY_PRODUCTION=true`
   - Configure webhook endpoints for real-time updates

2. **Advanced Features**:
   - Implement eBay notification API for real-time updates
   - Add support for making offers
   - Integrate eBay Analytics API for market insights

3. **Performance Optimization**:
   - Implement Redis caching for frequent searches
   - Use Elasticsearch aggregations for faceted search
   - Set up CDN for image caching

## Support

For eBay API issues:
- [eBay Developer Forums](https://community.ebay.com/t5/Developer-Groups/ct-p/developergroup)
- [eBay API Documentation](https://developer.ebay.com/docs)

For integration issues:
- Check logs in `/logs/scraper-service.log`
- Review error responses from API endpoints
- Verify environment variables are set correctly