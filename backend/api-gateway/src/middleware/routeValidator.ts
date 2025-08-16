import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

interface RouteValidation {
  params?: Record<string, any>;
  query?: Record<string, any>;
  body?: Record<string, any>;
}

interface ValidationRule {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'email' | 'uuid';
  required?: boolean;
  minLength?: number;
  maxLength?: number;
  min?: number;
  max?: number;
  pattern?: RegExp;
  enum?: any[];
  custom?: (value: any) => boolean;
}

export class RouteValidator {
  private static validations: Map<string, RouteValidation> = new Map();

  /**
   * Register validation rules for a route
   */
  static register(path: string, validation: RouteValidation) {
    RouteValidator.validations.set(path, validation);
  }

  /**
   * Validate request based on registered rules
   */
  static validate(path: string) {
    return (req: Request, res: Response, next: NextFunction) => {
      const validation = RouteValidator.validations.get(path);
      
      if (!validation) {
        return next();
      }

      const errors: string[] = [];

      // Validate params
      if (validation.params) {
        const paramErrors = RouteValidator.validateObject(
          req.params,
          validation.params,
          'params'
        );
        errors.push(...paramErrors);
      }

      // Validate query
      if (validation.query) {
        const queryErrors = RouteValidator.validateObject(
          req.query,
          validation.query,
          'query'
        );
        errors.push(...queryErrors);
      }

      // Validate body
      if (validation.body) {
        const bodyErrors = RouteValidator.validateObject(
          req.body,
          validation.body,
          'body'
        );
        errors.push(...bodyErrors);
      }

      if (errors.length > 0) {
        logger.warn('Validation failed:', { path, errors });
        return res.status(400).json({
          error: 'Validation failed',
          details: errors,
        });
      }

      next();
    };
  }

  /**
   * Validate an object against rules
   */
  private static validateObject(
    obj: any,
    rules: Record<string, ValidationRule>,
    location: string
  ): string[] {
    const errors: string[] = [];

    for (const [field, rule] of Object.entries(rules)) {
      const value = obj[field];

      // Check required
      if (rule.required && (value === undefined || value === null || value === '')) {
        errors.push(`${location}.${field} is required`);
        continue;
      }

      // Skip if not required and not present
      if (!rule.required && (value === undefined || value === null)) {
        continue;
      }

      // Type validation
      const typeError = RouteValidator.validateType(value, rule.type, field, location);
      if (typeError) {
        errors.push(typeError);
        continue;
      }

      // String validations
      if (rule.type === 'string' && typeof value === 'string') {
        if (rule.minLength && value.length < rule.minLength) {
          errors.push(`${location}.${field} must be at least ${rule.minLength} characters`);
        }
        if (rule.maxLength && value.length > rule.maxLength) {
          errors.push(`${location}.${field} must be at most ${rule.maxLength} characters`);
        }
        if (rule.pattern && !rule.pattern.test(value)) {
          errors.push(`${location}.${field} has invalid format`);
        }
      }

      // Number validations
      if (rule.type === 'number' && typeof value === 'number') {
        if (rule.min !== undefined && value < rule.min) {
          errors.push(`${location}.${field} must be at least ${rule.min}`);
        }
        if (rule.max !== undefined && value > rule.max) {
          errors.push(`${location}.${field} must be at most ${rule.max}`);
        }
      }

      // Enum validation
      if (rule.enum && !rule.enum.includes(value)) {
        errors.push(`${location}.${field} must be one of: ${rule.enum.join(', ')}`);
      }

      // Custom validation
      if (rule.custom && !rule.custom(value)) {
        errors.push(`${location}.${field} failed custom validation`);
      }
    }

    return errors;
  }

  /**
   * Validate value type
   */
  private static validateType(
    value: any,
    type: ValidationRule['type'],
    field: string,
    location: string
  ): string | null {
    switch (type) {
      case 'string':
        if (typeof value !== 'string') {
          return `${location}.${field} must be a string`;
        }
        break;
      
      case 'number':
        if (typeof value !== 'number' && isNaN(Number(value))) {
          return `${location}.${field} must be a number`;
        }
        break;
      
      case 'boolean':
        if (typeof value !== 'boolean' && value !== 'true' && value !== 'false') {
          return `${location}.${field} must be a boolean`;
        }
        break;
      
      case 'array':
        if (!Array.isArray(value)) {
          return `${location}.${field} must be an array`;
        }
        break;
      
      case 'object':
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          return `${location}.${field} must be an object`;
        }
        break;
      
      case 'email':
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailRegex.test(value)) {
          return `${location}.${field} must be a valid email`;
        }
        break;
      
      case 'uuid':
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(value)) {
          return `${location}.${field} must be a valid UUID`;
        }
        break;
    }

    return null;
  }
}

// Register common validations
RouteValidator.register('/api/composite/listings/:id/details', {
  params: {
    id: { type: 'uuid', required: true },
  },
});

RouteValidator.register('/api/composite/search/enhanced', {
  body: {
    text: { type: 'string', required: false, maxLength: 200 },
    filters: { type: 'object', required: false },
    sort: { 
      type: 'string', 
      required: false,
      enum: ['relevance', 'price_asc', 'price_desc', 'newest', 'deal_score'],
    },
    size: { type: 'number', required: false, min: 1, max: 100 },
    from: { type: 'number', required: false, min: 0 },
  },
});

RouteValidator.register('/api/composite/checkout/process', {
  body: {
    items: { type: 'array', required: true },
    payment: { type: 'object', required: true },
  },
});

RouteValidator.register('/api/composite/batch', {
  body: {
    operations: { 
      type: 'array', 
      required: true,
      custom: (value: any[]) => value.length > 0 && value.length <= 10,
    },
  },
});