const express = require('express');
const cors = require('cors');
const app = express();

app.use(cors());
app.use(express.json());

// Mock data
const mockProducts = [
  {
    id: 'prod_1',
    platform: 'ebay',
    title: 'Chanel Classic Flap Bag Medium',
    brand: 'Chanel',
    description: 'Authentic Chanel Classic Flap Bag in excellent condition',
    price: 5500,
    currency: 'USD',
    originalPrice: 7000,
    discount: 21,
    condition: 'excellent',
    size: 'Medium',
    color: 'Black',
    material: 'Lambskin',
    category: ['Handbags', 'Shoulder Bags'],
    images: ['https://i.ebayimg.com/images/g/example1/s-l1600.jpg'],
    url: 'https://www.ebay.com/itm/example',
    seller: { name: 'luxury_seller', rating: 99.8, reviewCount: 1250 },
    shipping: { price: 0, estimatedDays: 3 },
    scrapedAt: new Date().toISOString(),
    lastUpdated: new Date().toISOString()
  },
  {
    id: 'prod_2',
    platform: 'vestiaire',
    title: 'Louis Vuitton Neverfull MM',
    brand: 'Louis Vuitton',
    description: 'Louis Vuitton Neverfull MM in Monogram canvas',
    price: 1800,
    currency: 'USD',
    originalPrice: 2200,
    discount: 18,
    condition: 'very_good',
    size: 'MM',
    color: 'Monogram',
    material: 'Canvas',
    category: ['Handbags', 'Tote Bags'],
    images: ['https://images.vestiairecollective.com/example.jpg'],
    url: 'https://www.vestiairecollective.com/example',
    seller: { name: 'fashion_lover', rating: 98.5, reviewCount: 450 },
    shipping: { price: 25, estimatedDays: 5 },
    scrapedAt: new Date().toISOString(),
    lastUpdated: new Date().toISOString()
  },
  {
    id: 'prod_3',
    platform: 'therealreal',
    title: 'Hermès Birkin 30',
    brand: 'Hermès',
    description: 'Hermès Birkin 30 in Togo leather',
    price: 18500,
    currency: 'USD',
    originalPrice: 22000,
    discount: 16,
    condition: 'excellent',
    size: '30cm',
    color: 'Gold',
    material: 'Togo Leather',
    category: ['Handbags', 'Top Handle Bags'],
    images: ['https://product-images.therealreal.com/example.jpg'],
    url: 'https://www.therealreal.com/example',
    seller: { name: 'authenticated_luxury', rating: 100, reviewCount: 2000 },
    shipping: { price: 0, estimatedDays: 2 },
    scrapedAt: new Date().toISOString(),
    lastUpdated: new Date().toISOString()
  }
];

// Auth endpoints
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  if (email && password) {
    res.json({
      user: {
        id: 'user_123',
        email,
        name: 'Test User',
        role: 'USER'
      },
      token: 'mock_jwt_token',
      refreshToken: 'mock_refresh_token'
    });
  } else {
    res.status(400).json({ error: 'Invalid credentials' });
  }
});

app.post('/api/auth/register', (req, res) => {
  const { email, password, name } = req.body;
  if (email && password && name) {
    res.json({
      user: {
        id: 'user_124',
        email,
        name,
        role: 'USER'
      },
      token: 'mock_jwt_token',
      refreshToken: 'mock_refresh_token'
    });
  } else {
    res.status(400).json({ error: 'Missing required fields' });
  }
});

app.get('/api/auth/me', (req, res) => {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    res.json({
      id: 'user_123',
      email: 'test@example.com',
      name: 'Test User',
      role: 'USER',
      createdAt: new Date().toISOString()
    });
  } else {
    res.status(401).json({ error: 'Unauthorized' });
  }
});

// Search endpoints
app.get('/api/search', (req, res) => {
  const { q, page = 1, pageSize = 24 } = req.query;
  
  let filtered = [...mockProducts];
  
  // Simple search filter
  if (q) {
    filtered = filtered.filter(p => 
      p.title.toLowerCase().includes(q.toLowerCase()) ||
      p.brand.toLowerCase().includes(q.toLowerCase())
    );
  }
  
  res.json({
    products: filtered,
    total: filtered.length,
    page: parseInt(page),
    pageSize: parseInt(pageSize),
    facets: {
      brands: [
        { name: 'Chanel', count: 1 },
        { name: 'Louis Vuitton', count: 1 },
        { name: 'Hermès', count: 1 }
      ],
      categories: [
        { name: 'Handbags', count: 3 },
        { name: 'Shoulder Bags', count: 1 },
        { name: 'Tote Bags', count: 1 },
        { name: 'Top Handle Bags', count: 1 }
      ],
      conditions: [
        { name: 'excellent', count: 2 },
        { name: 'very_good', count: 1 }
      ],
      sizes: [],
      colors: [
        { name: 'Black', count: 1 },
        { name: 'Monogram', count: 1 },
        { name: 'Gold', count: 1 }
      ],
      platforms: [
        { name: 'ebay', count: 1 },
        { name: 'vestiaire', count: 1 },
        { name: 'therealreal', count: 1 }
      ],
      priceRanges: [
        { min: 0, max: 5000, count: 1 },
        { min: 5000, max: 10000, count: 1 },
        { min: 10000, max: 50000, count: 1 }
      ]
    }
  });
});

app.get('/api/products/:id', (req, res) => {
  const product = mockProducts.find(p => p.id === req.params.id);
  if (product) {
    res.json(product);
  } else {
    res.status(404).json({ error: 'Product not found' });
  }
});

app.get('/api/products/:id/similar', (req, res) => {
  // Return other products as similar
  const similar = mockProducts.filter(p => p.id !== req.params.id);
  res.json(similar);
});

app.get('/api/search/autocomplete', (req, res) => {
  const suggestions = ['Chanel bag', 'Louis Vuitton', 'Hermès Birkin', 'Gucci belt', 'Prada shoes'];
  res.json(suggestions);
});

app.get('/api/search/trending', (req, res) => {
  res.json(mockProducts);
});

app.get('/api/favorites', (req, res) => {
  res.json([]);
});

app.post('/api/favorites/:id/toggle', (req, res) => {
  res.json({ isFavorite: true });
});

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'healthy', service: 'mock-api' });
});

const PORT = 3100;
app.listen(PORT, () => {
  console.log(`Mock API server running on http://localhost:${PORT}`);
  console.log('Available endpoints:');
  console.log('  - POST /api/auth/login');
  console.log('  - POST /api/auth/register');
  console.log('  - GET /api/auth/me');
  console.log('  - GET /api/search');
  console.log('  - GET /api/products/:id');
  console.log('  - GET /api/search/autocomplete');
});