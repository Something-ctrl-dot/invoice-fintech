const crypto = require('crypto');

class Block {
  constructor(index, timestamp, transactions, previousHash = '') {
    this.index = index;
    this.timestamp = timestamp;
    this.transactions = transactions || [];
    this.previousHash = previousHash;
    this.nonce = 0;
    this.hash = this.calculateHash();
  }

  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(this.index + this.previousHash + this.timestamp + JSON.stringify(this.transactions) + this.nonce)
      .digest('hex');
  }
}

class Blockchain {
  constructor() {
    this.chain = [this.createGenesisBlock()];
    this.pendingTransactions = [];
    this.difficulty = 2;
  }

  createGenesisBlock() {
    return new Block(0, Date.now(), [{ type: 'GENESIS', message: 'InvoiceFintech Chain Started' }]);
  }

  getLatestBlock() {
    return this.chain[this.chain.length - 1];
  }

  addBlock(data) {
    const block = new Block(
      this.chain.length,
      Date.now(),
      [data],
      this.getLatestBlock().hash
    );
    this.chain.push(block);
    return block;
  }

  addTransaction(transaction) {
    this.pendingTransactions.push(transaction);
  }

  minePendingTransactions() {
    if (this.pendingTransactions.length === 0) return null;

    const block = new Block(
      this.chain.length,
      Date.now(),
      this.pendingTransactions,
      this.getLatestBlock().hash
    );

    this.chain.push(block);
    this.pendingTransactions = [];
    return block;
  }

  isChainValid() {
    for (let i = 1; i < this.chain.length; i++) {
      const current = this.chain[i];
      const previous = this.chain[i - 1];

      if (current.hash !== current.calculateHash()) return false;
      if (current.previousHash !== previous.hash) return false;
    }
    return true;
  }

  getInvoiceHistory(invoiceId) {
    const history = [];
    for (const block of this.chain) {
      for (const tx of block.transactions) {
        if (tx.invoice_id === invoiceId || tx.invoiceId === invoiceId) {
          history.push({
            ...tx,
            blockHash: block.hash,
            blockIndex: block.index,
            timestamp: block.timestamp
          });
        }
      }
    }
    return history;
  }
}

module.exports = { Blockchain, Block };