const express = require('express');
const db = require('../database');
const router = express.Router();

// ─── Helpers ────────────────────────────────────────────────────────────────

function maskInvoiceNumber(num) {
  if (!num || typeof num !== 'string' || num.length <= 8) return num || '—';
  return num.slice(0, 3) + '****' + num.slice(-3);
}

function anonymizeUserId(id) {
  return id ? `User #${id}` : '—';
}

// ─── GET /api/public/stats ──────────────────────────────────────────────────
// Platform-wide aggregates. No personal data. Strictly SELECT.
router.get('/stats', (req, res) => {
  const stats = {
    total_invoices_funded: 0,
    total_amount_funded: 0,
    total_paid_out: 0,
    on_time_payment_rate: null,
    total_investors: 0,
    total_msme: 0
  };

  // 1) Invoices funded / paid
  db.get(
    `SELECT COUNT(*) as cnt, COALESCE(SUM(amount), 0) as total
     FROM invoices WHERE status IN ('funded', 'paid')`,
    [],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Stats query failed (invoices)' });
      stats.total_invoices_funded = row.cnt;
      stats.total_amount_funded = row.total;

      // 2) Total paid out to investors (matured investments)
      db.get(
        `SELECT COALESCE(SUM(amount + expected_return), 0) as total
         FROM investments WHERE status = 'matured'`,
        [],
        (err2, row2) => {
          if (err2) return res.status(500).json({ error: 'Stats query failed (payouts)' });
          stats.total_paid_out = row2.total;

          // 3) On-time payment rate (ledger-based, day-level UTC)
          db.get(
            `SELECT
               COUNT(DISTINCT i.id) as total_paid,
               COUNT(DISTINCT CASE
                 WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') <= DATE(i.due_date)
                 THEN i.id
               END) as on_time_count
             FROM invoices i
             LEFT JOIN ledger l ON i.id = l.invoice_id AND l.transaction_type = 'INVOICE_PAID'
             WHERE i.status = 'paid'`,
            [],
            (err3, row3) => {
              if (err3) return res.status(500).json({ error: 'Stats query failed (on-time)' });
              if (row3.total_paid > 0) {
                stats.on_time_payment_rate = Math.round((row3.on_time_count / row3.total_paid) * 100);
              }

              // 4) Total investors (distinct, ever funded)
              db.get(
                `SELECT COUNT(DISTINCT investor_id) as cnt FROM investments`,
                [],
                (err4, row4) => {
                  if (err4) return res.status(500).json({ error: 'Stats query failed (investors)' });
                  stats.total_investors = row4.cnt;

                  // 5) Total MSMEs
                  db.get(
                    `SELECT COUNT(*) as cnt FROM users WHERE role = 'msme'`,
                    [],
                    (err5, row5) => {
                      if (err5) return res.status(500).json({ error: 'Stats query failed (msme)' });
                      stats.total_msme = row5.cnt;
                      res.json(stats);
                    }
                  );
                }
              );
            }
          );
        }
      );
    }
  );
});

// ─── GET /api/public/ledger ─────────────────────────────────────────────────
// Public blockchain ledger feed. Paginated. Anonymized. No auth.
router.get('/ledger', (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
  const offset = (page - 1) * limit;

  db.get(`SELECT COUNT(*) as total FROM ledger`, [], (err, countRow) => {
    if (err) return res.status(500).json({ error: 'Ledger count failed' });

    db.all(
      `SELECT id, hash, previous_hash, transaction_type, invoice_id, blockchain_anchored,
              from_user_id, to_user_id, amount, timestamp, created_at
       FROM ledger
       ORDER BY timestamp DESC, id DESC
       LIMIT ? OFFSET ?`,
      [limit, offset],
      (err2, rows) => {
        if (err2) return res.status(500).json({ error: 'Ledger query failed' });

        const entries = rows.map(r => ({
          id: r.id,
          hash: r.hash,
          previous_hash: r.previous_hash,
          type: r.transaction_type,
        blockchain_anchored: r.blockchain_anchored,
          invoice_id: r.invoice_id,
          from: anonymizeUserId(r.from_user_id),
          to: anonymizeUserId(r.to_user_id),
          amount: r.amount,
          timestamp: r.timestamp,
          created_at: r.created_at
        }));

        res.json({
          entries,
          pagination: {
            page,
            limit,
            total: countRow.total,
            total_pages: Math.ceil(countRow.total / limit)
          }
        });
      }
    );
  });
});

// ─── GET /api/public/invoices ───────────────────────────────────────────────
// Funded/paid invoice list. Masked numbers. Buyer company names only.
router.get('/invoices', (req, res) => {
  db.all(
    `SELECT
       i.id,
       i.invoice_number,
       b.company_name as buyer_name,
       i.amount,
       i.status,
       i.due_date,
       i.created_at,
       CASE
         WHEN i.status != 'paid' THEN NULL
         WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') <= DATE(i.due_date) THEN 1
         ELSE 0
       END as paid_on_time
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     LEFT JOIN ledger l ON i.id = l.invoice_id AND l.transaction_type = 'INVOICE_PAID'
     WHERE i.status IN ('funded', 'paid')
     ORDER BY i.created_at DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Invoice query failed' });

      const invoices = rows.map(r => ({
        id: r.id,
        invoice_number: maskInvoiceNumber(r.invoice_number),
        buyer_name: r.buyer_name,
        amount: r.amount,
        status: r.status,
        due_date: r.due_date,
        created_at: r.created_at,
        paid_on_time: r.paid_on_time
      }));

      res.json(invoices);
    }
  );
});

module.exports = router;