const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth: authenticateToken, adminOnly } = require('../middleware/auth');
const crypto = require('crypto');
const multer = require('multer');
const fs = require('fs');
const contract = require('../smartContractEngine');
const { createNotification } = require('../helpers/notifications');
const autoInvest = require('./autoInvestRules');

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, 'uploads/invoices/'),
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${crypto.randomBytes(8).toString('hex')}-${file.originalname}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// ========== MSME: UPLOAD INVOICE ==========
router.post('/', authenticateToken, upload.single('document'), async (req, res) => {
  try {
    const { invoice_number, buyer_gst, amount, due_date, irn, recourse_type } = req.body;
    const msme_id = req.user.id;
    const document = req.file;

    if (!document) return res.status(400).json({ error: 'Invoice document (PDF/Image) is mandatory' });

    const buyerRow = await new Promise((resolve, reject) => {
      db.get('SELECT id FROM buyers WHERE gst_number = ?', [buyer_gst], (err, row) => {
        if (err) return reject(err);
        resolve(row);
      });
    });

    if (!buyerRow) {
      if (req.file) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Buyer not found for the provided GST number' });
    }

    const result = await contract.registerInvoice({
      msme_id,
      buyer_id: buyerRow.id,
      buyer_gst,
      invoice_number,
      amount,
      due_date,
      irn,
      recourse_type: recourse_type || 'non_recourse'
    });

    if (document) {
      const fileHash = crypto.createHash('sha256').update(fs.readFileSync(document.path)).digest('hex');
      db.run('INSERT INTO invoice_documents (invoice_id, file_name, file_path, file_hash) VALUES (?, ?, ?, ?)',
        [result.invoiceId, document.originalname, document.path, fileHash]);
    }

    res.status(201).json({
      ...result,
      status: 'pending',
      due_date,
      message: 'Invoice uploaded. Buyer confirmation required.'
    });

  } catch (err) {
    if (req.file) fs.unlinkSync(req.file.path);
    console.log('Upload error:', err.message);
    const status = err.message.startsWith('DUPLICATE') ? 409 : 400;
    res.status(status).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== MSME: MY INVOICES ==========
router.get('/my', authenticateToken, (req, res) => {
  db.all(
    `SELECT i.*, b.company_name as buyer_name FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id WHERE i.msme_id = ? ORDER BY i.created_at DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

// ========== INVESTOR: MARKETPLACE (with platform stake info) ==========
router.get('/marketplace', authenticateToken, (req, res) => {
  db.all(
    `SELECT i.*, b.company_name as buyer_name, b.credit_score, b.category,
            COALESCE(SUM(CASE WHEN inv.is_platform_stake = 1 THEN inv.amount ELSE 0 END), 0) as platform_stake_amount
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     LEFT JOIN investments inv ON i.id = inv.invoice_id AND inv.status = 'active'
     WHERE i.status IN ('verified', 'live') AND i.available_amount > 0
     GROUP BY i.id
     ORDER BY i.created_at DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

// ========== ADMIN: ALL INVOICES ==========
router.get('/', authenticateToken, adminOnly, (req, res) => {
  db.all(
    `SELECT i.*, b.company_name as buyer_name, u.name as msme_name
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     JOIN users u ON i.msme_id = u.id
     ORDER BY i.created_at DESC`,
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

// ========== ADMIN: PENDING INVOICES ==========
router.get('/pending', authenticateToken, adminOnly, (req, res) => {
  db.all(
    `SELECT i.*, b.company_name as buyer_name, u.name as msme_name
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     JOIN users u ON i.msme_id = u.id
     WHERE i.status = ? ORDER BY i.created_at DESC`,
    ['pending'],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows);
    }
  );
});

// ========== GET DOCUMENT FOR INVOICE ==========
router.get('/:id/document', authenticateToken, (req, res) => {
  db.get(
    'SELECT * FROM invoice_documents WHERE invoice_id = ? ORDER BY id DESC LIMIT 1',
    [req.params.id],
    (err, doc) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (!doc) return res.status(404).json({ error: 'No document found' });

      res.json({
        file_name: doc.file_name,
        file_url: `http://localhost:5001/${doc.file_path.replace(/\\/g, '/')}`
      });
    }
  );
});

// ========== BUYER CONFIRMATION ==========
router.post('/buyer-confirm/:token', async (req, res) => {
  try {
    const result = await contract.buyerConfirm(req.params.token, req.body.notes);

    db.get('SELECT id, msme_id, invoice_number FROM invoices WHERE invoice_number = ?', [result.invoice.number], (err, inv) => {
      if (!err && inv) {
        createNotification(inv.msme_id, 'Buyer Confirmed', `Buyer confirmed debt for Invoice ${inv.invoice_number}`, 'success', 'invoice', inv.id);
      }
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message.split(': ')[1] || err.message });
  }
});

router.get('/:id/confirmation-status', authenticateToken, (req, res) => {
  db.get(
    `SELECT bc.status, bc.confirmed_at, bc.notes, b.company_name as buyer_name
     FROM buyer_confirmations bc
     JOIN buyers b ON bc.buyer_id = b.id
     WHERE bc.invoice_id = ?`,
    [req.params.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(row || { status: 'not_found' });
    }
  );
});

// ========== ADMIN: VERIFY INVOICE ==========
router.patch('/:id/verify', authenticateToken, adminOnly, async (req, res) => {
  try {
    const invoiceId = req.params.id;

    const confirmation = await new Promise((resolve, reject) => {
      db.get(
        'SELECT status, confirmation_token FROM buyer_confirmations WHERE invoice_id = ?',
        [invoiceId],
        (err, row) => {
          if (err) reject(err);
          else resolve(row);
        }
      );
    });

    if (confirmation && confirmation.status === 'pending' && confirmation.confirmation_token) {
      try {
        await contract.buyerConfirm(confirmation.confirmation_token, 'Auto-confirmed by admin for platform verification');
      } catch (confirmErr) {
        console.log('Auto-confirm skipped:', confirmErr.message);
      }
    }

    const result = await contract.verifyInvoice(
      invoiceId,
      req.user.id,
      req.body.verification_notes,
      req.body.risk_override
    );

    db.get('SELECT msme_id, invoice_number FROM invoices WHERE id = ?', [invoiceId], (err, inv) => {
      if (!err && inv) {
        createNotification(inv.msme_id, 'Invoice Verified', `Invoice ${inv.invoice_number} verified by admin`, 'success', 'invoice', invoiceId);
      }
    });

    res.json(result);
  } catch (err) {
    console.log('Verify error:', err.message);
    res.status(400).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== ADMIN: LIST LIVE (with auto-invest + platform co-invest) ==========
router.patch('/:id/live', authenticateToken, adminOnly, async (req, res) => {
  try {
    const result = await contract.listLive(req.params.id, req.user.id);

    // Fire auto-invest asynchronously — non-blocking
    autoInvest.processAutoInvest(req.params.id).catch(err => {
      console.error(`[AUTO-INVEST TRIGGER] Invoice ${req.params.id}:`, err.message);
    });

    // NEW: Fire platform co-investment asynchronously — non-blocking
    contract.platformAutoInvest(req.params.id).catch(err => {
      console.error(`[PLATFORM AUTO-INVEST] Invoice ${req.params.id}:`, err.message);
    });

    db.get('SELECT msme_id, invoice_number FROM invoices WHERE id = ?', [req.params.id], (err, inv) => {
      if (!err && inv) {
        createNotification(inv.msme_id, 'Invoice Live', `Invoice ${inv.invoice_number} is now live on marketplace`, 'info', 'invoice', req.params.id);
      }
    });

    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== BUYERS LIST ==========
router.get('/buyers', authenticateToken, (req, res) => {
  db.all(
    'SELECT id, company_name, gst_number, credit_score, category FROM buyers ORDER BY company_name ASC',
    [],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows || []);
    }
  );
});

// ========== BUYER DETAILS ==========
router.get('/buyers/:id', authenticateToken, (req, res) => {
  db.get(
    'SELECT id, company_name, gst_number, credit_score, category, risk_weight FROM buyers WHERE id = ?',
    [req.params.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (!row) return res.status(404).json({ error: 'Buyer not found' });
      res.json(row);
    }
  );
});

// ========== BUYER ANALYSIS ==========
router.get('/buyers/:id/analysis', authenticateToken, (req, res) => {
  db.get(
    'SELECT * FROM buyer_analysis WHERE buyer_id = ?',
    [req.params.id],
    (err, row) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      if (!row) return res.status(404).json({ error: 'Analysis not found' });
      res.json(row);
    }
  );
});

// ========== AUTO-INVEST ENGINE (legacy compatibility) ==========
async function processAutoInvest(invoiceId) {
  try {
    const invoice = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM invoices WHERE id = ?', [invoiceId], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (!invoice || invoice.status !== 'live') return;

    const rules = await new Promise((resolve, reject) => {
      db.all('SELECT * FROM auto_invest_rules WHERE status = "active"', [], (err, rows) => {
        if (err) reject(err); else resolve(rows || []);
      });
    });

    if (rules.length === 0) return;

    for (const rule of rules) {
      try {
        const cats = (rule.categories || 'all').split(',');
        const categoryMatch = cats.includes('all') || cats.includes(invoice.category || 'private');
        const yieldMatch = (invoice.yield_rate || 10) >= (rule.min_yield || 0);
        const amountMatch = (invoice.available_amount || invoice.amount || 0) <= (rule.max_amount_per_deal || 999999999);

        if (!categoryMatch || !yieldMatch || !amountMatch) continue;

        const currentInvoice = await new Promise((resolve, reject) => {
          db.get('SELECT * FROM invoices WHERE id = ?', [invoiceId], (err, row) => {
            if (err) reject(err); else resolve(row);
          });
        });

        if (!currentInvoice || currentInvoice.status !== 'live') break;

        const investAmount = Math.min(
          parseFloat(currentInvoice.available_amount || 0),
          parseFloat(rule.max_amount_per_deal || currentInvoice.available_amount)
        );

        if (investAmount <= 0) continue;

        const user = await new Promise((resolve, reject) => {
          db.get('SELECT wallet_balance FROM users WHERE id = ?', [rule.investor_id], (err, row) => {
            if (err) reject(err); else resolve(row);
          });
        });

        if (!user || parseFloat(user.wallet_balance) < investAmount) continue;

        const result = await contract.invest(invoiceId, rule.investor_id, investAmount, user.wallet_balance);

        db.run('INSERT INTO auto_invest_logs (rule_id, investor_id, invoice_id, amount, status) VALUES (?, ?, ?, ?, "success")',
          [rule.id, rule.investor_id, invoiceId, investAmount]);

        createNotification(rule.investor_id, 'Auto-Invest Executed',
          `Purchased Invoice #${invoiceId} for ₹${investAmount}`, 'success', 'investment', invoiceId);

      } catch (ruleErr) {
        console.log('Auto-invest rule failed:', ruleErr.message);
        db.run('INSERT INTO auto_invest_logs (rule_id, investor_id, invoice_id, amount, status) VALUES (?, ?, ?, ?, "failed")',
          [rule.id, rule.investor_id, invoiceId, 0]);
      }
    }
  } catch (err) {
    console.error('processAutoInvest error:', err);
  }
}

module.exports = router;