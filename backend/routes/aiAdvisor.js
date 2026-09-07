const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth } = require('../middleware/auth');
const contract = require('../smartContractEngine');

const API_KEY = process.env.GEMINI_API_KEY;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Promise wrappers
const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});
const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});
const dbRun = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    err ? reject(err) : resolve(this.lastID);
  });
});
const dbExec = (sql, params = []) => new Promise((resolve, reject) => {
  db.run(sql, params, function(err) {
    err ? reject(err) : resolve({ lastID: this.lastID, changes: this.changes });
  });
});

// Rate limiter: max 10 proposals per hour per investor
const proposalRateLimit = new Map();
function checkRateLimit(investorId) {
  const now = Date.now();
  const windowStart = now - 60 * 60 * 1000;
  const attempts = proposalRateLimit.get(investorId) || [];
  const recent = attempts.filter(t => t > windowStart);
  if (recent.length >= 10) return false;
  recent.push(now);
  proposalRateLimit.set(investorId, recent);
  return true;
}

// Debug logger
function logTrace(turn, type, data) {
  const line = '\n' + '='.repeat(80) + '\n' +
    `[ADVISOR TRACE] TURN ${turn} | ${type}\n` +
    '='.repeat(80) + '\n' +
    JSON.stringify(data, null, 2) + '\n' +
    '='.repeat(80);
  console.log(line);
}

// ========== TOOL IMPLEMENTATIONS ==========

async function getLiveInvoices() {
  return dbAll(
    `SELECT i.id, i.invoice_number, i.amount, i.available_amount, i.yield_rate,
            i.due_date, i.risk_flag, i.recourse_type,
            b.id as buyer_id, b.company_name as buyer_name, b.category, b.credit_score
     FROM invoices i
     JOIN buyers b ON i.buyer_id = b.id
     WHERE i.status = 'live' AND i.available_amount > 0
     ORDER BY i.yield_rate DESC`
  );
}

async function getBuyerReputationDetails(buyer_id) {
  const buyer = await dbGet('SELECT * FROM buyers WHERE id = ?', [buyer_id]);
  if (!buyer) return { error: 'Buyer not found' };

  const stats = await dbGet(
    `SELECT
       COUNT(DISTINCT i.id) as total_paid,
       COUNT(DISTINCT CASE WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') <= DATE(i.due_date) THEN i.id END) as on_time_count,
       COUNT(DISTINCT CASE WHEN DATE(ROUND(l.timestamp/1000), 'unixepoch') > DATE(i.due_date) THEN i.id END) as late_count
     FROM invoices i
     LEFT JOIN ledger l ON i.id = l.invoice_id AND l.transaction_type IN ('PAYOUT', 'PAYOUT_WITH_LOSS')
     WHERE i.buyer_id = ? AND i.status = 'paid'`,
    [buyer_id]
  );

  return {
    buyer_id,
    company_name: buyer.company_name,
    category: buyer.category,
    credit_score: buyer.credit_score,
    payment_history: {
      total_paid_invoices: stats.total_paid || 0,
      on_time: stats.on_time_count || 0,
      late: stats.late_count || 0
    }
  };
}

async function getInvestorWalletBalance(investorId) {
  const row = await dbGet('SELECT wallet_balance FROM users WHERE id = ?', [investorId]);
  return { wallet_balance: row?.wallet_balance || 0 };
}

const tools = [
  {
    type: 'function',
    function: {
      name: 'getLiveInvoices',
      description: 'Get all live invoices available for investment with buyer details',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  },
  {
    type: 'function',
    function: {
      name: 'getBuyerReputationDetails',
      description: 'Get detailed reputation and payment history for a specific buyer',
      parameters: {
        type: 'object',
        properties: {
          buyer_id: { type: 'integer', description: 'The buyer ID' }
        },
        required: ['buyer_id']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'getInvestorWalletBalance',
      description: 'Get the current wallet balance of the investor',
      parameters: { type: 'object', properties: {}, required: [] }
    }
  }
];

async function executeTool(name, args, investorId) {
  switch (name) {
    case 'getLiveInvoices': return getLiveInvoices();
    case 'getBuyerReputationDetails': return getBuyerReputationDetails(args.buyer_id);
    case 'getInvestorWalletBalance': return getInvestorWalletBalance(investorId);
    default: return { error: 'Unknown tool' };
  }
}

function parsePlan(content) {
  try {
    const codeBlockMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/);
    if (codeBlockMatch) return JSON.parse(codeBlockMatch[1]);

    const firstBrace = content.indexOf('{');
    const lastBrace = content.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(content.slice(firstBrace, lastBrace + 1));
    }
    return null;
  } catch {
    return null;
  }
}

// ========== CORE PROPOSAL ENGINE (reused by manual + auto) ==========

async function generateProposalUnderMandate(investorId, goalText, budgetCap, maxTokens = 1200) {
  const investor = await dbGet('SELECT wallet_balance, name FROM users WHERE id = ?', [investorId]);
  if (!investor) throw new Error('Investor not found');

  const walletBalance = parseFloat(investor.wallet_balance || 0);
  const effectiveBudget = Math.min(budgetCap, walletBalance);

  if (effectiveBudget < 100) {
    throw new Error('Insufficient wallet balance. Minimum ₹100 required.');
  }

  const systemPrompt = `You are InvoiceFintech AI Investment Advisor. You help investors build diversified invoice investment plans.
You have access to real-time marketplace data via function calls.
Your task: analyze the investor's goal, call the provided tools to gather data, then propose a concrete investment plan.

CRITICAL RULES:
- The total investment amount must NEVER exceed the investor's budget cap or wallet balance.
- Only propose investing in invoices that are currently live with available_amount > 0.
- Diversify across buyers when possible.
- Explain your reasoning for each pick clearly.
- Return your final plan as a JSON object with this exact structure:
{
  "plan": [
    {
      "invoice_id": <number>,
      "amount": <number>,
      "reasoning": "<string explaining why this invoice fits the goal>"
    }
  ],
  "total_amount": <number>,
  "summary": "<string summarizing the overall strategy>"
}

The amount for each invoice must be <= available_amount for that invoice.
The sum of all amounts must equal total_amount.
total_amount must be <= the budget cap and <= wallet balance.`;

  const userPrompt = `Investor: ${investor.name || 'Investor'}
Wallet Balance: ₹${walletBalance}
Budget Cap: ₹${budgetCap}
Effective Budget (whichever is lower): ₹${effectiveBudget}

Investment Goal: ${goalText.trim()}

Please research the marketplace and propose an investment plan.`;

  let messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt }
  ];

  let plan = null;
  let groqRequestId = null;
  const MAX_ATTEMPTS = 5;

  console.log(`[ADVISOR] Generating proposal for investor ${investorId} | Budget: ₹${budgetCap} | Wallet: ₹${walletBalance}`);

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    logTrace(attempt + 1, 'SENDING TO GROQ', {
      model: 'llama-3.1-8b-instant',
      messageCount: messages.length,
      lastMessageRole: messages[messages.length - 1].role
    });

    const groqRes = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages,
        tools,
        tool_choice: 'auto',
        temperature: 0.3,
        max_tokens: maxTokens
      })
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('Groq API error:', groqRes.status, errText);
      throw new Error('AI service error');
    }

    const groqData = await groqRes.json();
    groqRequestId = groqData.id;
    const choice = groqData.choices?.[0];

    if (!choice) throw new Error('Invalid AI response');

    logTrace(attempt + 1, 'GROQ RESPONSE', {
      finish_reason: choice.finish_reason,
      hasToolCalls: !!choice.message?.tool_calls,
      toolCallCount: choice.message?.tool_calls?.length || 0
    });

    if (choice.finish_reason === 'tool_calls' && choice.message?.tool_calls) {
      messages.push(choice.message);
      logTrace(attempt + 1, 'MODEL REQUESTED TOOLS', {
        tool_calls: choice.message.tool_calls.map(tc => ({
          id: tc.id,
          name: tc.function?.name,
          arguments: tc.function?.arguments
        }))
      });

      for (const toolCall of choice.message.tool_calls) {
        const args = JSON.parse(toolCall.function.arguments || '{}');
        logTrace(attempt + 1, `EXECUTING TOOL: ${toolCall.function.name}`, { arguments: args });
        const result = await executeTool(toolCall.function.name, args, investorId);
        logTrace(attempt + 1, `TOOL RESULT: ${toolCall.function.name}`, {
          resultPreview: JSON.stringify(result).substring(0, 500)
        });
        messages.push({
          role: 'tool',
          tool_call_id: toolCall.id,
          content: JSON.stringify(result)
        });
      }
    } else {
      logTrace(attempt + 1, 'MODEL RETURNED FINAL ANSWER', {
        content: choice.message?.content
      });
      plan = parsePlan(choice.message?.content || '');
      break;
    }
  }

  if (!plan || !Array.isArray(plan.plan)) {
    throw new Error('AI failed to generate valid plan');
  }

  return { plan, groqRequestId, walletBalance, effectiveBudget };
}

// ========== SERVER-SIDE VALIDATION (reused by manual + auto) ==========

async function validatePlan(plan, investorId, budgetCap, walletBalance) {
  const errors = [];
  let totalAmount = 0;
  const seenInvoiceIds = new Set();

  if (plan.plan.length === 0) {
    errors.push('Plan contains no investments.');
  }

  for (const item of plan.plan) {
    if (!item.invoice_id || typeof item.amount !== 'number' || item.amount <= 0) {
      errors.push(`Invalid item: invoice_id=${item.invoice_id}, amount=${item.amount}`);
      continue;
    }
    if (seenInvoiceIds.has(item.invoice_id)) {
      errors.push(`Duplicate invoice_id: ${item.invoice_id}`);
      continue;
    }
    seenInvoiceIds.add(item.invoice_id);

    const invoice = await dbGet(
      'SELECT id, status, available_amount, invoice_number FROM invoices WHERE id = ?',
      [item.invoice_id]
    );
    if (!invoice) {
      errors.push(`Invoice ${item.invoice_id} does not exist.`);
      continue;
    }
    if (invoice.status !== 'live') {
      errors.push(`Invoice ${item.invoice_id} (${invoice.invoice_number}) is not live.`);
      continue;
    }
    if (item.amount > parseFloat(invoice.available_amount)) {
      errors.push(`Amount ₹${item.amount} exceeds available ₹${invoice.available_amount} for invoice ${item.invoice_id}.`);
      continue;
    }

    const existing = await dbGet(
      'SELECT id FROM investments WHERE investor_id = ? AND invoice_id = ? AND status = "active"',
      [investorId, item.invoice_id]
    );
    if (existing) {
      errors.push(`Already invested in invoice ${item.invoice_id} (${invoice.invoice_number}).`);
      continue;
    }

    totalAmount += item.amount;
  }

  if (totalAmount > budgetCap) {
    errors.push(`Total ₹${totalAmount} exceeds budget cap ₹${budgetCap}.`);
  }
  if (totalAmount > walletBalance) {
    errors.push(`Total ₹${totalAmount} exceeds wallet ₹${walletBalance}.`);
  }
  if (totalAmount < 100 && plan.plan.length > 0) {
    errors.push(`Total ₹${totalAmount} is below minimum ₹100.`);
  }

  return { errors, totalAmount, seenInvoiceIds };
}

// ========== MANDATE GUARDRAIL CHECKS ==========

async function checkMandateGuardrails(mandate, plan, totalAmount, investorId) {
  const errors = [];

  // 1. mandate status (checked FIRST)
  const freshMandate = await dbGet('SELECT status FROM investment_mandates WHERE id = ?', [mandate.id]);
  if (!freshMandate || freshMandate.status !== 'active') {
    return { ok: false, errors: [`Mandate status is '${freshMandate?.status || 'missing'}'`] };
  }

  // 2. budget_cap cumulative
  const spent = await dbGet(
    `SELECT COALESCE(SUM(json_extract(execution_result, '$.total_invested')), 0) as total
     FROM agent_proposals
     WHERE mandate_id = ? AND status IN ('accepted', 'partially_executed')`,
    [mandate.id]
  );
  const cumulativeSpent = parseFloat(spent?.total || 0);
  if (cumulativeSpent + totalAmount > mandate.budget_cap) {
    errors.push(`Cumulative ₹${cumulativeSpent + totalAmount} would exceed mandate budget ₹${mandate.budget_cap}.`);
  }

  // 3. max_per_invoice
  if (mandate.max_per_invoice) {
    for (const item of plan.plan) {
      if (item.amount > mandate.max_per_invoice) {
        errors.push(`₹${item.amount} exceeds max_per_invoice ₹${mandate.max_per_invoice}.`);
      }
    }
  }

  // 4. max_per_day (fresh query)
  if (mandate.max_per_day) {
    const daySpent = await dbGet(
      `SELECT COALESCE(SUM(json_extract(execution_result, '$.total_invested')), 0) as total
       FROM agent_proposals
       WHERE mandate_id = ? AND status IN ('accepted', 'partially_executed')
         AND created_at > datetime('now', '-1 day')`,
      [mandate.id]
    );
    if (parseFloat(daySpent?.total || 0) + totalAmount > mandate.max_per_day) {
      errors.push(`Daily total would exceed max_per_day ₹${mandate.max_per_day}.`);
    }
  }

  // 5. max_per_week (fresh query)
  if (mandate.max_per_week) {
    const weekSpent = await dbGet(
      `SELECT COALESCE(SUM(json_extract(execution_result, '$.total_invested')), 0) as total
       FROM agent_proposals
       WHERE mandate_id = ? AND status IN ('accepted', 'partially_executed')
         AND created_at > datetime('now', '-7 days')`,
      [mandate.id]
    );
    if (parseFloat(weekSpent?.total || 0) + totalAmount > mandate.max_per_week) {
      errors.push(`Weekly total would exceed max_per_week ₹${mandate.max_per_week}.`);
    }
  }

  // 6. max_percent_wallet (fresh wallet query)
  if (mandate.max_percent_wallet) {
    const investor = await dbGet('SELECT wallet_balance FROM users WHERE id = ?', [investorId]);
    const currentBalance = parseFloat(investor?.wallet_balance || 0);
    if (totalAmount > currentBalance * (mandate.max_percent_wallet / 100)) {
      errors.push(`₹${totalAmount} exceeds ${mandate.max_percent_wallet}% of wallet (₹${currentBalance}).`);
    }
  }

  return { ok: errors.length === 0, errors };
}

// ========== EXECUTION ENGINE (sequential, reusable) ==========

async function executePlan(plan, investorId, startingBalance, proposalId) {
  let currentBalance = startingBalance;
  const executed = [];
  const skipped = [];
  let totalInvested = 0;

  for (const item of plan.plan || []) {
    const invoice = await dbGet(
      'SELECT id, status, available_amount, invoice_number FROM invoices WHERE id = ?',
      [item.invoice_id]
    );

    if (!invoice) {
      skipped.push({ invoice_id: item.invoice_id, amount: item.amount, reason: 'Invoice no longer exists' });
      continue;
    }
    if (invoice.status !== 'live') {
      skipped.push({ invoice_id: item.invoice_id, invoice_number: invoice.invoice_number, amount: item.amount, reason: `Status: ${invoice.status}` });
      continue;
    }
    if (item.amount > parseFloat(invoice.available_amount)) {
      skipped.push({ invoice_id: item.invoice_id, invoice_number: invoice.invoice_number, amount: item.amount, reason: `Available ₹${invoice.available_amount} < planned ₹${item.amount}` });
      continue;
    }
    if (item.amount > currentBalance) {
      skipped.push({ invoice_id: item.invoice_id, invoice_number: invoice.invoice_number, amount: item.amount, reason: `Balance ₹${currentBalance} insufficient` });
      continue;
    }

    try {
      const result = await contract.invest(item.invoice_id, investorId, item.amount, currentBalance);
      executed.push({
        invoice_id: item.invoice_id,
        invoice_number: invoice.invoice_number,
        amount: item.amount,
        investment_id: result.investmentId,
        expected_return: result.expectedReturn,
        txHash: result.txHash
      });
      totalInvested += item.amount;
      currentBalance -= item.amount;
    } catch (err) {
      skipped.push({ invoice_id: item.invoice_id, invoice_number: invoice.invoice_number, amount: item.amount, reason: err.message });
    }
  }

  const status = skipped.length === 0 ? 'accepted' : executed.length > 0 ? 'partially_executed' : 'rejected';

  await dbRun(
    'UPDATE agent_proposals SET status = ?, execution_result = ?, updated_at = ? WHERE id = ?',
    [status, JSON.stringify({ executed, skipped, total_invested: totalInvested, new_balance: currentBalance }), new Date().toISOString(), proposalId]
  );

  return { status, totalInvested, currentBalance, executed, skipped };
}

// ========== TERMS & CONDITIONS ==========

router.get('/terms-status', auth, async (req, res) => {
  try {
    const user = await dbGet('SELECT terms_accepted_at FROM users WHERE id = ?', [req.user.id]);
    res.json({ accepted: !!user?.terms_accepted_at });
  } catch (err) {
    console.error('Terms status error:', err);
    res.status(500).json({ error: 'Failed to check terms status' });
  }
});

router.post('/accept-terms', auth, async (req, res) => {
  try {
    await dbRun(
      'UPDATE users SET terms_accepted_at = datetime("now") WHERE id = ?',
      [req.user.id]
    );
    res.json({ accepted: true });
  } catch (err) {
    console.error('Accept terms error:', err);
    res.status(500).json({ error: 'Failed to accept terms' });
  }
});

// ========== MANDATE CRUD ==========

router.post('/mandates', auth, async (req, res) => {
  try {
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can create mandates.' });
    }

    const { goal_text, budget_cap, max_per_invoice, max_per_day, max_per_week, max_percent_wallet } = req.body;
    if (!goal_text?.trim()) return res.status(400).json({ error: 'Goal text required.' });
    if (typeof budget_cap !== 'number' || budget_cap < 100 || budget_cap > 500000) {
      return res.status(400).json({ error: 'Budget cap must be ₹100-₹5,00,000.' });
    }

    const id = await dbRun(
      `INSERT INTO investment_mandates
       (investor_id, goal_text, budget_cap, max_per_invoice, max_per_day, max_per_week, max_percent_wallet)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, goal_text.trim(), budget_cap, max_per_invoice || null, max_per_day || null, max_per_week || null, max_percent_wallet || null]
    );

    res.json({ id, message: 'Mandate created. Execute 3 manual investments to unlock auto mode.' });
  } catch (err) {
    console.error('Create mandate error:', err);
    res.status(500).json({ error: 'Failed to create mandate.' });
  }
});

router.get('/mandates', auth, async (req, res) => {
  try {
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can view mandates.' });
    }

    const mandates = await dbAll(
      'SELECT * FROM investment_mandates WHERE investor_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );

    res.json(mandates || []);
  } catch (err) {
    console.error('Get mandates error:', err);
    res.status(500).json({ error: 'Failed to load mandates.' });
  }
});

router.put('/mandates/:id/revoke', auth, async (req, res) => {
  try {
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can revoke mandates.' });
    }

    const mandate = await dbGet(
      'SELECT * FROM investment_mandates WHERE id = ? AND investor_id = ?',
      [req.params.id, req.user.id]
    );
    if (!mandate) return res.status(404).json({ error: 'Mandate not found.' });

    await dbRun(
      'UPDATE investment_mandates SET status = ?, updated_at = datetime("now") WHERE id = ?',
      ['revoked', req.params.id]
    );

    res.json({ message: 'Mandate revoked. No further auto-investments will run.' });
  } catch (err) {
    console.error('Revoke mandate error:', err);
    res.status(500).json({ error: 'Failed to revoke mandate.' });
  }
});

router.put('/mandates/:id/enable-auto', auth, async (req, res) => {
  try {
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can enable auto mode.' });
    }

    const mandate = await dbGet(
      'SELECT * FROM investment_mandates WHERE id = ? AND investor_id = ?',
      [req.params.id, req.user.id]
    );
    if (!mandate) return res.status(404).json({ error: 'Mandate not found.' });
    if (mandate.confirmed_executions_count < 3) {
      return res.status(400).json({ error: `Need 3 confirmed executions (have ${mandate.confirmed_executions_count}).` });
    }

    await dbRun(
      'UPDATE investment_mandates SET auto_mode_unlocked = 1, auto_mode_prompt_shown = 1, updated_at = datetime("now") WHERE id = ?',
      [req.params.id]
    );

    res.json({ message: 'Auto mode enabled. Mandate will run every 15 minutes.' });
  } catch (err) {
    console.error('Enable auto error:', err);
    res.status(500).json({ error: 'Failed to enable auto mode.' });
  }
});

// ========== PHASE 1: MANUAL PROPOSE ==========

router.post('/propose', auth, async (req, res) => {
  try {
    const investorId = req.user.id;
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can use the AI advisor.' });
    }

    if (!checkRateLimit(investorId)) {
      return res.status(429).json({ error: 'Hourly proposal limit reached (max 10 per hour).' });
    }

    const { goal_text, budget_cap, mandate_id } = req.body;
    if (!goal_text?.trim()) return res.status(400).json({ error: 'Goal text required.' });
    if (typeof budget_cap !== 'number' || budget_cap < 100 || budget_cap > 500000) {
      return res.status(400).json({ error: 'Budget cap must be ₹100-₹5,00,000.' });
    }

    // Check terms
    const user = await dbGet('SELECT terms_accepted_at FROM users WHERE id = ?', [investorId]);
    if (!user?.terms_accepted_at) {
      return res.status(403).json({ error: 'Terms not accepted.' });
    }

    let mandate = null;
    if (mandate_id) {
      mandate = await dbGet(
        'SELECT * FROM investment_mandates WHERE id = ? AND investor_id = ? AND status = "active"',
        [mandate_id, investorId]
      );
      if (!mandate) return res.status(404).json({ error: 'Mandate not found or not active.' });
    }

    const { plan, groqRequestId, walletBalance } = await generateProposalUnderMandate(investorId, goal_text, budget_cap);
    const { errors, totalAmount } = await validatePlan(plan, investorId, budget_cap, walletBalance);

    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    if (errors.length > 0) {
      const proposalId = await dbRun(
        `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [investorId, goal_text.trim(), budget_cap, walletBalance, JSON.stringify({ ...plan, validation_errors: errors }), 'rejected', groqRequestId, expiresAt, mandate_id || null, 'manual']
      );
      return res.status(400).json({ error: 'Invalid plan.', details: errors, proposal_id: proposalId });
    }

    const proposalId = await dbRun(
      `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [investorId, goal_text.trim(), budget_cap, walletBalance, JSON.stringify(plan), 'proposed', groqRequestId, expiresAt, mandate_id || null, 'manual']
    );

    // Enrich for display
    const enrichedPlan = [];
    for (const item of plan.plan) {
      const invoice = await dbGet(
        `SELECT i.*, b.company_name as buyer_name, b.category, b.credit_score
         FROM invoices i JOIN buyers b ON i.buyer_id = b.id WHERE i.id = ?`,
        [item.invoice_id]
      );
      enrichedPlan.push({ ...item, invoice_number: invoice?.invoice_number, buyer_name: invoice?.buyer_name, category: invoice?.category, credit_score: invoice?.credit_score, yield_rate: invoice?.yield_rate, due_date: invoice?.due_date, available_amount: invoice?.available_amount });
    }

    res.json({
      proposal_id: proposalId,
      plan: enrichedPlan,
      total_amount: totalAmount,
      summary: plan.summary,
      budget_cap,
      wallet_balance: walletBalance,
      expires_at: expiresAt,
      mandate_id: mandate_id || null,
      training_wheels: mandate ? mandate.confirmed_executions_count < 3 : true,
      auto_mode_unlocked: mandate ? mandate.auto_mode_unlocked === 1 : false
    });

  } catch (err) {
    console.error('Advisor propose error:', err);
    res.status(500).json({ error: err.message || 'Failed to generate proposal.' });
  }
});

// ========== PHASE 2: MANUAL EXECUTE ==========

router.post('/execute', auth, async (req, res) => {
  try {
    const investorId = req.user.id;
    if (req.user.role !== 'investor') {
      return res.status(403).json({ error: 'Only investors can execute proposals.' });
    }

    const { proposal_id } = req.body;
    if (!proposal_id) return res.status(400).json({ error: 'proposal_id required.' });

    const proposal = await dbGet(
      'SELECT * FROM agent_proposals WHERE id = ? AND investor_id = ?',
      [proposal_id, investorId]
    );
    if (!proposal) return res.status(404).json({ error: 'Proposal not found.' });
    if (proposal.status !== 'proposed') return res.status(409).json({ error: `Proposal already ${proposal.status}.` });

    const now = new Date().toISOString();
    if (now > proposal.expires_at) {
      await dbRun('UPDATE agent_proposals SET status = ?, updated_at = ? WHERE id = ?', ['rejected', now, proposal_id]);
      return res.status(410).json({ error: 'Proposal expired. Generate a new one.' });
    }

    let plan;
    try { plan = JSON.parse(proposal.proposed_plan); }
    catch { return res.status(500).json({ error: 'Corrupted proposal data.' }); }

    const investor = await dbGet('SELECT wallet_balance FROM users WHERE id = ?', [investorId]);
    if (!investor) return res.status(404).json({ error: 'Investor not found.' });

    const startingBalance = parseFloat(investor.wallet_balance || 0);
    const { status, totalInvested, currentBalance, executed, skipped } = await executePlan(plan, investorId, startingBalance, proposal_id);

    // Increment mandate counter if linked
    if (proposal.mandate_id) {
      if (status === 'accepted' || status === 'partially_executed') {
        await dbRun(
          'UPDATE investment_mandates SET confirmed_executions_count = confirmed_executions_count + 1, updated_at = datetime("now") WHERE id = ?',
          [proposal.mandate_id]
        );
      }
    }

    res.json({ status, total_invested: totalInvested, new_balance: currentBalance, executed, skipped, proposal_id });

  } catch (err) {
    console.error('Advisor execute error:', err);
    res.status(500).json({ error: 'Failed to execute proposal.' });
  }
});

// ========== HISTORY ==========

router.get('/history', auth, async (req, res) => {
  try {
    if (req.user.role !== 'investor') return res.status(403).json({ error: 'Only investors.' });
    const proposals = await dbAll(
      'SELECT id, goal_text, budget_cap, status, execution_mode, created_at, expires_at FROM agent_proposals WHERE investor_id = ? ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    res.json(proposals || []);
  } catch (err) {
    console.error('Advisor history error:', err);
    res.status(500).json({ error: 'Failed to load history.' });
  }
});

// ========== AUTO-EXECUTE ENGINE (CRON) ==========

async function processAutoMandates() {
  console.log(`[MANDATE CRON ${new Date().toISOString()}] Checking for auto mandates...`);

  const mandates = await dbAll(
    `SELECT * FROM investment_mandates
     WHERE status = 'active'
       AND auto_mode_unlocked = 1
       AND (last_auto_run_at IS NULL OR last_auto_run_at < datetime('now', '-1 hour'))
     ORDER BY created_at ASC`
  );

  console.log(`[MANDATE CRON] Found ${mandates.length} mandates due for evaluation`);

  for (const mandate of mandates) {
    // ATOMIC CLAIM with stale-lock recovery
    const claim = await dbExec(
      `UPDATE investment_mandates
       SET is_processing = 1,
           last_auto_run_at = datetime('now')
       WHERE id = ?
         AND status = 'active'
         AND auto_mode_unlocked = 1
         AND (
           is_processing = 0
           OR last_auto_run_at < datetime('now', '-1 hour')
         )`,
      [mandate.id]
    );

    if (claim.changes === 0) {
      console.log(`[MANDATE ${mandate.id}] Skipped: locked by another process or not due`);
      continue;
    }

    console.log(`[MANDATE ${mandate.id}] Claimed. Generating proposal...`);

    try {
      // Re-verify mandate is still active (defense in depth)
      const freshMandate = await dbGet('SELECT * FROM investment_mandates WHERE id = ?', [mandate.id]);
      if (!freshMandate || freshMandate.status !== 'active') {
        console.log(`[MANDATE ${mandate.id}] Bailed: status changed to ${freshMandate?.status}`);
        continue;
      }

      // Generate proposal
      let plan, groqRequestId, walletBalance;
      try {
        const result = await generateProposalUnderMandate(mandate.investor_id, mandate.goal_text, mandate.budget_cap, 800);
        plan = result.plan;
        groqRequestId = result.groqRequestId;
        walletBalance = result.walletBalance;
      } catch (genErr) {
        console.log(`[MANDATE ${mandate.id}] Proposal generation failed: ${genErr.message}`);
        await dbRun(
          `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 minute'), ?, ?)`,
          [mandate.investor_id, mandate.goal_text, mandate.budget_cap, 0, JSON.stringify({ error: genErr.message }), 'rejected', null, mandate.id, 'auto']
        );
        continue;
      }

      // Validate
      const { errors, totalAmount } = await validatePlan(plan, mandate.investor_id, mandate.budget_cap, walletBalance);
      if (errors.length > 0) {
        console.log(`[MANDATE ${mandate.id}] Validation failed: ${errors.join('; ')}`);
        await dbRun(
          `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 minute'), ?, ?)`,
          [mandate.investor_id, mandate.goal_text, mandate.budget_cap, walletBalance, JSON.stringify({ ...plan, validation_errors: errors }), 'rejected', groqRequestId, mandate.id, 'auto']
        );
        continue;
      }

      // Mandate guardrails
      const guardrails = await checkMandateGuardrails(mandate, plan, totalAmount, mandate.investor_id);
      if (!guardrails.ok) {
        console.log(`[MANDATE ${mandate.id}] Guardrails blocked: ${guardrails.errors.join('; ')}`);
        await dbRun(
          `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
           VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 minute'), ?, ?)`,
          [mandate.investor_id, mandate.goal_text, mandate.budget_cap, walletBalance, JSON.stringify({ ...plan, guardrail_errors: guardrails.errors }), 'rejected', groqRequestId, mandate.id, 'auto']
        );
        continue;
      }

      // Store as proposed first (audit trail)
      const proposalId = await dbRun(
        `INSERT INTO agent_proposals (investor_id, goal_text, budget_cap, wallet_balance_at_proposal, proposed_plan, status, groq_request_id, expires_at, mandate_id, execution_mode)
         VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now', '+1 minute'), ?, ?)`,
        [mandate.investor_id, mandate.goal_text, mandate.budget_cap, walletBalance, JSON.stringify(plan), 'proposed', groqRequestId, mandate.id, 'auto']
      );

      console.log(`[MANDATE ${mandate.id}] Auto-executing proposal ${proposalId}...`);

      // Execute
      const { status, totalInvested, currentBalance, executed, skipped } = await executePlan(plan, mandate.investor_id, walletBalance, proposalId);

      console.log(`[MANDATE ${mandate.id}] Execution complete: status=${status}, invested=₹${totalInvested}, executed=${executed.length}, skipped=${skipped.length}`);

    } catch (err) {
      console.error(`[MANDATE ${mandate.id}] Unexpected error:`, err.message);
    } finally {
      // ALWAYS release lock
      await dbRun('UPDATE investment_mandates SET is_processing = 0 WHERE id = ?', [mandate.id]);
      console.log(`[MANDATE ${mandate.id}] Lock released.`);
    }
  }

  console.log(`[MANDATE CRON ${new Date().toISOString()}] Tick complete.`);
}

// 15-minute cron
setInterval(processAutoMandates, 15 * 60 * 1000);

// Expose for manual trigger
router.processAutoMandates = processAutoMandates;

module.exports = router;