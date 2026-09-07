const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth } = require('../middleware/auth');

router.get('/transactions', auth, (req, res) => {
  db.all(
    'SELECT * FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 100',
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows || []);
    }
  );
});

router.get('/balance', auth, (req, res) => {
  db.get(
    'SELECT wallet_balance FROM users WHERE id = ?',
    [req.user.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json({ balance: row?.wallet_balance || 0 });
    }
  );
});

// ─── ADD FUNDS ────────────────────────────────────────────────────────────

function generateReferenceId() {
  return Math.floor(100000000000 + Math.random() * 900000000000);
}

function ensureUniqueReferenceId(callback, attempts = 0) {
  const refId = generateReferenceId();
  db.get(
    'SELECT 1 FROM wallet_transactions WHERE reference_id = ? LIMIT 1',
    [refId],
    (err, row) => {
      if (err) return callback(err);
      if (row && attempts < 10) {
        return ensureUniqueReferenceId(callback, attempts + 1);
      }
      callback(null, refId);
    }
  );
}

router.post('/add-funds', auth, (req, res) => {
  const userId = req.user.id;
  const userRole = req.user.role;

  if (userRole === 'platform') {
    return res.status(403).json({ error: 'Platform account cannot use this endpoint.' });
  }

  const { amount, payment_method } = req.body;
  if (typeof amount !== 'number' || typeof payment_method !== 'string') {
    return res.status(400).json({ error: 'Invalid request body. Required: amount (number), payment_method (string).' });
  }
  if (amount < 100 || amount > 500000) {
    return res.status(400).json({ error: 'Amount must be between ₹100 and ₹5,00,000.' });
  }
  const validMethods = ['upi', 'card', 'netbanking'];
  if (!validMethods.includes(payment_method)) {
    return res.status(400).json({ error: 'Invalid payment method.' });
  }

  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  db.get(
    `SELECT COUNT(*) as count FROM wallet_transactions
     WHERE user_id = ? AND category = 'deposit' AND created_at > ?`,
    [userId, oneDayAgo],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (row.count >= 3) {
        return res.status(429).json({ error: 'Daily top-up limit reached (3 per day).' });
      }

      const threeSecondsAgo = new Date(Date.now() - 3000).toISOString();
      db.get(
        `SELECT 1 FROM wallet_transactions
         WHERE user_id = ? AND category = 'deposit' AND created_at > ?
         LIMIT 1`,
        [userId, threeSecondsAgo],
        (err, dupRow) => {
          if (err) return res.status(500).json({ error: 'Database error' });
          if (dupRow) {
            return res.status(409).json({ error: 'Duplicate request detected, please wait a moment.' });
          }

          ensureUniqueReferenceId((err, referenceId) => {
            if (err) return res.status(500).json({ error: 'Database error' });

            db.serialize(() => {
              db.run('BEGIN TRANSACTION');

              db.run(
                'UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?',
                [amount, userId],
                function (updateErr) {
                  if (updateErr) {
                    db.run('ROLLBACK');
                    return res.status(500).json({ error: 'Database error' });
                  }

                  const methodLabels = {
                    upi: 'Wallet top-up via UPI',
                    card: 'Wallet top-up via Card',
                    netbanking: 'Wallet top-up via Net Banking'
                  };

                  db.run(
                    `INSERT INTO wallet_transactions
                     (user_id, type, amount, balance_after, description, category, reference_id)
                     VALUES (?, 'credit', ?, (SELECT wallet_balance FROM users WHERE id = ?), ?, 'deposit', ?)`,
                    [userId, amount, userId, methodLabels[payment_method], referenceId],
                    function (insertErr) {
                      if (insertErr) {
                        db.run('ROLLBACK');
                        return res.status(500).json({ error: 'Database error' });
                      }

                      db.get(
                        'SELECT wallet_balance FROM users WHERE id = ?',
                        [userId],
                        (err, userRow) => {
                          if (err) {
                            db.run('ROLLBACK');
                            return res.status(500).json({ error: 'Database error' });
                          }

                          db.run('COMMIT', (commitErr) => {
                            if (commitErr) {
                              db.run('ROLLBACK');
                              return res.status(500).json({ error: 'Database error' });
                            }
                            res.json({
                              new_balance: userRow.wallet_balance,
                              reference_id: 'PAY-' + referenceId,
                              amount,
                              payment_method
                            });
                          });
                        }
                      );
                    }
                  );
                }
              );
            });
          });
        }
      );
    }
  );
});

module.exports = router;
