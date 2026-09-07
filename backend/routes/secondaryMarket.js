const express = require('express');
const router = express.Router();
const db = require('../database');
const { auth: authenticateToken } = require('../middleware/auth');
const contract = require('../smartContractEngine');
const { createNotification, createWalletTx } = require('../helpers/notifications');

// ========== LIST AN INVESTMENT ==========
router.post('/list', authenticateToken, async (req, res) => {
  try {
    const { investment_id, sale_amount, asking_price } = req.body;
    const seller_id = req.user.id;

    const result = await contract.listOnSecondaryMarket(
      investment_id,
      seller_id,
      parseFloat(sale_amount),
      parseFloat(asking_price)
    );

    // Notify seller
    createNotification(seller_id, 'Listed for Sale',
      `Your investment is now listed on the secondary market at a ${result.discountRate.toFixed(2)}% discount`,
      'info', 'secondary', investment_id);

    res.json({
      message: 'Listed successfully',
      listing_id: result.listingId,
      discount_rate: result.discountRate
    });

  } catch (err) {
    console.log('List error:', err.message);
    const status = err.message.includes('NOT_FOUND') ? 404 :
                   err.message.includes('UNAUTHORIZED') ? 403 :
                   err.message.includes('INVALID') ? 400 :
                   err.message.includes('ALREADY_LISTED') ? 409 :
                   err.message.includes('FULL_AMOUNT') ? 400 : 500;
    res.status(status).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== GET ALL ACTIVE LISTINGS ==========
router.get('/', authenticateToken, (req, res) => {
  db.all(
    `SELECT 
      sl.id, sl.investment_id, sl.seller_id, sl.invoice_id,
      sl.original_amount, sl.sale_amount, sl.asking_price, sl.discount_rate,
      sl.status, sl.created_at,
      i.invoice_number, i.amount as invoice_amount, i.due_date, i.yield_rate,
      b.company_name as buyer_name, b.credit_score, b.category,
      u.name as seller_name
     FROM secondary_listings sl
     JOIN investments inv ON sl.investment_id = inv.id
     JOIN invoices i ON sl.invoice_id = i.id
     JOIN buyers b ON i.buyer_id = b.id
     JOIN users u ON sl.seller_id = u.id
     WHERE sl.status = 'active'
     ORDER BY sl.discount_rate ASC, sl.created_at DESC`,
    [],
    (err, rows) => {
      if (err) {
        console.error('Secondary market fetch error:', err);
        return res.status(500).json({ error: 'Database error' });
      }
      res.json(rows || []);
    }
  );
});

// ========== BUY A LISTING ==========
router.post('/:id/buy', authenticateToken, async (req, res) => {
  try {
    const listingId = req.params.id;
    const buyerId = req.user.id;

    const buyer = await new Promise((resolve, reject) => {
      db.get('SELECT wallet_balance FROM users WHERE id = ?', [buyerId], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (!buyer) return res.status(400).json({ error: 'Buyer not found' });

    const result = await contract.buySecondaryListing(listingId, buyerId, buyer.wallet_balance);

    // Wallet transactions
    createWalletTx(buyerId, 'debit', result.amount, buyer.wallet_balance - result.amount,
      `Bought secondary listing #${listingId}`, 'secondary_purchase', listingId);

    const seller = await new Promise((resolve, reject) => {
      db.get('SELECT wallet_balance FROM users WHERE id = ?', [result.sellerId], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (seller) {
      createWalletTx(result.sellerId, 'credit', result.amount, seller.wallet_balance + result.amount,
        `Sold secondary listing #${listingId}`, 'secondary_sale', listingId);
    }

    // Get listing details for notifications
    const listing = await new Promise((resolve, reject) => {
      db.get('SELECT * FROM secondary_listings WHERE id = ?', [listingId], (err, row) => {
        if (err) reject(err); else resolve(row);
      });
    });

    if (listing) {
      createNotification(buyerId, 'Purchase Confirmed',
        `You bought a secondary listing for ₹${result.amount}`, 'success', 'secondary', listingId);
      createNotification(listing.seller_id, 'Investment Sold',
        `Your secondary listing sold for ₹${result.amount}`, 'success', 'secondary', listingId);
    }

    res.json({
      message: 'Purchase successful',
      listing_id: result.listingId,
      amount: result.amount
    });

  } catch (err) {
    console.log('Buy error:', err.message);
    const status = err.message.includes('NOT_FOUND') ? 404 :
                   err.message.includes('NOT_ACTIVE') ? 400 :
                   err.message.includes('CANNOT_BUY_OWN') ? 400 :
                   err.message.includes('INSUFFICIENT') ? 400 :
                   err.message.includes('ALREADY_SOLD') ? 409 :
                   err.message.includes('OVERDUE') ? 400 :
                   err.message.includes('PAID') ? 400 : 500;
    res.status(status).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== CANCEL A LISTING ==========
router.post('/:id/cancel', authenticateToken, async (req, res) => {
  try {
    const listingId = req.params.id;
    const sellerId = req.user.id;

    const result = await contract.cancelSecondaryListing(listingId, sellerId);

    createNotification(sellerId, 'Listing Cancelled',
      'Your secondary market listing has been cancelled', 'info', 'secondary', listingId);

    res.json({ message: 'Listing cancelled', txHash: result.txHash });

  } catch (err) {
    console.log('Cancel error:', err.message);
    const status = err.message.includes('NOT_FOUND') ? 404 :
                   err.message.includes('UNAUTHORIZED') ? 403 :
                   err.message.includes('INVALID_STATE') ? 400 : 500;
    res.status(status).json({ error: err.message.split(': ')[1] || err.message });
  }
});

// ========== MY LISTINGS (seller view) ==========
router.get('/my-listings', authenticateToken, (req, res) => {
  db.all(
    `SELECT 
      sl.*,
      i.invoice_number, i.due_date, i.yield_rate,
      b.company_name as buyer_name, b.category
     FROM secondary_listings sl
     JOIN invoices i ON sl.invoice_id = i.id
     JOIN buyers b ON i.buyer_id = b.id
     WHERE sl.seller_id = ?
     ORDER BY sl.created_at DESC`,
    [req.user.id],
    (err, rows) => {
      if (err) return res.status(500).json({ error: 'Database error' });
      res.json(rows || []);
    }
  );
});

module.exports = router;