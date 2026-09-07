require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 5001;

// Middleware
app.use(cors({
  origin: 'http://localhost:5173',
  credentials: true
}));
app.use(express.json());

// Static uploads
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));
if (!fs.existsSync('uploads/invoices')) {
  fs.mkdirSync('uploads/invoices', { recursive: true });
}

// Database & Blockchain
require('./database');
const { Blockchain } = require('./blockchain');
const invoiceChain = new Blockchain();
app.locals.blockchain = invoiceChain;

// Auto-mine every 60s
setInterval(() => {
  const block = invoiceChain.minePendingTransactions();
  if (block) {
    console.log(`New block mined! Index: ${block.index}, TXs: ${block.transactions.length}`);
  }
}, 60000);

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/invoices', require('./routes/invoices'));
app.use('/api/analysis', require('./routes/analysis'));
app.use('/api/investments', require('./routes/investments'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/blockchain', require('./routes/blockchain'));
app.use('/api/secondary-market', require('./routes/secondaryMarket'));
app.use('/api/auto-invest-rules', require('./routes/autoInvestRules'));
app.use('/api/ai', require('./routes/ai'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/wallet', require('./routes/wallet'));
+ app.use('/api/public', require('./routes/public'));
app.use('/api/buyers', require('./routes/buyers'));
app.use('/api/webhooks', require('./routes/webhooks'));
// Health
app.get('/api/health', (req, res) => res.json({
  status: 'OK',
  blockchain: invoiceChain.chain.length
}));

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log(`Blockchain initialized with ${invoiceChain.chain.length} blocks`);
});