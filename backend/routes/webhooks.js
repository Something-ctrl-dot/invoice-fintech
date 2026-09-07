const express = require('express');
const router = express.Router();
const db = require('../database');
const contract = require('../smartContractEngine');

const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'invoicefintech-webhook-2026-demo';

// Helper promisified db query (inline to avoid touching database.js)
function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      err ? reject(err) : resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

/**
 * POST /api/webhooks/payment-received
 * Simulates a bank webhook firing when money lands in the platform escrow account.
 * Body: { invoice_id, amount_received, reference_number }
 * Header: x-webhook-secret (must match WEBHOOK_SECRET env var)
 */
router.post('/payment-received', async (req, res) => {
  try {
    // 1. Validate shared secret
    const secret = req.headers['x-webhook-secret'];
    if (!secret || secret !== WEBHOOK_SECRET) {
      return res.status(401).json({ error: 'Unauthorized: invalid webhook secret' });
    }

    const { invoice_id, amount_received, reference_number } = req.body;

    // 2. Validate inputs
    if (!invoice_id || amount_received === undefined || amount_received === null) {
      return res.status(400).json({ error: 'Missing required fields: invoice_id, amount_received' });
    }

    const received = parseFloat(amount_received);
    if (isNaN(received) || received < 0) {
      return res.status(400).json({ error: 'amount_received must be a non-negative number' });
    }

    // 3. Look up invoice
    const invoice = await dbGet('SELECT * FROM invoices WHERE id = ?', [invoice_id]);
    if (!invoice) {
      return res.status(404).json({ error: 'Invoice not found' });
    }

    if (invoice.status === 'paid') {
      return res.status(409).json({ error: 'Invoice already paid' });
    }

    if (invoice.status !== 'live' && invoice.status !== 'funded') {
      return res.status(409).json({ error: `Invoice status is ${invoice.status}, must be live or funded to process payout` });
    }

    // 4. Calculate total owed (same logic as distributePayoutWithLoss)
    const investments = await dbAll(
      'SELECT amount, expected_return FROM investments WHERE invoice_id = ? AND status = "active"',
      [invoice_id]
    );

    if (investments.length === 0) {
      return res.status(409).json({ error: 'No active investments found for this invoice' });
    }

    let totalOwed = 0;
    for (const inv of investments) {
      totalOwed += parseFloat(inv.amount) + parseFloat(inv.expected_return);
    }

    // 5. Log webhook receipt to ledger (audit trail)
    try {
      await contract.addLedger('WEBHOOK_PAYMENT_RECEIVED', invoice_id, null, null, received, {
        reference_number: reference_number || null,
        total_owed: totalOwed,
        invoice_status_at_receipt: invoice.status,
        source: 'simulated_bank_webhook'
      });
    } catch (ledgerErr) {
      console.error('[WEBHOOK] Ledger logging failed:', ledgerErr.message);
      // Non-blocking: continue with payout even if ledger logging fails
    }

    // 6. Determine which payout path to take
    const systemAdminId = 3; // Verified via: SELECT id FROM users WHERE role = 'admin'

    let result;
    if (received >= totalOwed) {
      // Full payout
      result = await contract.distributePayout(invoice_id, systemAdminId);
    } else {
      // Partial / default
      const recoveryPercentage = parseFloat(((received / totalOwed) * 100).toFixed(2));
      result = await contract.distributePayoutWithLoss(invoice_id, systemAdminId, recoveryPercentage);
    }

    return res.json({
      success: true,
      message: result.message,
      invoice_id: parseInt(invoice_id),
      amount_received: received,
      total_owed: totalOwed,
      recovery_percentage: received < totalOwed ? parseFloat(((received / totalOwed) * 100).toFixed(2)) : 100,
      payout_result: result
    });

  } catch (err) {
    console.error('[WEBHOOK] Error:', err.message);
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;