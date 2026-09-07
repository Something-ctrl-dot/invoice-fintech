-- Create secondary market listings table
CREATE TABLE IF NOT EXISTS secondary_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  investment_id INTEGER NOT NULL,
  seller_id INTEGER NOT NULL,
  invoice_id INTEGER NOT NULL,
  original_amount REAL NOT NULL,
  sale_amount REAL NOT NULL,
  asking_price REAL NOT NULL,
  discount_rate REAL NOT NULL,
  status TEXT DEFAULT 'active', -- active, sold, cancelled
  buyer_id INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  sold_at DATETIME,
  FOREIGN KEY (investment_id) REFERENCES investments(id),
  FOREIGN KEY (seller_id) REFERENCES users(id),
  FOREIGN KEY (invoice_id) REFERENCES invoices(id),
  FOREIGN KEY (buyer_id) REFERENCES users(id)
);

-- Add status to investments if not exists (for 'listed' state)
ALTER TABLE investments ADD COLUMN status TEXT DEFAULT 'active';