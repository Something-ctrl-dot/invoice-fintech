const crypto = require('crypto');
const db = require('./database');
const blockchainService = require('./services/blockchainService');

/**
 * INVOICE SMART CONTRACT ENGINE (Path B)
 * 
 * This simulates a Solidity smart contract running on Ethereum.
 * Instead of direct DB writes, all routes call these methods.
 * The engine validates rules, then executes state transitions.
 * Every action is logged to an immutable ledger with SHA-256 hashes.
 */

// Configurable constant: platform co-investment percentage
const PLATFORM_CO_INVEST_PCT = 0.10;

class InvoiceSmartContract {
  constructor() {
    this.rules = {
      MIN_VERIFICATION_NOTES_LENGTH: 10,
      REQUIRE_BUYER_CONFIRMATION: true,
      HIGH_RISK_REQUIRES_OVERRIDE: true,
      DUPLICATE_CHECK: true
    };
  }

  // ========== INTERNAL HELPERS ==========

  generateHash(data) {
    return '0x' + crypto.createHash('sha256')
      .update(JSON.stringify(data) + Date.now())
      .digest('hex');
  }

  dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
    });
  }

  dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
    });
  }

  dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function(err) {
        err ? reject(err) : resolve(this.lastID);
      });
    });
  }

  dbExec(sql, params = []) {
    return new Promise((resolve, reject) => {
      db.run(sql, params, function(err) {
        err ? reject(err) : resolve({ lastID: this.lastID, changes: this.changes });
      });
    });
  }

  async addLedger(type, invoiceId, fromId, toId, amount, metadata = {}, blockchainAnchored = false) {
    const timestamp = Date.now();
    const txData = { type, invoiceId, fromId, toId, amount, timestamp, metadata };
    const hash = this.generateHash(txData);

    const lastRow = await this.dbGet('SELECT hash FROM ledger ORDER BY id DESC LIMIT 1');
    const previousHash = lastRow ? lastRow.hash : '0x0000000000000000000000000000000000000000000000000000000000000000';

    const ledgerId = await this.dbRun(
      `INSERT INTO ledger (hash, previous_hash, transaction_type, invoice_id, from_user_id, to_user_id, amount, timestamp, blockchain_anchored) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [hash, previousHash, type, invoiceId, fromId, toId, amount, timestamp, blockchainAnchored ? 1 : 0]
    );

    return { txHash: hash, ledgerId, blockchainAnchored };
  }

  async recalculateBuyerScore(buyerId) {
    const result = await this.dbGet(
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
      [buyerId]
    );

    const totalPaid = result.total_paid || 0;
    const onTime = result.on_time_count || 0;
    const late = result.late_count || 0;

    if (totalPaid === 0) {
      await this.dbRun('UPDATE buyers SET credit_score = NULL WHERE id = ?', [buyerId]);
      return { score: null, on_time: 0, late: 0, total: 0 };
    }

    let score = 50 + (onTime * 5) - (late * 15);
    score = Math.max(0, Math.min(100, score));

    await this.dbRun('UPDATE buyers SET credit_score = ? WHERE id = ?', [score, buyerId]);

    return { score, on_time: onTime, late: late, total: totalPaid };
  }

  // ========== CONTRACT RULES ==========

  /**
   * RULE 1: registerInvoice
   * - Validates all inputs
   * - Checks for duplicates via SHA-256 hash
   * - Auto-calculates risk score and yield
   * - NEW: Accepts recourse_type, adjusts yield for recourse invoices (−2%, floor 6%)
   * - Creates buyer confirmation token
   * - Logs to immutable ledger
   */
  async registerInvoice({ msme_id, buyer_id, invoice_number, amount, due_date, buyer_gst, irn, recourse_type = 'non_recourse' }) {
    if (!invoice_number?.trim()) throw new Error('INVALID: Invoice number required');
    if (!buyer_gst) throw new Error('INVALID: Buyer required');
    if (!amount || parseFloat(amount) <= 0) throw new Error('INVALID: Amount must be positive');
    if (!due_date) throw new Error('INVALID: Due date required');
    if (!['recourse', 'non_recourse'].includes(recourse_type)) throw new Error('INVALID: recourse_type must be recourse or non_recourse');

    if (irn && !/^[a-zA-Z0-9]{50,64}$/.test(irn)) {
      throw new Error('INVALID: IRN must be 50-64 alphanumeric chars');
    }

    const invoiceHash = crypto.createHash('sha256')
      .update(`${invoice_number.trim().toLowerCase()}|${buyer_gst}|${amount}|${due_date}`)
      .digest('hex');

    const existing = await this.dbGet(
      'SELECT id, status FROM invoices WHERE invoice_hash = ? OR (invoice_number = ? AND buyer_id = ? AND amount = ?)',
      [invoiceHash, invoice_number.trim(), buyer_id, amount]
    );

    if (existing) {
      throw new Error(`DUPLICATE: Invoice exists (Status: ${existing.status})`);
    }

    const buyer = await this.dbGet('SELECT * FROM buyers WHERE id = ?', [buyer_id]);
    if (!buyer) throw new Error('BUYER_NOT_FOUND');

    const risk_score = 100 - (buyer.credit_score || 50);
    let yield_rate = parseFloat((10 + (risk_score * 0.1)).toFixed(2));

    // NEW: Recourse invoices get lower yield (−2%, floor 6%)
    if (recourse_type === 'recourse') {
      yield_rate = Math.max(6, parseFloat((yield_rate - 2).toFixed(2)));
    }

    const risk_flag = risk_score > 40 ? 'high' : risk_score > 20 ? 'medium' : 'low';
    const available_amount = parseFloat(amount);

    const invoiceId = await this.dbRun(
      `INSERT INTO invoices 
       (msme_id, buyer_id, invoice_number, amount, available_amount, yield_rate, due_date, status, risk_score, irn, invoice_hash, risk_flag, buyer_confirmation_status, recourse_type) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [msme_id, buyer_id, invoice_number.trim(), amount, available_amount, yield_rate, due_date, 'pending', risk_score, irn || null, invoiceHash, risk_flag, 'pending', recourse_type]
    );

    const token = crypto.randomBytes(32).toString('hex');
    await this.dbRun(
      'INSERT INTO buyer_confirmations (invoice_id, buyer_id, confirmation_token, status) VALUES (?, ?, ?, ?)',
      [invoiceId, buyer_id, token, 'pending']
    );

    // Anchor to Ethereum (non-blocking, failure-safe)
    blockchainService.registerInvoice(
      invoiceId,
      '0x' + invoiceHash,
      amount,
      due_date
    ).then(ethTxHash => {
      if (ethTxHash) {
        console.log(`[ANCHOR] Invoice ${invoiceId} anchored to Ethereum: ${ethTxHash}`);
      }
    }).catch(err => {
      console.error('[ANCHOR] Ethereum anchor failed (ignored):', err.message);
    });

    let txHash = null;
    try {
      const ledgerResult = await this.addLedger('INVOICE_REGISTERED', invoiceId, msme_id, buyer_id, amount, {
        invoice_number, yield_rate, risk_flag, buyer_confirmation_token: token, recourse_type
      }, true);
      txHash = ledgerResult.txHash;
    } catch (ledgerErr) {
      console.error('Ledger logging failed:', ledgerErr.message);
    }

    return {
      invoiceId, invoice_number, amount: parseFloat(amount), yield_rate,
      buyer_name: buyer.company_name, risk_score, risk_flag, recourse_type,
      buyer_confirmation_token: token, txHash
    };
  }

  /**
   * RULE 2: buyerConfirm
   */
  async buyerConfirm(token, notes = '') {
    const record = await this.dbGet(
      `SELECT bc.*, i.invoice_number, i.amount, i.status as invoice_status, b.company_name as buyer_name
       FROM buyer_confirmations bc
       JOIN invoices i ON bc.invoice_id = i.id
       JOIN buyers b ON bc.buyer_id = b.id
       WHERE bc.confirmation_token = ? AND bc.status = 'pending'`,
      [token]
    );

    if (!record) throw new Error('INVALID_TOKEN: Link expired or already used');
    if (record.invoice_status !== 'pending') throw new Error('INVALID_STATE: Invoice not pending');

    await this.dbRun(
      'UPDATE buyer_confirmations SET status = ?, confirmed_at = datetime("now"), notes = ? WHERE id = ?',
      ['confirmed', notes || 'Buyer confirmed debt', record.id]
    );

    await this.dbRun(
      'UPDATE invoices SET buyer_confirmation_status = ? WHERE id = ?',
      ['confirmed', record.invoice_id]
    );

    let txHash = null;
    try {
      const ledgerResult = await this.addLedger('BUYER_CONFIRMATION', record.invoice_id, record.buyer_id, null, record.amount, { notes });
      txHash = ledgerResult.txHash;
    } catch (ledgerErr) {
      console.error('Ledger logging failed:', ledgerErr.message);
    }

    return {
      message: 'Confirmed successfully',
      invoice: { number: record.invoice_number, amount: record.amount, buyer: record.buyer_name },
      txHash
    };
  }

  /**
   * RULE 3: verifyInvoice
   */
  async verifyInvoice(invoiceId, adminId, verification_notes, risk_override = null) {
    const admin = await this.dbGet('SELECT * FROM users WHERE id = ? AND role = "admin"', [adminId]);
    if (!admin) throw new Error('UNAUTHORIZED: Only admin can verify');

    if (!verification_notes || verification_notes.trim().length < this.rules.MIN_VERIFICATION_NOTES_LENGTH) {
      throw new Error(`INVALID_NOTES: Minimum ${this.rules.MIN_VERIFICATION_NOTES_LENGTH} characters required`);
    }

    const invoice = await this.dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice) throw new Error('NOT_FOUND');
    if (invoice.status !== 'pending') throw new Error(`INVALID_STATE: Currently ${invoice.status}`);

    if (this.rules.REQUIRE_BUYER_CONFIRMATION && invoice.buyer_confirmation_status !== 'confirmed') {
      throw new Error('BUYER_CONFIRMATION_PENDING: Buyer must confirm before admin verification');
    }

    if (this.rules.HIGH_RISK_REQUIRES_OVERRIDE && invoice.risk_flag === 'high') {
      if (risk_override !== 'ACKNOWLEDGED') {
        throw new Error('HIGH_RISK: Admin must acknowledge high-risk flag with override code');
      }
    }

    await this.dbRun(
      'UPDATE invoices SET status = ?, verification_notes = ?, verified_by = ? WHERE id = ?',
      ['verified', verification_notes.trim(), adminId, invoiceId]
    );

    let txHash = null;
    try {
      const ledgerResult = await this.addLedger('VERIFICATION', invoiceId, invoice.msme_id, adminId, invoice.amount, {
        notes: verification_notes.trim(), risk_flag: invoice.risk_flag, risk_override
      });
      txHash = ledgerResult.txHash;
    } catch (ledgerErr) {
      console.error('Ledger logging failed:', ledgerErr.message);
    }

    return { message: 'Verified with audit trail', txHash, verification_notes: verification_notes.trim() };
  }

  /**
   * RULE 4: listLive
   * - Only admin
   * - Must be verified first
   */
  async listLive(invoiceId, adminId) {
    const admin = await this.dbGet('SELECT * FROM users WHERE id = ? AND role = "admin"', [adminId]);
    if (!admin) throw new Error('UNAUTHORIZED');

    const invoice = await this.dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice) throw new Error('NOT_FOUND');
    if (invoice.status !== 'verified') throw new Error('INVALID_STATE: Must be verified first');

    await this.dbRun("UPDATE invoices SET status = 'live' WHERE id = ?", [invoiceId]);

    let txHash = null;
    try {
      const ledgerResult = await this.addLedger('LIST_LIVE', invoiceId, adminId, null, invoice.amount, {});
      txHash = ledgerResult.txHash;
    } catch (ledgerErr) {
      console.error('Ledger logging failed:', ledgerErr.message);
    }

    return { message: 'Listed as live', txHash };
  }

  /**
   * NEW: platformAutoInvest
   * - Called after listLive (same hook point as processAutoInvest)
   * - Finds platform user, invests PLATFORM_CO_INVEST_PCT of available_amount
   * - Uses existing contract.invest() with isPlatformStake=true
   * - Idempotent: skips if platform already has active stake on this invoice
   */
  async platformAutoInvest(invoiceId) {
    const platform = await this.dbGet('SELECT id, wallet_balance FROM users WHERE role = "platform" LIMIT 1');
    if (!platform) {
      console.error('[PLATFORM AUTO-INVEST] No platform user found');
      return { skipped: true, reason: 'No platform user' };
    }

    // Idempotency: skip if platform already invested on this invoice
    const existing = await this.dbGet(
      'SELECT id FROM investments WHERE invoice_id = ? AND investor_id = ? AND status = "active"',
      [invoiceId, platform.id]
    );
    if (existing) {
      return { skipped: true, reason: 'Platform already invested' };
    }

    const invoice = await this.dbGet('SELECT available_amount, amount, status FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice || invoice.status !== 'live') {
      return { skipped: true, reason: 'Invoice not live' };
    }

    const investAmount = parseFloat((invoice.available_amount * PLATFORM_CO_INVEST_PCT).toFixed(2));
    if (investAmount <= 0) {
      return { skipped: true, reason: 'Zero investable amount' };
    }

    if (parseFloat(platform.wallet_balance) < investAmount) {
      console.error('[PLATFORM AUTO-INVEST] Insufficient platform wallet balance');
      return { skipped: true, reason: 'Insufficient platform wallet' };
    }

    try {
      const result = await this.invest(invoiceId, platform.id, investAmount, platform.wallet_balance, true);
      console.log(`[PLATFORM AUTO-INVEST] Invested ₹${investAmount} in invoice ${invoiceId}`);
      return { success: true, investmentId: result.investmentId, amount: investAmount };
    } catch (err) {
      console.error(`[PLATFORM AUTO-INVEST] Failed for invoice ${invoiceId}:`, err.message);
      return { skipped: true, reason: err.message };
    }
  }

  /**
   * RULE 5: invest
   * - Invoice must be live
   * - Investor must have sufficient wallet balance
   * - Amount cannot exceed available amount
   * - No duplicate investments (per investor)
   * - NEW: Optional isPlatformStake flag
   */
  async invest(invoiceId, investorId, investAmount, walletBalance, isPlatformStake = false) {
    const invoice = await this.dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice) throw new Error('INVOICE_NOT_FOUND');
    if (invoice.status !== 'live') throw new Error('INVOICE_NOT_LIVE');

    const amount = parseFloat(investAmount);
    if (amount <= 0) throw new Error('INVALID_AMOUNT');
    if (amount > parseFloat(invoice.available_amount || 0)) throw new Error('EXCEEDS_AVAILABLE_AMOUNT');
    if (parseFloat(walletBalance) < amount) throw new Error('INSUFFICIENT_WALLET_BALANCE');

    // No double-investing (per investor, per invoice)
    const existing = await this.dbGet(
      'SELECT id FROM investments WHERE investor_id = ? AND invoice_id = ? AND status = "active"',
      [investorId, invoiceId]
    );
    if (existing) throw new Error('ALREADY_INVESTED');

    const expectedReturn = amount * ((invoice.yield_rate || 10) / 100);

    await this.dbRun('BEGIN TRANSACTION');
    try {
      const investmentId = await this.dbRun(
        'INSERT INTO investments (investor_id, invoice_id, amount, expected_return, yield_rate, purchase_date, status, purchase_price, is_platform_stake) VALUES (?, ?, ?, ?, ?, datetime("now"), "active", ?, ?)',
        [investorId, invoiceId, amount, expectedReturn, invoice.yield_rate || 10, amount, isPlatformStake ? 1 : 0]
      );

      await this.dbRun('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?', [amount, investorId]);
      await this.dbRun('UPDATE invoices SET available_amount = available_amount - ? WHERE id = ?', [amount, invoiceId]);

      const updated = await this.dbGet('SELECT available_amount FROM invoices WHERE id = ?', [invoiceId]);
      if (updated.available_amount <= 0) {
        await this.dbRun("UPDATE invoices SET status = 'funded' WHERE id = ?", [invoiceId]);
      }

      await this.dbRun('COMMIT');

      let txHash = null;
      try {
        const ledgerResult = await this.addLedger('INVESTMENT', invoiceId, investorId, invoice.msme_id, amount, {
          expected_return: expectedReturn, investment_id: investmentId, is_platform_stake: isPlatformStake
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      return { success: true, investmentId, amount, expectedReturn, txHash };
    } catch (err) {
      await this.dbRun('ROLLBACK');
      throw err;
    }
  }

  /**
   * RULE 6: distributePayout
   * - Only admin
   * - Invoice must be live or funded
   * - Pays all active investments in full
   * - Recalculates buyer score after payout
   */
  async distributePayout(invoiceId, adminId) {
    const admin = await this.dbGet('SELECT * FROM users WHERE id = ? AND role = "admin"', [adminId]);
    if (!admin) throw new Error('UNAUTHORIZED');

    const invoice = await this.dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice) throw new Error('NOT_FOUND');
    if (invoice.status === 'paid') throw new Error('ALREADY_PAID');
    if (invoice.status !== 'live' && invoice.status !== 'funded') {
      throw new Error('INVALID_STATE: Must be live or funded');
    }

    const activeListings = await this.dbAll(
      'SELECT id FROM secondary_listings WHERE invoice_id = ? AND status = "active"',
      [invoiceId]
    );
    if (activeListings.length > 0) {
      throw new Error('ACTIVE_LISTINGS: Cancel all secondary listings before payout');
    }

    const investments = await this.dbAll(
      'SELECT * FROM investments WHERE invoice_id = ? AND status = "active"',
      [invoiceId]
    );

    await this.dbRun('BEGIN TRANSACTION');
    try {
      let totalPayout = 0;

      for (const inv of investments) {
        const payout = parseFloat(inv.amount) + parseFloat(inv.expected_return);
        totalPayout += payout;

        await this.dbRun('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [payout, inv.investor_id]);
        await this.dbRun('UPDATE investments SET status = "matured", actual_payout = ? WHERE id = ?', [payout, inv.id]);
      }

      await this.dbRun('UPDATE invoices SET status = "paid" WHERE id = ?', [invoiceId]);
      await this.dbRun('COMMIT');

      // SQLite ledger (simulated hash chain)
      let txHash = null;
      let blockchainAnchored = false;
      try {
        const ledgerResult = await this.addLedger('PAYOUT', invoiceId, invoice.msme_id, null, totalPayout, {
          investors_paid: investments.length, total_payout: totalPayout
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      // Hybrid: Anchor to Ethereum (non-blocking, failure-safe)
      try {
        const ethTxHash = await blockchainService.distributePayout(invoiceId);
        if (ethTxHash) {
          console.log(`[ANCHOR] Payout anchored on-chain: ${ethTxHash}`);
          txHash = ethTxHash; // Override for API response
          blockchainAnchored = true;
        }
      } catch (ethErr) {
        console.error('[ANCHOR] On-chain payout failed, keeping simulated hash:', ethErr.message);
      }

      try {
        await this.recalculateBuyerScore(invoice.buyer_id);
      } catch (scoreErr) {
        console.error(`[BUYER SCORE] Failed to recalculate score for buyer ${invoice.buyer_id}:`, scoreErr.message);
      }

      return { message: 'Payout distributed', totalPayout, investorsPaid: investments.length, txHash };
    } catch (err) {
      await this.dbRun('ROLLBACK');
      throw err;
    }
  }

  /**
   * NEW: distributePayoutWithLoss
   * - Admin-only
   * - Invoice must be live or funded
   * - recoveryPercentage: 0-100 (what % of total owed was actually recovered)
   * - Platform stake absorbs loss FIRST
   * - Real investors get pro-rata if platform stake is wiped out
   * - Logs as PAYOUT_WITH_LOSS
   * - Recalculates buyer score
   */
  async distributePayoutWithLoss(invoiceId, adminId, recoveryPercentage) {
    const admin = await this.dbGet('SELECT * FROM users WHERE id = ? AND role = "admin"', [adminId]);
    if (!admin) throw new Error('UNAUTHORIZED');

    const invoice = await this.dbGet('SELECT * FROM invoices WHERE id = ?', [invoiceId]);
    if (!invoice) throw new Error('NOT_FOUND');
    if (invoice.status === 'paid') throw new Error('ALREADY_PAID');
    if (invoice.status !== 'live' && invoice.status !== 'funded') {
      throw new Error('INVALID_STATE: Must be live or funded');
    }

    const rp = parseFloat(recoveryPercentage);
    if (isNaN(rp) || rp < 0 || rp > 100) {
      throw new Error('INVALID: recovery_percentage must be 0-100');
    }

    const activeListings = await this.dbAll(
      'SELECT id FROM secondary_listings WHERE invoice_id = ? AND status = "active"',
      [invoiceId]
    );
    if (activeListings.length > 0) {
      throw new Error('ACTIVE_LISTINGS: Cancel all secondary listings before payout');
    }

    const investments = await this.dbAll(
      'SELECT * FROM investments WHERE invoice_id = ? AND status = "active"',
      [invoiceId]
    );

    if (investments.length === 0) {
      await this.dbRun("UPDATE invoices SET status = 'paid' WHERE id = ?", [invoiceId]);
      return { message: 'No active investments. Invoice marked paid.', totalPayout: 0, investorsPaid: 0 };
    }

    // Calculate owed amounts
    let totalOwed = 0;
    let platformOwed = 0;
    let realOwed = 0;
    const platformInvestments = [];
    const realInvestments = [];

    for (const inv of investments) {
      const owed = parseFloat(inv.amount) + parseFloat(inv.expected_return);
      totalOwed += owed;
      if (inv.is_platform_stake === 1) {
        platformOwed += owed;
        platformInvestments.push({ ...inv, owed });
      } else {
        realOwed += owed;
        realInvestments.push({ ...inv, owed });
      }
    }

    const totalRecovered = totalOwed * (rp / 100);

    await this.dbRun('BEGIN TRANSACTION');
    try {
      let totalPaidOut = 0;
      const payoutDetails = [];

      if (totalRecovered >= realOwed) {
        // Case 1: Real investors paid in full, platform absorbs shortfall
        for (const inv of realInvestments) {
          await this.dbRun('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [inv.owed, inv.investor_id]);
          await this.dbRun('UPDATE investments SET status = "matured", actual_payout = ? WHERE id = ?', [inv.owed, inv.id]);
          totalPaidOut += inv.owed;
          payoutDetails.push({ investor_id: inv.investor_id, amount: inv.owed, type: 'real_full' });
        }

        const platformGets = Math.max(0, totalRecovered - realOwed);
        for (const inv of platformInvestments) {
          const share = platformOwed > 0 ? (inv.owed / platformOwed) * platformGets : 0;
          if (share > 0) {
            await this.dbRun('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [share, inv.investor_id]);
          }
          await this.dbRun('UPDATE investments SET status = "matured", actual_payout = ? WHERE id = ?', [share, inv.id]);
          totalPaidOut += share;
          payoutDetails.push({ investor_id: inv.investor_id, amount: share, type: 'platform_partial' });
        }
      } else {
        // Case 2: Platform wiped out, real investors pro-rata
        for (const inv of platformInvestments) {
          await this.dbRun('UPDATE investments SET status = "matured", actual_payout = ? WHERE id = ?', [0, inv.id]);
          payoutDetails.push({ investor_id: inv.investor_id, amount: 0, type: 'platform_wiped' });
        }

        for (const inv of realInvestments) {
          const share = realOwed > 0 ? totalRecovered * (inv.owed / realOwed) : 0;
          if (share > 0) {
            await this.dbRun('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [share, inv.investor_id]);
          }
          await this.dbRun('UPDATE investments SET status = "matured", actual_payout = ? WHERE id = ?', [share, inv.id]);
          totalPaidOut += share;
          payoutDetails.push({ investor_id: inv.investor_id, amount: share, type: 'real_pro_rata' });
        }
      }

      await this.dbRun('UPDATE invoices SET status = "paid" WHERE id = ?', [invoiceId]);
      await this.dbRun('COMMIT');

      // SQLite ledger (simulated hash chain)
      let txHash = null;
      let blockchainAnchored = false;
      try {
        const ledgerResult = await this.addLedger('PAYOUT_WITH_LOSS', invoiceId, invoice.msme_id, null, totalPaidOut, {
          recovery_percentage: rp,
          total_owed: totalOwed,
          total_recovered: totalRecovered,
          platform_owed: platformOwed,
          real_owed: realOwed,
          investors_paid: investments.length,
          payout_details: payoutDetails
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      // Hybrid: Anchor to Ethereum (non-blocking, failure-safe)
      try {
        const ethTxHash = await blockchainService.distributePayoutWithLoss(invoiceId, rp);
        if (ethTxHash) {
          console.log(`[ANCHOR] Loss payout anchored on-chain: ${ethTxHash}`);
          txHash = ethTxHash; // Override for API response
          blockchainAnchored = true;
        }
      } catch (ethErr) {
        console.error('[ANCHOR] On-chain loss payout failed, keeping simulated hash:', ethErr.message);
      }

      try {
        await this.recalculateBuyerScore(invoice.buyer_id);
      } catch (scoreErr) {
        console.error(`[BUYER SCORE] Failed to recalculate score for buyer ${invoice.buyer_id}:`, scoreErr.message);
      }

      return {
        message: 'Payout with loss distributed',
        totalPayout: totalPaidOut,
        totalOwed,
        totalRecovered,
        recoveryPercentage: rp,
        platformOwed,
        realOwed,
        investorsPaid: investments.length,
        txHash
      };
    } catch (err) {
      await this.dbRun('ROLLBACK');
      throw err;
    }
  }

  // ========== SECONDARY MARKET RULES ==========

  async listOnSecondaryMarket(investmentId, sellerId, saleAmount, askingPrice) {
    const investment = await this.dbGet(
      'SELECT i.*, inv.status as invoice_status, inv.due_date FROM investments i JOIN invoices inv ON i.invoice_id = inv.id WHERE i.id = ?',
      [investmentId]
    );

    if (!investment) throw new Error('INVESTMENT_NOT_FOUND');
    if (investment.investor_id !== sellerId) throw new Error('UNAUTHORIZED: Not your investment');
    if (investment.status !== 'active') throw new Error('INVALID_STATE: Investment must be active');

    if (investment.invoice_status === 'paid') throw new Error('INVOICE_PAID: Cannot list a paid-out invoice');
    const due = new Date(investment.due_date);
    if (due < new Date()) throw new Error('INVOICE_OVERDUE: Cannot list past-due invoice');

    const sAmt = parseFloat(saleAmount);
    const aPrice = parseFloat(askingPrice);
    const invAmt = parseFloat(investment.amount);

    if (sAmt <= 0 || aPrice <= 0) throw new Error('INVALID: Amounts must be positive');
    if (sAmt > invAmt) throw new Error('EXCEEDS_HOLDING: Cannot sell more than you own');
    if (aPrice > sAmt) throw new Error('INVALID_PRICE: Asking price cannot exceed sale amount');
    if (sAmt !== invAmt) throw new Error('FULL_AMOUNT_ONLY: Must list entire investment');

    const existingListing = await this.dbGet(
      'SELECT id FROM secondary_listings WHERE investment_id = ? AND status = "active"',
      [investmentId]
    );
    if (existingListing) throw new Error('ALREADY_LISTED: Active listing exists');

    const discountRate = ((sAmt - aPrice) / sAmt) * 100;

    await this.dbRun('BEGIN TRANSACTION');
    try {
      const listingId = await this.dbRun(
        `INSERT INTO secondary_listings 
         (investment_id, seller_id, invoice_id, original_amount, sale_amount, asking_price, discount_rate, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`,
        [investmentId, sellerId, investment.invoice_id, invAmt, sAmt, aPrice, discountRate]
      );

      await this.dbRun('UPDATE investments SET status = "listed" WHERE id = ?', [investmentId]);
      await this.dbRun('COMMIT');

      let txHash = null;
      try {
        const ledgerResult = await this.addLedger('SECONDARY_LISTED', investment.invoice_id, sellerId, null, sAmt, {
          listing_id: listingId, asking_price: aPrice, discount_rate: discountRate
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      return { success: true, listingId, discountRate, txHash };
    } catch (err) {
      await this.dbRun('ROLLBACK');
      throw err;
    }
  }

  async buySecondaryListing(listingId, buyerId, buyerWalletBalance) {
    const listing = await this.dbGet(
      `SELECT sl.*, i.status as invoice_status, i.due_date 
       FROM secondary_listings sl
       JOIN invoices i ON sl.invoice_id = i.id
       WHERE sl.id = ?`,
      [listingId]
    );

    if (!listing) throw new Error('LISTING_NOT_FOUND');
    if (listing.status !== 'active') throw new Error('LISTING_NOT_ACTIVE');
    if (listing.seller_id === buyerId) throw new Error('CANNOT_BUY_OWN: You cannot buy your own listing');

    if (listing.invoice_status === 'paid') throw new Error('INVOICE_PAID: Invoice already settled');
    const due = new Date(listing.due_date);
    if (due < new Date()) throw new Error('INVOICE_OVERDUE: Invoice past due');

    const askPrice = parseFloat(listing.asking_price);
    if (parseFloat(buyerWalletBalance) < askPrice) {
      throw new Error('INSUFFICIENT_WALLET_BALANCE');
    }

    await this.dbRun('BEGIN TRANSACTION');
    try {
      const updateResult = await this.dbExec(
        'UPDATE secondary_listings SET status = "sold", buyer_id = ?, sold_at = datetime("now") WHERE id = ? AND status = "active"',
        [buyerId, listingId]
      );

      if (updateResult.changes === 0) {
        await this.dbRun('ROLLBACK');
        throw new Error('ALREADY_SOLD: Another buyer completed this purchase');
      }

      await this.dbExec('UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ?', [askPrice, buyerId]);
      await this.dbExec('UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?', [askPrice, listing.seller_id]);

      await this.dbExec(
        'UPDATE investments SET investor_id = ?, status = "active", purchase_price = ? WHERE id = ?',
        [buyerId, askPrice, listing.investment_id]
      );

      await this.dbRun('COMMIT');

      let txHash = null;
      try {
        const ledgerResult = await this.addLedger('SECONDARY_SALE', listing.invoice_id, listing.seller_id, buyerId, askPrice, {
          listing_id: listingId, investment_id: listing.investment_id
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      return { success: true, listingId, amount: askPrice, sellerId: listing.seller_id, txHash };
    } catch (err) {
      if (!err.message.includes('ALREADY_SOLD')) {
        try { await this.dbRun('ROLLBACK'); } catch (_) {}
      }
      throw err;
    }
  }

  async cancelSecondaryListing(listingId, sellerId) {
    const listing = await this.dbGet(
      'SELECT * FROM secondary_listings WHERE id = ?',
      [listingId]
    );

    if (!listing) throw new Error('LISTING_NOT_FOUND');
    if (listing.seller_id !== sellerId) throw new Error('UNAUTHORIZED: Not your listing');
    if (listing.status !== 'active') throw new Error('INVALID_STATE: Listing not active');

    await this.dbRun('BEGIN TRANSACTION');
    try {
      await this.dbRun('UPDATE secondary_listings SET status = "cancelled" WHERE id = ?', [listingId]);
      await this.dbRun('UPDATE investments SET status = "active" WHERE id = ?', [listing.investment_id]);
      await this.dbRun('COMMIT');

      let txHash = null;
      try {
        const ledgerResult = await this.addLedger('SECONDARY_CANCELLED', listing.invoice_id, sellerId, null, 0, {
          listing_id: listingId
        });
        txHash = ledgerResult.txHash;
      } catch (ledgerErr) {
        console.error('Ledger logging failed:', ledgerErr.message);
      }

      return { success: true, txHash };
    } catch (err) {
      await this.dbRun('ROLLBACK');
      throw err;
    }
  }

  async getLedger() {
    return this.dbAll('SELECT * FROM ledger ORDER BY id DESC', []);
  }
}

module.exports = new InvoiceSmartContract();