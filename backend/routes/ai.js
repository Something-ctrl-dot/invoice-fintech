const express = require('express');
const router = express.Router();
const db = require('../database');

// Keep your env var name — just put your Groq key here
const API_KEY = process.env.GEMINI_API_KEY;
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

// Promise wrappers for SQLite
const dbGet = (sql, params = []) => new Promise((resolve, reject) => {
  db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
});
const dbAll = (sql, params = []) => new Promise((resolve, reject) => {
  db.all(sql, params, (err, rows) => err ? reject(err) : resolve(rows));
});

// NO AUTH — public endpoint
router.post('/ask', async (req, res) => {
  const { question } = req.body;
  if (!question?.trim()) return res.status(400).json({ error: 'Question required' });

  // Try to get user context if token exists, but don't require it
  let userId = null;
  let userRole = null;
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    try {
      const jwt = require('jsonwebtoken');
      const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
      userId = decoded.id;
      userRole = decoded.role;
    } catch { /* ignore invalid token */ }
  }

  let retrievedContext = '';

  try {
    // ========== RETRIEVAL: Pull relevant data from SQLite ==========

    if (userRole === 'investor' && userId) {
      const [investments, wallet, marketplace] = await Promise.all([
        dbAll(
          `SELECT i.*, inv.invoice_number, inv.yield_rate, inv.due_date, inv.status as inv_status, b.company_name as buyer_name, b.category, b.credit_score 
           FROM investments i 
           JOIN invoices inv ON i.invoice_id = inv.id 
           JOIN buyers b ON inv.buyer_id = b.id 
           WHERE i.investor_id = ? ORDER BY i.purchase_date DESC LIMIT 10`,
          [userId]
        ),
        dbGet('SELECT wallet_balance, name FROM users WHERE id = ?', [userId]),
        dbAll(
          `SELECT i.*, b.company_name as buyer_name, b.category, b.credit_score 
           FROM invoices i JOIN buyers b ON i.buyer_id = b.id 
           WHERE i.status = 'live' AND i.available_amount > 0 ORDER BY i.yield_rate DESC LIMIT 5`,
          []
        )
      ]);

      retrievedContext += `USER: Investor ${wallet?.name || ''} with wallet balance ₹${wallet?.wallet_balance || 0}.\n\n`;
      retrievedContext += `MY INVESTMENTS (${investments.length} total):\n${investments.map(inv => 
        `- Invoice ${inv.invoice_number} | Buyer: ${inv.buyer_name} (${inv.category}) | Credit: ${inv.credit_score} | Invested: ₹${inv.amount} | Yield: ${inv.yield_rate}% | Status: ${inv.status} | Due: ${inv.due_date}`
      ).join('\n')}\n\n`;

      retrievedContext += `TOP MARKETPLACE OPPORTUNITIES:\n${marketplace.map(m => 
        `- ${m.buyer_name} (${m.category}, Credit: ${m.credit_score}) | ₹${m.amount} available | ${m.yield_rate}% yield | Due: ${m.due_date}`
      ).join('\n')}\n\n`;
    } 
    else if (userRole === 'msme' && userId) {
      const [invoices, buyers] = await Promise.all([
        dbAll(
          `SELECT i.*, b.company_name as buyer_name, b.credit_score, b.category 
           FROM invoices i JOIN buyers b ON i.buyer_id = b.id 
           WHERE i.msme_id = ? ORDER BY i.created_at DESC LIMIT 10`,
          [userId]
        ),
        dbAll('SELECT company_name, gst_number, credit_score, category FROM buyers ORDER BY company_name')
      ]);

      retrievedContext += `USER: MSME with ${invoices.length} invoices uploaded.\n\n`;
      retrievedContext += `MY INVOICES:\n${invoices.map(inv => 
        `- ${inv.invoice_number} | To: ${inv.buyer_name} | ₹${inv.amount} | Status: ${inv.status} | Yield: ${inv.yield_rate}% | Due: ${inv.due_date} | Buyer Credit: ${inv.credit_score}`
      ).join('\n')}\n\n`;

      retrievedContext += `REGISTERED BUYERS:\n${buyers.map(b => 
        `- ${b.company_name} (${b.category}) | GST: ${b.gst_number} | Credit Score: ${b.credit_score}`
      ).join('\n')}\n\n`;
    }
    else if (userRole === 'admin' && userId) {
      const [pending, live, users, ledger] = await Promise.all([
        dbAll('SELECT COUNT(*) as c FROM invoices WHERE status = "pending"'),
        dbAll('SELECT COUNT(*) as c FROM invoices WHERE status = "live"'),
        dbAll('SELECT role, COUNT(*) as c FROM users GROUP BY role'),
        dbAll('SELECT transaction_type, COUNT(*) as c FROM ledger GROUP BY transaction_type')
      ]);
      retrievedContext += `USER: Admin.\n`;
      retrievedContext += `PLATFORM STATS: Pending invoices: ${pending[0]?.c || 0}, Live: ${live[0]?.c || 0}.\n`;
      retrievedContext += `USERS: ${users.map(u => `${u.role}: ${u.c}`).join(', ')}.\n`;
      retrievedContext += `LEDGER: ${ledger.map(l => `${l.transaction_type}: ${l.c}`).join(', ')}.\n\n`;
    }

    // Platform knowledge base (static but useful)
    retrievedContext += `PLATFORM RULES:
- Invoices go through: pending → verified → live → funded → paid.
- Buyer must confirm debt before admin can verify.
- High risk invoices (buyer credit < 60) require admin override "ACKNOWLEDGED".
- Auto-Invest rules trigger when admin lists invoice as live.
- Auto-Sell rules list investments on Secondary Market after min days held.
- Investors earn yield = (amount × yield_rate) / 100.
- Secondary market allows selling investments at a discount.
- Duplicate invoices (same number + buyer + amount) are blocked by smart contract engine.
- Every action is logged to an immutable SHA-256 chained ledger.\n\n`;

    // ========== GENERATION: Call Groq ==========
    const systemPrompt = `You are InvoiceFintech AI, an expert assistant for an invoice discounting platform.
You have access to the user's actual data retrieved from the database below.
Answer ONLY using the retrieved data. If the answer is not in the data, say "I don't have that information in your current records."
Be concise (2-3 sentences max). If giving investment advice, always mention risk.`;

    const fullPrompt = `RETRIEVED DATA:\n${retrievedContext}\n\nUSER QUESTION: ${question}\n\nAnswer:`;

    const groqRes = await fetch(GROQ_URL, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: fullPrompt }
        ],
        temperature: 0.3,
        max_tokens: 200
      })
    });

    if (!groqRes.ok) {
      const errText = await groqRes.text();
      console.error('Groq API error:', groqRes.status, errText);
      return res.status(502).json({ error: 'AI service error' });
    }

    const groqData = await groqRes.json();
    const answer = groqData.choices?.[0]?.message?.content || 'I could not generate a response.';

    res.json({ answer, sources: userId ? 'Retrieved from live SQLite database' : 'General platform knowledge' });

  } catch (err) {
    console.error('RAG error:', err);
    res.status(500).json({ error: 'Failed to process question' });
  }
});

module.exports = router;