const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth: authenticateToken } = require('../middleware/auth');
const contract = require('../smartContractEngine');
const { createNotification, createWalletTx } = require('../helpers/notifications');

// ========== MANUAL INVEST (unchanged) ==========
router.post('/', authenticateToken, async (req, res) => {
  try {
    const { invoice_id, amount } = req.body;
    const investor_id = req.user.id;
    const investAmount = parseFloat(amount);

    if (!invoice_id || !investAmount || investAmount <= 0) {
      return res.status(400).json({ error: 'Valid invoice and amount required' });
    }

    const user = await new Promise((resolve, reject) => {
      db.get('SELECT wallet_balance FROM users WHERE id = ?', [investor_id], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (!user) return res.status(400).json({ error: 'User not found' });

    const result = await contract.invest(invoice_id, investor_id, investAmount, user.wallet_balance);

    const updatedUser = await new Promise((resolve, reject) => {
      db.get('SELECT wallet_balance FROM users WHERE id = ?', [investor_id], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (updatedUser) {
      createWalletTx(investor_id, 'debit', investAmount, updatedUser.wallet_balance,
        `Invested in Invoice #${invoice_id}`, 'investment', result.investmentId);

      db.get('SELECT invoice_number FROM invoices WHERE id = ?', [invoice_id], (err, inv) => {
        if (!err && inv) {
          createNotification(investor_id, 'Investment Confirmed',
            `₹${investAmount} invested in Invoice #${inv.invoice_number}`, 'success', 'investment', invoice_id);
        }
      });
    }

    res.json({
      message: 'Investment successful',
      investment_id: result.investmentId,
      expected_return: result.expectedReturn
    });

  } catch (err) {
    console.log('Invest error:', err.message);
    const status = err.message.includes('NOT_FOUND') ? 404 :
                   err.message.includes('NOT_LIVE') ? 400 :
                   err.message.includes('EXCEEDS') ? 400 :
                   err.message.includes('INSUFFICIENT') ? 400 :
                   err.message.includes('ALREADY') ? 409 : 500;
    res.status(status).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== GET /api/investments — raw array for Portfolio.jsx ==========
// FIXED: Added LEFT JOIN with secondary_listings to include active listing_id
router.get('/', authenticateToken, (req, res) => {
  db.all(
    `SELECT i.*, inv.invoice_number, inv.amount as invoice_amount, inv.due_date, inv.status as invoice_status, inv.yield_rate,
            b.company_name as buyer_name, b.credit_score, b.category,
            sl.id as listing_id
     FROM investments i
     JOIN invoices inv ON i.invoice_id = inv.id
     JOIN buyers b ON inv.buyer_id = b.id
     LEFT JOIN secondary_listings sl ON sl.investment_id = i.id AND sl.status = 'active'
     WHERE i.investor_id = ?
     ORDER BY i.purchase_date DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows || []);
    }
  );
});

// ========== GET /api/investments/my — wrapped object for Dashboard.jsx ==========
// FIXED: Added LEFT JOIN with secondary_listings to include active listing_id
router.get('/my', authenticateToken, (req, res) => {
  db.all(
    `SELECT i.*, inv.invoice_number, inv.amount as invoice_amount, inv.due_date, inv.status as invoice_status, inv.yield_rate,
            b.company_name as buyer_name, b.credit_score, b.category,
            sl.id as listing_id
     FROM investments i
     JOIN invoices inv ON i.invoice_id = inv.id
     JOIN buyers b ON inv.buyer_id = b.id
     LEFT JOIN secondary_listings sl ON sl.investment_id = i.id AND sl.status = 'active'
     WHERE i.investor_id = ?
     ORDER BY i.purchase_date DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json({ investments: rows || [] });
    }
  );
});

// ========== GET /api/investments/portfolio-charts — charts for Portfolio.jsx ==========
router.get('/portfolio-charts', authenticateToken, (req, res) => {
  const investorId = req.user.id;

  db.all(
    `SELECT i.*, inv.invoice_number, inv.due_date, inv.yield_rate,
            b.company_name as buyer_name, b.category, b.credit_score
     FROM investments i
     JOIN invoices inv ON i.invoice_id = inv.id
     JOIN buyers b ON inv.buyer_id = b.id
     WHERE i.investor_id = ?`,
    [investorId],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });

      const investments = rows || [];

      if (investments.length === 0) {
        return res.json({
          dealCount: 0,
          sectorData: [],
          yieldData: [],
          monthlyReturns: [],
          timeline: []
        });
      }

      // Sector allocation pie chart
      const sectorMap = {};
      investments.forEach(inv => {
        const sector = inv.category || 'private';
        sectorMap[sector] = (sectorMap[sector] || 0) + (inv.amount || 0);
      });
      const sectorData = Object.entries(sectorMap).map(([name, value]) => ({ 
        name: name.charAt(0).toUpperCase() + name.slice(1), 
        value 
      }));

      // Yield distribution bar chart
      const yieldBuckets = { '8-10%': 0, '10-12%': 0, '12-15%': 0, '15%+': 0 };
      investments.forEach(inv => {
        const y = inv.yield_rate || 10;
        if (y < 10) yieldBuckets['8-10%'] += inv.amount;
        else if (y < 12) yieldBuckets['10-12%'] += inv.amount;
        else if (y < 15) yieldBuckets['12-15%'] += inv.amount;
        else yieldBuckets['15%+'] += inv.amount;
      });
      const yieldData = Object.entries(yieldBuckets)
        .filter(([_, v]) => v > 0)
        .map(([range, amount]) => ({ range, amount }));

      // Monthly returns projection (next 6 months)
      const months = [];
      const now = new Date();
      for (let i = 0; i < 6; i++) {
        const d = new Date(now.getFullYear(), now.getMonth() + i, 1);
        months.push(d.toLocaleString('default', { month: 'short', year: '2-digit' }));
      }
      const monthlyReturns = months.map((month, idx) => {
        const returns = investments.reduce((sum, inv) => {
          const due = new Date(inv.due_date);
          const dueMonth = due.getMonth() + (due.getFullYear() - now.getFullYear()) * 12;
          const currentMonth = now.getMonth() + idx;
          if (dueMonth === currentMonth) {
            return sum + (parseFloat(inv.expected_return) || 0);
          }
          return sum;
        }, 0);
        return { month, returns };
      });

      // Timeline (last 5 investments)
      const timeline = investments.slice(0, 5).map(inv => ({
        name: inv.invoice_number || `INV-${inv.id}`,
        amount: inv.amount || 0,
        return: parseFloat(inv.expected_return) || 0
      }));

      res.json({
        dealCount: investments.length,
        sectorData,
        yieldData,
        monthlyReturns,
        timeline
      });
    }
  );
});

// ========== INVESTMENT STATS (unchanged) ==========
router.get('/stats', authenticateToken, (req, res) => {
  db.get(
    `SELECT 
      COUNT(*) as total_investments,
      COALESCE(SUM(amount), 0) as total_invested,
      COALESCE(SUM(expected_return), 0) as total_expected_return,
      COUNT(CASE WHEN status = 'active' THEN 1 END) as active_count,
      COUNT(CASE WHEN status = 'matured' THEN 1 END) as matured_count
     FROM investments WHERE investor_id = ?`,
    [req.user.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(row || {});
    }
  );
});

module.exports = router;