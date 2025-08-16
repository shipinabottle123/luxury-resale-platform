import { faker } from '@faker-js/faker';
import { v4 as uuidv4 } from 'uuid';

/**
 * Test data builder for creating consistent test data
 */
export class TestDataBuilder {
  /**
   * Build a test user
   */
  static user(overrides: any = {}) {
    return {
      id: uuidv4(),
      email: faker.internet.email().toLowerCase(),
      passwordHash: '$2b$10$K7L1OJ0TfgH5VH7zFbNqPOA0dXIi7mUvPOK0dXIi7mUvP', // password123
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      role: 'USER',
      isVerified: true,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      passwordResetToken: null,
      passwordResetExpires: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides
    };
  }

  /**
   * Build a test listing
   */
  static listing(overrides: any = {}) {
    const brands = ['gucci', 'louis vuitton', 'chanel', 'hermes', 'prada', 'versace', 'dior'];
    const categories = ['bags', 'shoes', 'clothing', 'accessories', 'jewelry', 'watches'];
    const conditions = ['new', 'excellent', 'very good', 'good', 'fair'];
    const platforms = ['vestiaire', 'therealreal', 'fashionphile', 'rebag'];

    const price = faker.number.int({ min: 100, max: 10000 });
    
    return {
      id: uuidv4(),
      title: `${faker.commerce.productAdjective()} ${faker.commerce.product()}`,
      description: faker.commerce.productDescription(),
      brand: faker.helpers.arrayElement(brands),
      category: faker.helpers.arrayElement(categories),
      subcategory: faker.commerce.department().toLowerCase(),
      price: {
        amount: price,
        currency: 'USD',
        original: price * faker.number.float({ min: 1.2, max: 2 }),
        discount_percentage: faker.number.int({ min: 10, max: 50 })
      },
      condition: faker.helpers.arrayElement(conditions),
      size: faker.helpers.arrayElement(['XS', 'S', 'M', 'L', 'XL', '36', '38', '40', '42']),
      color: faker.color.human().toLowerCase(),
      materials: [faker.commerce.productMaterial().toLowerCase()],
      measurements: {
        length: faker.number.float({ min: 10, max: 50 }),
        width: faker.number.float({ min: 5, max: 30 }),
        height: faker.number.float({ min: 5, max: 40 }),
        weight: faker.number.float({ min: 0.1, max: 5 }),
        unit: 'cm'
      },
      images: [
        {
          url: faker.image.url(),
          thumbnail: faker.image.url(),
          medium: faker.image.url(),
          large: faker.image.url(),
          is_primary: true,
          alt_text: faker.lorem.sentence()
        }
      ],
      seller: {
        id: uuidv4(),
        name: faker.company.name(),
        rating: faker.number.float({ min: 3, max: 5, multipleOf: 0.1 }),
        reviews_count: faker.number.int({ min: 10, max: 1000 }),
        verified: faker.datatype.boolean(),
        location: {
          lat: faker.location.latitude(),
          lon: faker.location.longitude()
        },
        country: faker.location.countryCode(),
        response_time: faker.number.int({ min: 1, max: 48 })
      },
      platform: {
        name: faker.helpers.arrayElement(platforms),
        listing_id: uuidv4(),
        url: faker.internet.url(),
        last_synced: faker.date.recent()
      },
      authenticity: {
        verified: faker.datatype.boolean(),
        certificate: faker.datatype.boolean() ? `CERT-${faker.string.alphanumeric(8).toUpperCase()}` : null,
        verified_by: faker.datatype.boolean() ? faker.company.name() : null,
        verification_date: faker.date.past()
      },
      shipping: {
        available: true,
        cost: faker.number.int({ min: 0, max: 50 }),
        free_shipping: faker.datatype.boolean(),
        estimated_days: faker.number.int({ min: 2, max: 14 }),
        international: faker.datatype.boolean(),
        locations: faker.helpers.arrayElements(['US', 'EU', 'UK', 'Asia', 'Worldwide'], 3)
      },
      availability: {
        in_stock: faker.datatype.boolean(),
        quantity: faker.number.int({ min: 0, max: 10 }),
        status: faker.helpers.arrayElement(['available', 'sold', 'reserved', 'pending'])
      },
      quality_score: faker.number.float({ min: 0.5, max: 1 }),
      deal_score: faker.number.float({ min: 0.3, max: 0.9 }),
      popularity_score: faker.number.float({ min: 0, max: 1 }),
      search_tags: faker.helpers.arrayElements([
        'luxury', 'designer', 'authentic', 'vintage', 'limited edition',
        'rare', 'collectible', 'trending', 'sale', 'new arrival'
      ], 5),
      created_at: faker.date.past(),
      updated_at: faker.date.recent(),
      scraped_at: faker.date.recent(),
      ...overrides
    };
  }

  /**
   * Build a test search query
   */
  static searchQuery(overrides: any = {}) {
    return {
      text: faker.commerce.product(),
      size: 20,
      from: 0,
      sort: faker.helpers.arrayElement(['relevance', 'price_asc', 'price_desc', 'newest']),
      filters: {
        brand: faker.helpers.maybe(() => [faker.helpers.arrayElement(['gucci', 'prada', 'chanel'])]),
        priceRange: faker.helpers.maybe(() => ({
          min: faker.number.int({ min: 0, max: 500 }),
          max: faker.number.int({ min: 500, max: 5000 })
        })),
        condition: faker.helpers.maybe(() => [faker.helpers.arrayElement(['new', 'excellent'])]),
        ...overrides.filters
      },
      ...overrides
    };
  }

  /**
   * Build a test order
   */
  static order(overrides: any = {}) {
    const subtotal = faker.number.int({ min: 100, max: 5000 });
    const tax = subtotal * 0.08;
    const shipping = faker.number.int({ min: 0, max: 50 });
    
    return {
      id: uuidv4(),
      userId: uuidv4(),
      status: faker.helpers.arrayElement(['pending', 'processing', 'shipped', 'delivered', 'cancelled']),
      items: [
        {
          listingId: uuidv4(),
          title: faker.commerce.productName(),
          price: subtotal,
          quantity: 1
        }
      ],
      subtotal,
      tax,
      shipping,
      total: subtotal + tax + shipping,
      paymentMethod: faker.helpers.arrayElement(['card', 'paypal', 'klarna']),
      paymentStatus: faker.helpers.arrayElement(['pending', 'paid', 'failed', 'refunded']),
      shippingAddress: this.address(),
      billingAddress: this.address(),
      trackingNumber: faker.helpers.maybe(() => faker.string.alphanumeric(12).toUpperCase()),
      notes: faker.helpers.maybe(() => faker.lorem.sentence()),
      createdAt: faker.date.past(),
      updatedAt: faker.date.recent(),
      ...overrides
    };
  }

  /**
   * Build a test address
   */
  static address(overrides: any = {}) {
    return {
      firstName: faker.person.firstName(),
      lastName: faker.person.lastName(),
      street1: faker.location.streetAddress(),
      street2: faker.helpers.maybe(() => faker.location.secondaryAddress()),
      city: faker.location.city(),
      state: faker.location.state({ abbreviated: true }),
      postalCode: faker.location.zipCode(),
      country: faker.location.countryCode(),
      phone: faker.phone.number(),
      ...overrides
    };
  }

  /**
   * Build a test payment
   */
  static payment(overrides: any = {}) {
    return {
      id: uuidv4(),
      orderId: uuidv4(),
      amount: faker.number.int({ min: 100, max: 5000 }),
      currency: 'USD',
      method: faker.helpers.arrayElement(['stripe', 'paypal', 'klarna']),
      status: faker.helpers.arrayElement(['pending', 'processing', 'completed', 'failed', 'refunded']),
      transactionId: `txn_${faker.string.alphanumeric(24)}`,
      metadata: {
        customer_email: faker.internet.email(),
        order_number: faker.number.int({ min: 10000, max: 99999 }).toString()
      },
      createdAt: faker.date.past(),
      updatedAt: faker.date.recent(),
      ...overrides
    };
  }

  /**
   * Build a test notification
   */
  static notification(overrides: any = {}) {
    return {
      id: uuidv4(),
      userId: uuidv4(),
      type: faker.helpers.arrayElement(['email', 'push', 'sms', 'in-app']),
      title: faker.lorem.sentence(5),
      message: faker.lorem.paragraph(2),
      status: faker.helpers.arrayElement(['pending', 'sent', 'delivered', 'failed']),
      read: faker.datatype.boolean(),
      metadata: {
        category: faker.helpers.arrayElement(['order', 'price-drop', 'new-arrival', 'system']),
        priority: faker.helpers.arrayElement(['low', 'medium', 'high', 'urgent'])
      },
      sentAt: faker.helpers.maybe(() => faker.date.recent()),
      readAt: faker.helpers.maybe(() => faker.date.recent()),
      createdAt: faker.date.past(),
      ...overrides
    };
  }

  /**
   * Build test search results
   */
  static searchResults(count = 10, overrides: any = {}) {
    return {
      total: faker.number.int({ min: count, max: 1000 }),
      hits: Array.from({ length: count }, () => this.listing()),
      facets: {
        brands: [
          { value: 'gucci', count: faker.number.int({ min: 10, max: 100 }) },
          { value: 'prada', count: faker.number.int({ min: 10, max: 100 }) },
          { value: 'chanel', count: faker.number.int({ min: 10, max: 100 }) }
        ],
        priceRanges: [
          { label: 'Under $500', from: 0, to: 500, count: faker.number.int({ min: 10, max: 50 }) },
          { label: '$500-$1000', from: 500, to: 1000, count: faker.number.int({ min: 10, max: 50 }) },
          { label: 'Over $1000', from: 1000, count: faker.number.int({ min: 10, max: 50 }) }
        ],
        conditions: [
          { value: 'new', count: faker.number.int({ min: 5, max: 30 }) },
          { value: 'excellent', count: faker.number.int({ min: 10, max: 40 }) },
          { value: 'good', count: faker.number.int({ min: 10, max: 40 }) }
        ]
      },
      took: faker.number.int({ min: 10, max: 200 }),
      ...overrides
    };
  }

  /**
   * Build test JWT payload
   */
  static jwtPayload(overrides: any = {}) {
    return {
      userId: uuidv4(),
      email: faker.internet.email(),
      role: 'USER',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
      ...overrides
    };
  }

  /**
   * Build test webhook payload
   */
  static webhookPayload(type: string, overrides: any = {}) {
    const payloads: Record<string, any> = {
      'stripe.payment_intent.succeeded': {
        id: `evt_${faker.string.alphanumeric(24)}`,
        type: 'payment_intent.succeeded',
        data: {
          object: {
            id: `pi_${faker.string.alphanumeric(24)}`,
            amount: faker.number.int({ min: 1000, max: 100000 }),
            currency: 'usd',
            status: 'succeeded',
            metadata: {
              orderId: uuidv4()
            }
          }
        }
      },
      'paypal.payment.completed': {
        event_type: 'PAYMENT.CAPTURE.COMPLETED',
        resource: {
          id: faker.string.alphanumeric(17).toUpperCase(),
          amount: {
            currency_code: 'USD',
            value: faker.number.float({ min: 10, max: 1000, multipleOf: 0.01 }).toString()
          },
          status: 'COMPLETED'
        }
      }
    };

    return {
      ...payloads[type],
      ...overrides
    };
  }

  /**
   * Build multiple items
   */
  static many<T>(
    builder: () => T,
    count = 10,
    overrides: any[] = []
  ): T[] {
    return Array.from({ length: count }, (_, index) => 
      builder.call(this, overrides[index] || {})
    );
  }
}