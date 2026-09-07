const express = require('express');
const db = require('../database');
const router = express.Router();

// Trust label derived from score — same logic everywhere, single source
function getTrustLabel(score, totalPaid) {
  if (totalPaid === 0 || score === null || score === undefined) return 'New / Unproven';
  if (score >= 80) return 'Trusted Payer';
  if (score >= 50) return 'Building Trust';
  return 'New / Unproven';
}

// GET /api/buyers — public list with trust labels (for dropdowns, marketplace cards)
router.get('/', (req, res) => {
  db.all(
    `SELECT id, company_name, category, credit_score, gst_number FROM buyers ORDER BY company_name`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });

      // For each buyer, compute paid stats to derive trust label
      const promises = rows.map(buyer => new Promise((resolve, reject) => {
        db.get(
          `SELECT
             COUNT(DISTINCT i.id) as total_paid
           FROM invoices i
           WHERE i.buyer_id = ? AND i.status = 'paid'`,
          [buyer.id],
          (err2, stats) => {
            if (err2) return reject(err2);
            resolve({
              id: buyer.id,
              company_name: buyer.company_name,
              category: buyer.category,
              credit_score: buyer.credit_score,
              gst_number: buyer.gst_number,
              trust_label: getTrustLabel(buyer.credit_score, stats.total_paid || 0)
            });
          }
        );
      }));

      Promise.all(promises)
        .then(results => res.json(results))
        .catch(e => res.status(500).json({ error: e.message }));
    }
  );
});

// GET /api/buyers/:id/profile — public, no auth, read-only
router.get('/:id/profile', (req, res) => {
  const buyerId = req.params.id;

  db.get(
    'SELECT id, company_name, category, credit_score FROM buyers WHERE id = ?',
    [buyerId],
    (err, buyer) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (!buyer) return res.status(404).json({ error: 'Buyer not found' });

      db.get(
        `SELECT
           COUNT(DISTINCT i.id) as total_paid,
           COUNT(DISTINCT CASE
             WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') <= DATE(i.due_date)
             THEN i.id
           END) as on_time_count,
           COUNT(DISTINCT CASE
             WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') > DATE(i.due_date)
             THEN i.id
           END) as late_count
         FROM invoices i
         LEFT JOIN ledger l ON i.id = l.invoice_id AND l.transaction_type IN ('PAYOUT', 'PAYOUT_WITH_LOSS')
         WHERE i.buyer_id = ? AND i.status = 'paid'`,
        [buyerId],
        (err2, stats) => {
          if (err2) return res.status(500).json({ error: 'Stats query failed' });

          const totalPaid = stats.total_paid || 0;
          const onTime = stats.on_time_count || 0;
          const late = stats.late_count || 0;
          const onTimePct = totalPaid > 0 ? Math.round((onTime / totalPaid) * 100) : null;

          res.json({
            id: buyer.id,
            company_name: buyer.company_name,
            category: buyer.category,
            credit_score: buyer.credit_score,
            trust_label: getTrustLabel(buyer.credit_score, totalPaid),
            total_paid: totalPaid,
            on_time_count: onTime,
            late_count: late,
            on_time_percentage: onTimePct
          });
        }
      );
    }
  );
});

module.exports = router;