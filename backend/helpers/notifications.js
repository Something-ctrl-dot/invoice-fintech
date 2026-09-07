const db = require('../database');

function createNotification(userId, title, message, type = 'info', category = null, referenceId = null) {
  return new Promise((resolve) => {
    db.run(
      `INSERT INTO notifications (user_id, title, message, type, category, reference_id) 
       VALUES (?, ?, ?, ?, ?, ?)`,
      [userId, title, message, type, category, referenceId],
      function(err) {
        if (err) {
          console.log('Notification skipped:', err.message);
          resolve(null);
        } else {
          resolve(this.lastID);
        }
      }
    );
  });
}

function createWalletTx(userId, type, amount, balanceAfter, description, category, referenceId) {
  return new Promise((resolve) => {
    db.run(
      `INSERT INTO wallet_transactions (user_id, type, amount, balance_after, description, category, reference_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, type, amount, balanceAfter, description, category, referenceId],
      function(err) {
        if (err) {
          console.log('Wallet tx skipped:', err.message);
          resolve(null);
        } else {
          resolve(this.lastID);
        }
      }
    );
  });
}

module.exports = { createNotification, createWalletTx };