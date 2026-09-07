const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth } = require('../middleware/auth');
const { getLiveFinancials } = require('../services/stockData');

// Get fundamental + technical analysis for a buyer (with live data)
router.get('/buyer/:id', auth, (req, res) => {
  db.get(`
    SELECT b.*, ba.* 
    FROM buyers b 
    LEFT JOIN buyer_analysis ba ON b.id = ba.buyer_id 
    WHERE b.id = ?
  `, [req.params.id], async (err, row) => {
    if (err) return res.status(500).json({ error: 'Database error' });
    if (!row) return res.status(404).json({ error: 'Buyer not found' });

    // Fetch live data from Alpha Vantage
    const avKey = process.env.ALPHA_VANTAGE_KEY;
    const live = await getLiveFinancials(row.company_name, avKey);

    console.log('>>> Live fetch result for', row.company_name, ':', live);

    // Merge: live overrides seeded if available
    const merged = {
      ...row,
      revenue_cr: live?.revenue_cr ?? row.revenue_cr,
      profit_margin_pct: live?.profit_margin_pct ?? row.profit_margin_pct,
      debt_equity_ratio: live?.debt_equity_ratio ?? row.debt_equity_ratio,
      current_ratio: live?.current_ratio ?? row.current_ratio,
      market_cap_cr: live?.market_cap_cr ?? row.market_cap_cr,
      pe_ratio: live?.pe_ratio ?? row.pe_ratio,
      roe_pct: live?.roe_pct ?? row.roe_pct,
      ai_analysis: row.ai_analysis,
      data_source: live ? 'live + seeded' : 'seeded only'
    };

    res.json(merged);
  });
});

// AI-powered live analysis (uses Groq API)
router.post('/buyer/:id/ai', auth, async (req, res) => {
  const apiKey = process.env.OPENAI_API_KEY;

  db.get(`
    SELECT b.*, ba.* 
    FROM buyers b 
    LEFT JOIN buyer_analysis ba ON b.id = ba.buyer_id 
    WHERE b.id = ?
  `, [req.params.id], async (err, buyer) => {
    if (err || !buyer) return res.status(404).json({ error: 'Buyer not found' });

    if (!apiKey) {
      return res.json({ 
        analysis: buyer.ai_analysis || 'No analysis available.',
        source: 'pre-seeded'
      });
    }

    const prompt = `You are a senior credit analyst at an Indian invoice discounting platform. Analyze this company for short-term debt investment risk (30-90 day invoices):

Company: ${buyer.company_name}
Sector: ${buyer.sector || 'N/A'}
Credit Score: ${buyer.credit_score}/100
Category: ${buyer.category?.toUpperCase()}
Revenue: ₹${buyer.revenue_cr ? parseFloat(buyer.revenue_cr).toLocaleString() : 'N/A'} Cr
Profit Margin: ${buyer.profit_margin_pct || 'N/A'}%
Debt/Equity Ratio: ${buyer.debt_equity_ratio || 'N/A'}
Current Ratio: ${buyer.current_ratio || 'N/A'}
Market Cap: ₹${buyer.market_cap_cr ? parseFloat(buyer.market_cap_cr).toLocaleString() : 'N/A'} Cr
P/E Ratio: ${buyer.pe_ratio || 'N/A'}
ROE: ${buyer.roe_pct || 'N/A'}%

Provide exactly 3 short paragraphs:
1. FUNDAMENTAL HEALTH: Assess profitability, leverage, and liquidity
2. INVOICE RISK: Evaluate likelihood of payment default within 90 days
3. INVESTMENT VERDICT: Conservative / Moderate / Aggressive with one-line reasoning

Use professional tone. Max 200 words.`;

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
          max_tokens: 400
        })
      });

      const data = await response.json();

      if (data.error) {
        console.log('Groq API error:', data.error);
        throw new Error(data.error.message || 'Groq API error');
      }

      const analysis = data.choices[0].message.content;
      res.json({ analysis, source: 'ai-generated' });
    } catch (e) {
      console.log('AI generation failed:', e.message);
      res.json({ 
        analysis: buyer.ai_analysis || 'Analysis temporarily unavailable.',
        source: 'fallback',
        error: e.message
      });
    }
  });
});

module.exports = router;