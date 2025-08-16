import { EventEmitter } from 'events';
import { logger } from '../utils/logger';

export interface Alert {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  service: string;
  message: string;
  details?: any;
  timestamp: Date;
  resolved?: boolean;
  resolvedAt?: Date;
}

export interface AlertRule {
  name: string;
  condition: (metrics: any) => boolean;
  severity: Alert['severity'];
  message: string;
  cooldown: number; // milliseconds
}

export class AlertManager extends EventEmitter {
  private alerts: Map<string, Alert> = new Map();
  private rules: Map<string, AlertRule> = new Map();
  private lastAlertTime: Map<string, number> = new Map();
  private checkInterval: NodeJS.Timer | null = null;

  constructor() {
    super();
    this.initializeDefaultRules();
  }

  private initializeDefaultRules() {
    // Service down alert
    this.addRule({
      name: 'service-down',
      condition: (metrics) => {
        return Object.values(metrics.services || {}).some(
          (service: any) => !service.healthy
        );
      },
      severity: 'critical',
      message: 'Service is down',
      cooldown: 300000 // 5 minutes
    });

    // High error rate
    this.addRule({
      name: 'high-error-rate',
      condition: (metrics) => {
        return Object.values(metrics.services || {}).some(
          (service: any) => 
            service.instances?.some((i: any) => 
              parseFloat(i.errorRate) > 50
            )
        );
      },
      severity: 'warning',
      message: 'High error rate detected',
      cooldown: 600000 // 10 minutes
    });

    // High response time
    this.addRule({
      name: 'high-response-time',
      condition: (metrics) => {
        return Object.values(metrics.services || {}).some(
          (service: any) => 
            service.instances?.some((i: any) => 
              i.avgResponseTime > 1000
            )
        );
      },
      severity: 'warning',
      message: 'High response time detected',
      cooldown: 300000 // 5 minutes
    });

    // Circuit breaker open
    this.addRule({
      name: 'circuit-breaker-open',
      condition: (metrics) => {
        return Object.values(metrics.circuitBreakers || {}).some(
          (cb: any) => cb.state === 'open'
        );
      },
      severity: 'critical',
      message: 'Circuit breaker is open',
      cooldown: 180000 // 3 minutes
    });

    // Memory usage high
    this.addRule({
      name: 'high-memory-usage',
      condition: (metrics) => {
        const heapUsed = metrics.system?.memory?.heapUsed || 0;
        const heapTotal = metrics.system?.memory?.heapTotal || 1;
        return (heapUsed / heapTotal) > 0.9;
      },
      severity: 'warning',
      message: 'Memory usage above 90%',
      cooldown: 600000 // 10 minutes
    });

    // Too many active connections
    this.addRule({
      name: 'high-active-connections',
      condition: (metrics) => {
        return Object.values(metrics.services || {}).some(
          (service: any) => service.activeConnections > 100
        );
      },
      severity: 'warning',
      message: 'High number of active connections',
      cooldown: 300000 // 5 minutes
    });
  }

  /**
   * Add alert rule
   */
  addRule(rule: AlertRule) {
    this.rules.set(rule.name, rule);
    logger.info(`Alert rule added: ${rule.name}`);
  }

  /**
   * Remove alert rule
   */
  removeRule(ruleName: string) {
    this.rules.delete(ruleName);
    logger.info(`Alert rule removed: ${ruleName}`);
  }

  /**
   * Check metrics against rules
   */
  checkMetrics(metrics: any) {
    for (const [ruleName, rule] of this.rules) {
      try {
        if (rule.condition(metrics)) {
          this.triggerAlert(ruleName, rule, metrics);
        } else {
          this.resolveAlert(ruleName);
        }
      } catch (error) {
        logger.error(`Error checking rule ${ruleName}:`, error);
      }
    }
  }

  /**
   * Trigger an alert
   */
  private triggerAlert(ruleName: string, rule: AlertRule, metrics: any) {
    // Check cooldown
    const lastAlert = this.lastAlertTime.get(ruleName) || 0;
    const now = Date.now();
    
    if (now - lastAlert < rule.cooldown) {
      return; // Still in cooldown period
    }

    const alertId = `${ruleName}-${now}`;
    const alert: Alert = {
      id: alertId,
      severity: rule.severity,
      service: this.extractServiceFromMetrics(metrics, ruleName),
      message: rule.message,
      details: this.extractDetailsFromMetrics(metrics, ruleName),
      timestamp: new Date(),
      resolved: false
    };

    this.alerts.set(ruleName, alert);
    this.lastAlertTime.set(ruleName, now);

    logger.warn(`Alert triggered: ${rule.message}`, {
      severity: rule.severity,
      rule: ruleName,
      details: alert.details
    });

    this.emit('alert', alert);
    
    // Send notifications based on severity
    this.sendNotification(alert);
  }

  /**
   * Resolve an alert
   */
  private resolveAlert(ruleName: string) {
    const alert = this.alerts.get(ruleName);
    
    if (alert && !alert.resolved) {
      alert.resolved = true;
      alert.resolvedAt = new Date();
      
      logger.info(`Alert resolved: ${alert.message}`, {
        rule: ruleName,
        duration: alert.resolvedAt.getTime() - alert.timestamp.getTime()
      });
      
      this.emit('alert-resolved', alert);
    }
  }

  /**
   * Extract service name from metrics
   */
  private extractServiceFromMetrics(metrics: any, ruleName: string): string {
    if (ruleName.includes('service')) {
      const unhealthyService = Object.entries(metrics.services || {})
        .find(([_, service]: [string, any]) => !service.healthy);
      
      if (unhealthyService) {
        return unhealthyService[0];
      }
    }
    
    return 'gateway';
  }

  /**
   * Extract relevant details from metrics
   */
  private extractDetailsFromMetrics(metrics: any, ruleName: string): any {
    const details: any = {};
    
    switch (ruleName) {
      case 'service-down':
        details.unhealthyServices = Object.entries(metrics.services || {})
          .filter(([_, service]: [string, any]) => !service.healthy)
          .map(([name]) => name);
        break;
        
      case 'high-error-rate':
        details.servicesWithHighError = Object.entries(metrics.services || {})
          .filter(([_, service]: [string, any]) => 
            service.instances?.some((i: any) => parseFloat(i.errorRate) > 50)
          )
          .map(([name]) => name);
        break;
        
      case 'high-memory-usage':
        details.memory = metrics.system?.memory;
        break;
        
      case 'circuit-breaker-open':
        details.openCircuits = Object.entries(metrics.circuitBreakers || {})
          .filter(([_, cb]: [string, any]) => cb.state === 'open')
          .map(([name]) => name);
        break;
    }
    
    return details;
  }

  /**
   * Send notification for alert
   */
  private async sendNotification(alert: Alert) {
    // In production, this would send to:
    // - Slack
    // - PagerDuty
    // - Email
    // - SMS for critical alerts
    
    switch (alert.severity) {
      case 'critical':
        logger.error(`CRITICAL ALERT: ${alert.message}`, alert);
        // Send immediate notification
        break;
        
      case 'warning':
        logger.warn(`WARNING ALERT: ${alert.message}`, alert);
        // Send to monitoring channel
        break;
        
      case 'info':
        logger.info(`INFO ALERT: ${alert.message}`, alert);
        // Log only or send to dashboard
        break;
    }
  }

  /**
   * Get all active alerts
   */
  getActiveAlerts(): Alert[] {
    return Array.from(this.alerts.values()).filter(a => !a.resolved);
  }

  /**
   * Get all alerts (including resolved)
   */
  getAllAlerts(): Alert[] {
    return Array.from(this.alerts.values());
  }

  /**
   * Clear resolved alerts older than specified time
   */
  clearOldAlerts(olderThanMs: number = 86400000) { // 24 hours default
    const now = Date.now();
    
    for (const [key, alert] of this.alerts) {
      if (alert.resolved && alert.resolvedAt) {
        if (now - alert.resolvedAt.getTime() > olderThanMs) {
          this.alerts.delete(key);
        }
      }
    }
  }

  /**
   * Start automatic metric checking
   */
  startMonitoring(intervalMs: number = 30000) {
    this.checkInterval = setInterval(() => {
      // Get metrics from various sources
      const { loadBalancer } = require('./loadBalancer');
      const { serviceRegistry } = require('./serviceRegistry');
      
      const metrics = {
        services: loadBalancer.getMetrics().services,
        system: {
          memory: process.memoryUsage(),
          cpu: process.cpuUsage()
        },
        circuitBreakers: {} // Would get from circuit breaker manager
      };
      
      this.checkMetrics(metrics);
    }, intervalMs);
  }

  /**
   * Stop monitoring
   */
  stopMonitoring() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }
}

// Export singleton instance
export const alertManager = new AlertManager();