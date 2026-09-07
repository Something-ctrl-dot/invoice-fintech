const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const db = require('../database');

// ========== AUTO-INVEST RULES ==========

// GET /api/auto-invest/rules
router.get('/rules', auth, (req, res) => {
  db.all('SELECT * FROM auto_invest_rules WHERE investor_id = ? ORDER BY created_at DESC', [req.user.id], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows || []);
  });
});

// POST /api/auto-invest/rules
router.post('/rules', auth, (req, res) => {
  const { name, min_yield, max_amount_per_deal, categories } = req.body;
  db.run(
    'INSERT INTO auto_invest_rules (investor_id, name, min_yield, max_amount_per_deal, categories) VALUES (?, ?, ?, ?, ?)',
    [req.user.id, name || 'Rule', min_yield || 12, max_amount_per_deal || 25000, categories || 'psu,bluechip,private'],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ id: this.lastID, message: 'Rule created' });
    }
  );
});

// DELETE /api/auto-invest/rules/:id
router.delete('/rules/:id', auth, (req, res) => {
  db.run('DELETE FROM auto_invest_rules WHERE id = ? AND investor_id = ?', [req.params.id, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Rule deleted' });
  });
});

// GET /api/auto-invest/logs
router.get('/logs', auth, (req, res) => {
  db.all(
    'SELECT * FROM auto_invest_logs WHERE investor_id = ? ORDER BY created_at DESC LIMIT 20',
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// ========== AUTO-SELL RULES ==========

// GET /api/auto-sell/rules
router.get('/sell-rules', auth, (req, res) => {
  db.all(
    `SELECT asr.*, i.invoice_id, inv.invoice_number, inv.buyer_name, i.amount as invested_amount, i.purchase_date
     FROM auto_sell_rules asr 
     JOIN investments i ON asr.investment_id = i.id 
     JOIN invoices inv ON i.invoice_id = inv.id 
     WHERE asr.investor_id = ? ORDER BY asr.created_at DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// POST /api/auto-sell/rules
router.post('/sell-rules', auth, (req, res) => {
  const { investment_id, target_discount_rate, min_days_held } = req.body;
  
  // Verify investment belongs to investor
  db.get('SELECT * FROM investments WHERE id = ? AND investor_id = ? AND status = "active"', 
    [investment_id, req.user.id], 
    (err, inv) => {
      if (err || !inv) return res.status(400).json({ error: 'Invalid investment' });
      
      db.run(
        'INSERT INTO auto_sell_rules (investment_id, investor_id, target_discount_rate, min_days_held) VALUES (?, ?, ?, ?)',
        [investment_id, req.user.id, target_discount_rate || 5, min_days_held || 7],
        function(err) {
          if (err) return res.status(500).json({ error: err.message });
          res.json({ id: this.lastID, message: 'Auto-sell rule created' });
        }
      );
    }
  );
});

// DELETE /api/auto-sell/rules/:id
router.delete('/sell-rules/:id', auth, (req, res) => {
  db.run('DELETE FROM auto_sell_rules WHERE id = ? AND investor_id = ?', [req.params.id, req.user.id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.json({ message: 'Rule deleted' });
  });
});

// POST /api/auto-sell/run - Execute auto-sell checks
router.post('/run-sell', auth, (req, res) => {
  db.all(
    `SELECT asr.*, i.amount, i.purchase_date, i.invoice_id, inv.yield_rate
     FROM auto_sell_rules asr 
     JOIN investments i ON asr.investment_id = i.id 
     JOIN invoices inv ON i.invoice_id = inv.id 
     WHERE asr.investor_id = ? AND asr.status = 'active' AND i.status = 'active'`,
    [req.user.id],
    (err, rules) => {
      if (err) return res.status(500).json({ error: err.message });
      if (!rules || rules.length === 0) return res.json({ processed: 0, message: 'No active rules' });
      
      let processed = 0;
      let remaining = rules.length;
      
      const checkDone = () => {
        remaining--;
        if (remaining <= 0) {
          res.json({ processed, message: `Auto-sell listed ${processed} investments` });
        }
      };
      
      rules.forEach(rule => {
        const daysHeld = Math.floor((new Date() - new Date(rule.purchase_date)) / (1000 * 60 * 60 * 24));
        
        if (daysHeld >= rule.min_days_held) {
          // Check if already listed
          db.get('SELECT id FROM secondary_market WHERE investment_id = ?', [rule.investment_id], (err, existing) => {
            if (err || existing) {
              checkDone();
              return;
            }
            
            const askingPrice = rule.amount * (1 - (rule.target_discount_rate / 100));
            const daysToMaturity = Math.ceil((new Date(inv.due_date) - new Date()) / (1000 * 60 * 60 * 24));
            
            db.run(
              `INSERT INTO secondary_market 
               (investment_id, seller_id, invoice_id, original_amount, sale_amount, asking_price, discount_rate, yield_rate, days_to_maturity, status, created_at) 
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', datetime('now'))`,
              [rule.investment_id, rule.investor_id, rule.invoice_id, rule.amount, rule.amount, askingPrice, rule.target_discount_rate, rule.yield_rate || 10, daysToMaturity],
              function(err) {
                if (!err) {
                  db.run("UPDATE investments SET status = 'listed' WHERE id = ?", [rule.investment_id]);
                  db.run("UPDATE auto_sell_rules SET status = 'executed' WHERE id = ?", [rule.id]);
                  processed++;
                }
                checkDone();
              }
            );
          });
        } else {
          checkDone();
        }
      });
    }
  );
});

module.exports = router;
