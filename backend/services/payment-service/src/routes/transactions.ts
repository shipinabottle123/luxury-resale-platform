import { Router, Request, Response } from 'express';
import { authenticate, authorizeRole } from '../middleware/authenticate';
import { PaymentService } from '../services/paymentService';
import { logger } from '../utils/logger';

const router = Router();
const paymentService = PaymentService.getInstance();

/**
 * GET /api/transactions
 * Get transaction history with filters
 */
router.get(
  '/',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const {
        limit = '10',
        offset = '0',
        status,
        startDate,
        endDate,
        customerId,
      } = req.query;

      // Only admins can view other users' transactions
      const targetCustomerId = user.role === 'ADMIN' && customerId 
        ? customerId as string 
        : user.customerId || user.id;

      const transactions = await paymentService.getCustomerTransactions(
        targetCustomerId,
        parseInt(limit as string)
      );

      // Filter by status if provided
      let filtered = transactions;
      if (status) {
        filtered = transactions.filter(t => t.status === status);
      }

      // Filter by date range if provided
      if (startDate || endDate) {
        const start = startDate ? new Date(startDate as string) : new Date(0);
        const end = endDate ? new Date(endDate as string) : new Date();
        
        filtered = filtered.filter(t => 
          t.createdAt >= start && t.createdAt <= end
        );
      }

      // Apply pagination
      const paginated = filtered.slice(
        parseInt(offset as string),
        parseInt(offset as string) + parseInt(limit as string)
      );

      res.json({
        success: true,
        transactions: paginated,
        total: filtered.length,
        limit: parseInt(limit as string),
        offset: parseInt(offset as string),
      });
    } catch (error: any) {
      logger.error('Error fetching transactions:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to fetch transactions',
      });
    }
  }
);

/**
 * GET /api/transactions/stats
 * Get transaction statistics
 */
router.get(
  '/stats',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { period = '30d', customerId } = req.query;

      // Only admins can view other users' stats
      const targetCustomerId = user.role === 'ADMIN' && customerId 
        ? customerId as string 
        : user.customerId || user.id;

      const transactions = await paymentService.getCustomerTransactions(
        targetCustomerId,
        1000 // Get more transactions for stats
      );

      // Calculate period
      const now = new Date();
      let startDate = new Date();
      
      switch (period) {
        case '7d':
          startDate.setDate(now.getDate() - 7);
          break;
        case '30d':
          startDate.setDate(now.getDate() - 30);
          break;
        case '90d':
          startDate.setDate(now.getDate() - 90);
          break;
        case '1y':
          startDate.setFullYear(now.getFullYear() - 1);
          break;
      }

      // Filter by period
      const periodTransactions = transactions.filter(
        t => t.createdAt >= startDate
      );

      // Calculate statistics
      const stats = {
        totalTransactions: periodTransactions.length,
        successfulTransactions: periodTransactions.filter(t => t.status === 'succeeded').length,
        failedTransactions: periodTransactions.filter(t => t.status === 'failed').length,
        totalAmount: periodTransactions
          .filter(t => t.status === 'succeeded')
          .reduce((sum, t) => sum + t.amount, 0),
        averageAmount: 0,
        refundedAmount: periodTransactions
          .filter(t => t.refunds && t.refunds.length > 0)
          .reduce((sum, t) => {
            const refundTotal = t.refunds?.reduce((s, r) => s + r.amount, 0) || 0;
            return sum + refundTotal;
          }, 0),
        currencies: [...new Set(periodTransactions.map(t => t.currency))],
      };

      stats.averageAmount = stats.successfulTransactions > 0 
        ? stats.totalAmount / stats.successfulTransactions 
        : 0;

      res.json({
        success: true,
        period,
        startDate,
        endDate: now,
        stats,
      });
    } catch (error: any) {
      logger.error('Error calculating transaction stats:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to calculate statistics',
      });
    }
  }
);

/**
 * POST /api/transactions/export
 * Export transactions to CSV
 */
router.post(
  '/export',
  authenticate,
  async (req: Request, res: Response) => {
    try {
      const user = (req as any).user;
      const { format = 'csv', startDate, endDate } = req.body;

      const transactions = await paymentService.getCustomerTransactions(
        user.customerId || user.id,
        1000
      );

      // Filter by date range
      let filtered = transactions;
      if (startDate || endDate) {
        const start = startDate ? new Date(startDate) : new Date(0);
        const end = endDate ? new Date(endDate) : new Date();
        
        filtered = filtered.filter(t => 
          t.createdAt >= start && t.createdAt <= end
        );
      }

      if (format === 'csv') {
        // Generate CSV
        const headers = ['ID', 'Date', 'Amount', 'Currency', 'Status', 'Order ID', 'Payment Method'];
        const rows = filtered.map(t => [
          t.id,
          t.createdAt.toISOString(),
          t.amount.toString(),
          t.currency,
          t.status,
          t.orderId,
          t.paymentMethod,
        ]);

        const csv = [
          headers.join(','),
          ...rows.map(row => row.join(','))
        ].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader('Content-Disposition', 'attachment; filename=transactions.csv');
        res.send(csv);
      } else {
        // Return JSON
        res.json({
          success: true,
          transactions: filtered,
          count: filtered.length,
        });
      }
    } catch (error: any) {
      logger.error('Error exporting transactions:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to export transactions',
      });
    }
  }
);

/**
 * GET /api/transactions/admin/summary
 * Admin endpoint for platform-wide transaction summary
 */
router.get(
  '/admin/summary',
  authenticate,
  authorizeRole(['ADMIN']),
  async (req: Request, res: Response) => {
    try {
      // This would query the database for all transactions
      // For now, returning mock data
      const summary = {
        today: {
          count: 145,
          volume: 28750.00,
          fees: 862.50,
        },
        week: {
          count: 892,
          volume: 178400.00,
          fees: 5352.00,
        },
        month: {
          count: 3567,
          volume: 713400.00,
          fees: 21402.00,
        },
        topPaymentMethods: [
          { method: 'card', percentage: 75 },
          { method: 'paypal', percentage: 20 },
          { method: 'bank', percentage: 5 },
        ],
        failureRate: 2.3,
        averageTransactionValue: 200.00,
      };

      res.json({
        success: true,
        summary,
        generatedAt: new Date(),
      });
    } catch (error: any) {
      logger.error('Error generating admin summary:', error);
      res.status(500).json({
        success: false,
        error: 'Failed to generate summary',
      });
    }
  }
);

export { router as transactionsRouter };