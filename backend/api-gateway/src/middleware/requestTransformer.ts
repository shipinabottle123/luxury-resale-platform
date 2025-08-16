import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { logger } from '../utils/logger';

export interface EnhancedRequest extends Request {
  correlationId?: string;
  user?: any;
  startTime?: number;
  serviceName?: string;
  transformedBody?: any;
  transformedQuery?: any;
}

export class RequestTransformer {
  /**
   * Add correlation ID and tracking metadata
   */
  static addCorrelationId(req: EnhancedRequest, res: Response, next: NextFunction) {
    req.correlationId = req.headers['x-correlation-id'] as string || uuidv4();
    req.startTime = Date.now();
    
    res.setHeader('x-correlation-id', req.correlationId);
    res.setHeader('x-request-id', req.correlationId);
    
    next();
  }

  /**
   * Transform request headers for downstream services
   */
  static transformHeaders(req: EnhancedRequest, res: Response, next: NextFunction) {
    // Add user context headers
    if (req.user) {
      req.headers['x-user-id'] = req.user.id;
      req.headers['x-user-email'] = req.user.email;
      req.headers['x-user-role'] = req.user.role || 'USER';
      req.headers['x-user-tier'] = req.user.tier || 'free';
    }

    // Add gateway metadata
    req.headers['x-gateway-time'] = new Date().toISOString();
    req.headers['x-original-ip'] = req.ip || req.connection.remoteAddress;
    req.headers['x-original-user-agent'] = req.headers['user-agent'] || '';

    // Remove sensitive headers
    delete req.headers['authorization'];
    delete req.headers['cookie'];
    
    next();
  }

  /**
   * Transform query parameters for consistent formatting
   */
  static normalizeQuery(req: EnhancedRequest, res: Response, next: NextFunction) {
    if (req.query) {
      req.transformedQuery = {};
      
      for (const [key, value] of Object.entries(req.query)) {
        // Convert string booleans to actual booleans
        if (value === 'true') {
          req.transformedQuery[key] = true;
        } else if (value === 'false') {
          req.transformedQuery[key] = false;
        }
        // Convert numeric strings to numbers
        else if (typeof value === 'string' && !isNaN(Number(value))) {
          req.transformedQuery[key] = Number(value);
        }
        // Handle arrays
        else if (Array.isArray(value)) {
          req.transformedQuery[key] = value.map(v => {
            if (!isNaN(Number(v))) return Number(v);
            if (v === 'true') return true;
            if (v === 'false') return false;
            return v;
          });
        }
        else {
          req.transformedQuery[key] = value;
        }
      }
      
      // Override original query
      req.query = req.transformedQuery;
    }
    
    next();
  }

  /**
   * Validate and sanitize request body
   */
  static sanitizeBody(req: EnhancedRequest, res: Response, next: NextFunction) {
    if (req.body && typeof req.body === 'object') {
      req.transformedBody = RequestTransformer.deepSanitize(req.body);
      req.body = req.transformedBody;
    }
    next();
  }

  /**
   * Deep sanitize object to prevent injection attacks
   */
  private static deepSanitize(obj: any, depth = 0): any {
    if (depth > 10) {
      logger.warn('Deep sanitization depth limit reached');
      return obj;
    }

    if (Array.isArray(obj)) {
      return obj.map(item => RequestTransformer.deepSanitize(item, depth + 1));
    }

    if (obj !== null && typeof obj === 'object') {
      const sanitized: any = {};
      
      for (const [key, value] of Object.entries(obj)) {
        // Remove keys with suspicious patterns
        if (RequestTransformer.isSuspiciousKey(key)) {
          logger.warn(`Suspicious key removed: ${key}`);
          continue;
        }
        
        // Sanitize value
        if (typeof value === 'string') {
          sanitized[key] = RequestTransformer.sanitizeString(value);
        } else {
          sanitized[key] = RequestTransformer.deepSanitize(value, depth + 1);
        }
      }
      
      return sanitized;
    }

    return obj;
  }

  /**
   * Check if key contains suspicious patterns
   */
  private static isSuspiciousKey(key: string): boolean {
    const suspiciousPatterns = [
      /\$where/i,
      /\$regex/i,
      /__proto__/,
      /constructor/,
      /prototype/,
      /\$ne/i,
      /\$gt/i,
      /\$lt/i,
    ];
    
    return suspiciousPatterns.some(pattern => pattern.test(key));
  }

  /**
   * Sanitize string values
   */
  private static sanitizeString(value: string): string {
    // Remove null bytes
    let sanitized = value.replace(/\0/g, '');
    
    // Trim whitespace
    sanitized = sanitized.trim();
    
    // Limit length
    if (sanitized.length > 10000) {
      sanitized = sanitized.substring(0, 10000);
    }
    
    return sanitized;
  }

  /**
   * Log request details for monitoring
   */
  static logRequest(req: EnhancedRequest, res: Response, next: NextFunction) {
    logger.info('Incoming request', {
      correlationId: req.correlationId,
      method: req.method,
      path: req.path,
      query: req.query,
      userId: req.user?.id,
      service: req.serviceName,
      ip: req.ip,
    });
    
    next();
  }

  /**
   * Track response metrics
   */
  static trackResponse(req: EnhancedRequest, res: Response, next: NextFunction) {
    const originalSend = res.send;
    
    res.send = function(data: any) {
      const duration = Date.now() - (req.startTime || Date.now());
      
      logger.info('Request completed', {
        correlationId: req.correlationId,
        duration,
        status: res.statusCode,
        path: req.path,
        userId: req.user?.id,
      });
      
      // Add performance header
      res.setHeader('x-response-time', `${duration}ms`);
      
      return originalSend.call(this, data);
    };
    
    next();
  }
}