const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const db = require('../database');
const contract = require('../smartContractEngine');

// ========== ADMIN-ONLY MIDDLEWARE ==========
const adminOnly = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
};

// ========== AUTO-INVEST RULES CRUD (user-facing, unchanged behavior) ==========

// GET /api/auto-invest-rules/rules
router.get('/rules', auth, (req, res) => {
  db.all(
    'SELECT * FROM auto_invest_rules WHERE investor_id = ? ORDER BY created_at DESC',
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// POST /api/auto-invest-rules/rules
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

// DELETE /api/auto-invest-rules/rules/:id
router.delete('/rules/:id', auth, (req, res) => {
  db.run(
    'DELETE FROM auto_invest_rules WHERE id = ? AND investor_id = ?',
    [req.params.id, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Rule deleted' });
    }
  );
});

// GET /api/auto-invest-rules/logs
router.get('/logs', auth, (req, res) => {
  db.all(
    `SELECT ail.*, air.name as rule_name 
     FROM auto_invest_logs ail
     LEFT JOIN auto_invest_rules air ON ail.rule_id = air.id
     WHERE ail.investor_id = ? 
     ORDER BY ail.created_at DESC LIMIT 50`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// ========== AUTO-SELL RULES CRUD (user-facing, unchanged behavior) ==========

// GET /api/auto-invest-rules/sell-rules
router.get('/sell-rules', auth, (req, res) => {
  db.all(
    `SELECT asr.*, i.invoice_id, inv.invoice_number, b.company_name as buyer_name, 
            i.amount as invested_amount, i.purchase_date, i.status as investment_status
     FROM auto_sell_rules asr 
     JOIN investments i ON asr.investment_id = i.id 
     JOIN invoices inv ON i.invoice_id = inv.id 
     JOIN buyers b ON inv.buyer_id = b.id
     WHERE asr.investor_id = ? 
     ORDER BY asr.created_at DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// POST /api/auto-invest-rules/sell-rules
router.post('/sell-rules', auth, (req, res) => {
  const { investment_id, target_discount_rate, min_days_held } = req.body;

  // Verify investment belongs to investor and is active
  db.get(
    'SELECT * FROM investments WHERE id = ? AND investor_id = ? AND status = "active"',
    [investment_id, req.user.id],
    (err, inv) => {
      if (err || !inv) return res.status(400).json({ error: 'Invalid investment' });

      // Check for existing active rule on this investment
      db.get(
        'SELECT id FROM auto_sell_rules WHERE investment_id = ? AND investor_id = ? AND status = "active"',
        [investment_id, req.user.id],
        (err, existing) => {
          if (err) return res.status(500).json({ error: err.message });
          if (existing) return res.status(409).json({ error: 'Auto-sell rule already exists for this investment' });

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
    }
  );
});

// DELETE /api/auto-invest-rules/sell-rules/:id
router.delete('/sell-rules/:id', auth, (req, res) => {
  db.run(
    'DELETE FROM auto_sell_rules WHERE id = ? AND investor_id = ?',
    [req.params.id, req.user.id],
    function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.json({ message: 'Rule deleted' });
    }
  );
});

// GET /api/auto-invest-rules/sell-logs
router.get('/sell-logs', auth, (req, res) => {
  db.all(
    `SELECT asl.*, asr.target_discount_rate, asr.min_days_held
     FROM auto_sell_logs asl
     JOIN auto_sell_rules asr ON asl.rule_id = asr.id
     WHERE asl.investor_id = ?
     ORDER BY asl.created_at DESC LIMIT 50`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: err.message });
      res.json(rows || []);
    }
  );
});

// ========== AUTO-INVEST EXECUTION ENGINE ==========

/**
 * processAutoInvest — fires when admin marks an invoice "live"
 * Sequential for...of with await. Every rule produces exactly one log row.
 * Idempotent: contract.invest() ALREADY_INVESTED guard + pre-check prevents double-invest.
 */
async function processAutoInvest(invoiceId) {
  // 1. Fetch invoice with buyer category (joined from buyers table)
  const invoice = await contract.dbGet(
    `SELECT i.*, b.category as buyer_category
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     WHERE i.id = ?`,
    [invoiceId]
  );

  if (!invoice) throw new Error('Invoice not found');
  if (invoice.status !== 'live') throw new Error('Invoice not live');

  // 2. Fetch all active rules sorted by created_at ASC (FCFS)
  const rules = await contract.dbAll(
    `SELECT * FROM auto_invest_rules WHERE status = 'active' ORDER BY created_at ASC`,
    []
  );

  const results = [];

  // 3. Sequential processing — NEVER .forEach or .map on async
  for (const rule of rules) {
    let logStatus = 'skipped';
    let logReason = null;
    let investedAmount = 0;

    try {
      // Check 1: rule status === 'active'
      if (rule.status !== 'active') {
        logReason = 'rule_inactive';
      }
      // Check 2: category matches (invoices has no category; buyers.category is source of truth)
      else {
        const ruleCategories = (rule.categories || '').split(',').map(c => c.trim()).filter(Boolean);
        if (!ruleCategories.includes(invoice.buyer_category)) {
          logReason = 'category_mismatch';
        }
        // Check 3: invoice.yield_rate >= rule.min_yield
        else if (invoice.yield_rate < rule.min_yield) {
          logReason = 'yield_too_low';
        }
        // Check 4: investor has no existing investment on this invoice
        else {
          const existing = await contract.dbGet(
            'SELECT id FROM investments WHERE investor_id = ? AND invoice_id = ?',
            [rule.investor_id, invoiceId]
          );
          if (existing) {
            logReason = 'already_invested';
          }
          // Check 5: investor wallet covers the amount
          else {
            const investor = await contract.dbGet(
              'SELECT wallet_balance FROM users WHERE id = ?',
              [rule.investor_id]
            );
            if (!investor || parseFloat(investor.wallet_balance || 0) <= 0) {
              logReason = 'insufficient_wallet';
            }
            else {
              // 4. Amount = MIN(rule.max_amount_per_deal, fresh available_amount, wallet_balance)
              const freshInvoice = await contract.dbGet(
                'SELECT available_amount FROM invoices WHERE id = ?',
                [invoiceId]
              );
              const available = parseFloat(freshInvoice?.available_amount || 0);
              const walletBal = parseFloat(investor.wallet_balance || 0);
              const maxPerDeal = parseFloat(rule.max_amount_per_deal || 0);

              if (available <= 0) {
                logReason = 'sold_out';
              }
              else {
                const amount = Math.min(maxPerDeal, available, walletBal);

                if (amount <= 0) {
                  logReason = 'insufficient_wallet';
                }
                else {
                  // 5. Call EXISTING contract.invest() — never reimplement debit/insert/update
                  try {
                    const result = await contract.invest(invoiceId, rule.investor_id, amount, walletBal);
                    logStatus = 'success';
                    investedAmount = amount;
                    logReason = null;
                  } catch (investErr) {
                    logStatus = 'error';
                    // Extract clean reason from contract error message
                    logReason = investErr.message.includes(':') 
                      ? investErr.message.split(':')[1].trim() 
                      : investErr.message;
                  }
                }
              }
            }
          }
        }
      }
    } catch (err) {
      logStatus = 'error';
      logReason = err.message;
    }

    // 6. Log every rule outcome — exactly one row per rule per invoice-live event
    await contract.dbRun(
      `INSERT INTO auto_invest_logs (rule_id, investor_id, invoice_id, amount, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, datetime('now'))`,
      [rule.id, rule.investor_id, invoiceId, investedAmount, logStatus, logReason]
    );

    results.push({
      rule_id: rule.id,
      investor_id: rule.investor_id,
      status: logStatus,
      reason: logReason,
      amount: investedAmount
    });
  }

  return {
    invoice_id: invoiceId,
    processed: rules.length,
    matched: results.filter(r => r.status === 'success').length,
    results
  };
}

// POST /api/auto-invest-rules/run-invest — Admin only, system-wide
router.post('/run-invest', auth, adminOnly, async (req, res) => {
  try {
    const { invoice_id } = req.body;
    if (!invoice_id) {
      return res.status(400).json({ error: 'invoice_id is required' });
    }

    const result = await processAutoInvest(parseInt(invoice_id));
    res.json(result);
  } catch (err) {
    console.error('[AUTO-INVEST] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ========== AUTO-SELL EXECUTION ENGINE ==========

/**
 * processAutoSell — runs on schedule + manual trigger
 * Sequential for...of with await. Hybrid: rule stays active, per-investment tracked via auto_sell_logs.
 * All listing actions go through EXISTING contract.listOnSecondaryMarket().
 */
async function processAutoSell() {
  // 1. Fetch all active auto-sell rules where linked investment.status = 'active'
  const rules = await contract.dbAll(
    `SELECT asr.*, i.amount, i.purchase_date, i.invoice_id, i.status as investment_status
     FROM auto_sell_rules asr
     JOIN investments i ON asr.investment_id = i.id
     WHERE asr.status = 'active' AND i.status = 'active'
     ORDER BY asr.created_at ASC`,
    []
  );

  const results = [];

  // 2. Sequential processing — NEVER .forEach or .map on async
  for (const rule of rules) {
    let logStatus = 'skipped';
    let logReason = null;
    let askingPrice = null;

    try {
      // Check 1: days held >= rule.min_days_held
      const purchaseDate = new Date(rule.purchase_date);
      const daysHeld = Math.floor((Date.now() - purchaseDate.getTime()) / (1000 * 60 * 60 * 24));

      if (daysHeld < rule.min_days_held) {
        logReason = 'not_enough_days';
      }
      // Check 2: invoice hasn't matured/been paid out (recheck at execution time)
      else {
        const freshInvoice = await contract.dbGet(
          'SELECT status FROM invoices WHERE id = ?',
          [rule.invoice_id]
        );
        if (!freshInvoice || freshInvoice.status === 'paid') {
          logReason = 'invoice_paid';
        }
        // Check 3: no active listing already exists for this investment
        else {
          const existingListing = await contract.dbGet(
            'SELECT id FROM secondary_listings WHERE investment_id = ? AND status = "active"',
            [rule.investment_id]
          );
          if (existingListing) {
            logReason = 'already_listed';
          }
          // Check 4: hybrid guard — this investment was never auto-sold before
          else {
            const alreadyAutoSold = await contract.dbGet(
              'SELECT id FROM auto_sell_logs WHERE rule_id = ? AND investment_id = ? AND status = "success"',
              [rule.id, rule.investment_id]
            );
            if (alreadyAutoSold) {
              logReason = 'already_auto_sold';
            }
            else {
              // 3. Calculate asking_price = investment.amount * (1 - target_discount_rate / 100)
              askingPrice = rule.amount * (1 - (rule.target_discount_rate / 100));

              // 4. Call EXISTING contract.listOnSecondaryMarket()
              // Signature: (investmentId, sellerId, saleAmount, askingPrice)
              try {
                const result = await contract.listOnSecondaryMarket(
                  rule.investment_id,
                  rule.investor_id,
                  rule.amount,      // full amount only
                  askingPrice
                );
                logStatus = 'success';
                logReason = null;
              } catch (listErr) {
                logStatus = 'error';
                logReason = listErr.message.includes(':')
                  ? listErr.message.split(':')[1].trim()
                  : listErr.message;
              }
            }
          }
        }
      }
    } catch (err) {
      logStatus = 'error';
      logReason = err.message;
    }

    // 5. Log every attempt (success/skip/reason) to auto_sell_logs
    await contract.dbRun(
      `INSERT INTO auto_sell_logs (rule_id, investment_id, investor_id, invoice_id, amount, asking_price, status, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [rule.id, rule.investment_id, rule.investor_id, rule.invoice_id, rule.amount, askingPrice, logStatus, logReason]
    );

    results.push({
      rule_id: rule.id,
      investment_id: rule.investment_id,
      investor_id: rule.investor_id,
      status: logStatus,
      reason: logReason,
      asking_price: askingPrice
    });
  }

  return {
    processed: rules.length,
    listed: results.filter(r => r.status === 'success').length,
    results
  };
}

// POST /api/auto-invest-rules/run-sell — Admin only, system-wide
router.post('/run-sell', auth, adminOnly, async (req, res) => {
  try {
    const result = await processAutoSell();
    res.json(result);
  } catch (err) {
    console.error('[AUTO-SELL] Error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ========== HOURLY CRON FOR AUTO-SELL ==========
// Runs every hour automatically. Logs to console for observability.
setInterval(async () => {
  try {
    console.log(`[CRON ${new Date().toISOString()}] Running auto-sell check...`);
    const result = await processAutoSell();
    console.log(`[CRON ${new Date().toISOString()}] Auto-sell complete: ${result.processed} rules checked, ${result.listed} listed, ${result.results.filter(r => r.status === 'skipped').length} skipped`);
  } catch (err) {
    console.error(`[CRON ${new Date().toISOString()}] Auto-sell failed:`, err.message);
  }
}, 60 * 60 * 1000); // 3600000ms = 1 hour

// Expose engine functions so other routes can trigger them without changing server.js mounts
router.processAutoInvest = processAutoInvest;
router.processAutoSell = processAutoSell;

module.exports = router;