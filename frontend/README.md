# Luxury Resale Frontend

A Next.js 14 application for browsing and searching luxury items across multiple resale platforms.

## ✅ Features Implemented

### Authentication
- Login page with form validation
- Registration page with password confirmation
- JWT token management with cookies
- Persistent auth state with Zustand
- Protected routes

### Search & Discovery
- Advanced search with real-time suggestions
- Multi-faceted filtering (brand, price, condition, size, color, platform)
- Product grid with lazy loading
- Sort options (relevance, price, newest)
- Recent searches tracking
- Saved searches functionality

### Product Details
- Image gallery with thumbnails
- Price comparison with original prices
- Seller information and ratings
- Similar products recommendations
- Share functionality
- Favorite/save products

### State Management
- Zustand for global state (auth, search)
- React Query for server state
- Optimistic updates for favorites
- Persistent state with localStorage

### UI/UX
- Responsive design (mobile, tablet, desktop)
- Loading states and skeletons
- Error handling with user feedback
- Clean, modern design with Tailwind CSS
- Accessibility features

## 🚀 Getting Started

### Prerequisites
- Node.js 18+
- npm 9+

### Installation

```bash
# Install dependencies
npm install

# Copy environment variables
cp .env.local.example .env.local

# Update .env.local with your API URL
NEXT_PUBLIC_API_URL=http://localhost:3000/api
```

### Development

```bash
# Run development server
npm run dev

# Open http://localhost:3001
```

### Build

```bash
# Create production build
npm run build

# Run production server
npm start
```

## 📁 Project Structure

```
frontend/
├── app/                      # Next.js app directory
│   ├── (dashboard)/         # Dashboard layout group
│   │   ├── search/          # Search page
│   │   └── listings/[id]/   # Product detail page
│   ├── auth/                # Authentication pages
│   │   ├── login/
│   │   └── register/
│   ├── api/                 # API routes (if needed)
│   ├── layout.tsx           # Root layout
│   ├── page.tsx             # Home page
│   └── providers.tsx        # React Query provider
├── components/              # React components
│   ├── search/             # Search-related components
│   │   ├── SearchBar.tsx
│   │   ├── SearchFilters.tsx
│   │   ├── ProductGrid.tsx
│   │   ├── ProductCard.tsx
│   │   └── SearchResults.tsx
│   ├── layout/             # Layout components
│   └── ui/                 # Reusable UI components
├── lib/                    # Utilities and services
│   ├── api/               # API service layer
│   │   ├── client.ts      # Axios client
│   │   ├── auth.ts        # Auth API
│   │   └── search.ts      # Search API
│   └── store/             # Zustand stores
│       ├── auth.ts        # Auth state
│       └── search.ts      # Search state
├── types/                 # TypeScript types
├── utils/                 # Utility functions
└── public/               # Static assets
```

## 🔌 API Integration

The frontend connects to the backend API Gateway at `http://localhost:3000/api`.

### Available Endpoints

#### Authentication
- `POST /api/auth/login` - User login
- `POST /api/auth/register` - User registration
- `GET /api/auth/me` - Get current user
- `POST /api/auth/logout` - Logout
- `POST /api/auth/refresh` - Refresh token

#### Search
- `GET /api/search` - Search products
- `GET /api/products/:id` - Get product details
- `GET /api/products/:id/similar` - Get similar products
- `GET /api/search/autocomplete` - Search suggestions
- `GET /api/search/trending` - Trending products

#### User Actions
- `GET /api/favorites` - Get favorite products
- `POST /api/favorites/:id/toggle` - Toggle favorite
- `GET /api/saved-searches` - Get saved searches
- `POST /api/saved-searches` - Save search
- `DELETE /api/saved-searches/:id` - Delete saved search

## 🎨 Styling

The app uses Tailwind CSS for styling with a minimal, luxury aesthetic:
- Black and white color scheme
- Clean typography with Inter font
- Subtle shadows and hover effects
- Responsive grid layouts

## 🔐 Authentication Flow

1. User enters credentials on login/register page
2. Frontend sends request to auth API
3. Backend validates and returns JWT tokens
4. Tokens stored in cookies (httpOnly for security)
5. Subsequent requests include token in Authorization header
6. Token refresh handled automatically

## 🔍 Search Flow

1. User enters search query or applies filters
2. Frontend debounces input and fetches suggestions
3. Search request sent to backend with filters
4. Backend queries Elasticsearch
5. Results displayed in grid with facets
6. User can load more results (pagination)

## 📱 Responsive Design

- **Mobile (<640px)**: Single column layout, collapsible filters
- **Tablet (640-1024px)**: 2-column product grid
- **Desktop (>1024px)**: 3-4 column grid with sidebar filters

## 🚦 Performance Optimizations

- Image lazy loading with Next.js Image component
- Virtual scrolling for large lists (planned)
- Debounced search input
- React Query caching
- Code splitting with dynamic imports
- Prefetching on hover (planned)

## 🧪 Testing

```bash
# Run tests (to be implemented)
npm test

# Run E2E tests (to be implemented)
npm run test:e2e
```

## 📦 Deployment

### Vercel (Recommended)

```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel

# Set environment variables in Vercel dashboard
```

### Docker

```dockerfile
# Dockerfile to be created
FROM node:18-alpine
WORKDIR /app
COPY . .
RUN npm ci --only=production
RUN npm run build
CMD ["npm", "start"]
```

## 🔄 Next Steps

1. **Enhanced Features**
   - User profile page
   - Order history
   - Price alerts
   - Wishlist management
   - Advanced image search

2. **UI Improvements**
   - Loading skeletons
   - Animated transitions
   - Dark mode
   - Virtual scrolling
   - Image zoom

3. **Performance**
   - Service Worker for offline
   - Image optimization CDN
   - Edge caching
   - Bundle size optimization

4. **Analytics**
   - Google Analytics
   - Mixpanel events
   - Error tracking (Sentry)
   - Performance monitoring

## 🐛 Known Issues

- External images need proper domain configuration in next.config.ts
- Authentication persistence needs testing
- Mobile filter UI needs refinement
- Search pagination needs optimization

## 📚 Resources

- [Next.js Documentation](https://nextjs.org/docs)
- [React Query Documentation](https://tanstack.com/query)
- [Zustand Documentation](https://zustand-demo.pmnd.rs/)
- [Tailwind CSS Documentation](https://tailwindcss.com/docs)