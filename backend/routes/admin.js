const express = require('express');
const db = require('../database');
const contract = require('../smartContractEngine');
const { auth, adminOnly } = require('../middleware/auth');
const router = express.Router();

router.get('/stats', auth, adminOnly, (req, res) => {
  db.get('SELECT COUNT(*) as total_users FROM users', [], (err, u) => {
    db.get('SELECT COUNT(*) as total_invoices, SUM(amount) as total_volume FROM invoices', [], (err, i) => {
      db.get('SELECT COUNT(*) as ledger_entries FROM ledger', [], (err, l) => {
        res.json({ users: u, invoices: i, ledger: l });
      });
    });
  });
});

router.get('/invoices', auth, adminOnly, (req, res) => {
  db.all(`SELECT i.*, b.company_name as buyer_name, u.name as msme_name FROM invoices i JOIN buyers b ON i.buyer_id = b.id JOIN users u ON i.msme_id = u.id ORDER BY i.created_at DESC`, [], (err, rows) => res.json(rows));
});

router.get('/users', auth, adminOnly, (req, res) => {
  db.all('SELECT id, name, email, role, wallet_balance, created_at FROM users ORDER BY created_at DESC', [], (err, rows) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    res.json(rows || []);
  });
});

router.put('/invoices/:id/verify', auth, adminOnly, (req, res) => {
  db.run(`UPDATE invoices SET status = 'verified', buyer_accepted = 1, cersai_registered = 1 WHERE id = ? AND status = 'pending'`, [req.params.id], function(err) {
    if (this.changes === 0) return res.status(404).json({ message: 'Not found' });
    res.json({ message: 'Verified & CERSAI registered' });
  });
});

// Full payout — existing, untouched
router.post('/simulate-payment', auth, adminOnly, async (req, res) => {
  try {
    const { invoice_id } = req.body;
    const result = await contract.distributePayout(invoice_id, req.user.id);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// NEW: Partial/default payout — platform absorbs loss first
router.post('/simulate-default', auth, adminOnly, async (req, res) => {
  try {
    const { invoice_id, recovery_percentage } = req.body;
    const result = await contract.distributePayoutWithLoss(invoice_id, req.user.id, recovery_percentage);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.get('/ledger', auth, adminOnly, (req, res) => {
  db.all('SELECT * FROM ledger ORDER BY id DESC LIMIT 50', [], (err, rows) => res.json(rows));
});

module.exports = router;