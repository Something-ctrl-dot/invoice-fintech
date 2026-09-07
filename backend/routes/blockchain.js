const express = require('express');
const router = express.Router();

router.get('/chain', (req, res) => {
  const chain = req.app.locals.blockchain;
  res.json({
    length: chain.chain.length,
    isValid: chain.isChainValid(),
    chain: chain.chain.map(block => ({
      index: block.index,
      timestamp: new Date(block.timestamp).toISOString(),
      transactions: block.transactions.length,
      hash: block.hash,
      previousHash: block.previousHash,
      nonce: block.nonce
    }))
  });
});

router.get('/validate', (req, res) => {
  res.json(req.app.locals.blockchain.isChainValid());
});

router.get('/invoice/:id/history', (req, res) => {
  const history = req.app.locals.blockchain.getInvoiceHistory(parseInt(req.params.id));
  res.json(history);
});

router.post('/mine', (req, res) => {
  const block = req.app.locals.blockchain.minePendingTransactions();
  if (!block) return res.json({ message: 'No pending transactions' });
  res.json({
    message: 'Block mined!',
    block: {
      index: block.index,
      hash: block.hash,
      transactions: block.transactions.length,
      nonce: block.nonce
    }
  });
});

router.post('/tamper-demo', (req, res) => {
  const chain = req.app.locals.blockchain;
  if (chain.chain.length > 1) {
    chain.chain[1].transactions[0].amount = 999999;
    chain.chain[1].hash = chain.chain[1].calculateHash();
    const validation = chain.isChainValid();
    res.json({
      message: 'Tampering attempted on Block 1',
      validation,
      lesson: 'The hash no longer matches proof-of-work. Tampering detected instantly.'
    });
  } else {
    res.json({ message: 'Need more blocks. Do transactions then mine.' });
  }
});

module.exports = router;