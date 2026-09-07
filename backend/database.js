const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const db = new sqlite3.Database(path.join(__dirname, 'invoicefintech.db'));

db.serialize(() => {
  // ─── Schema: users (with platform role) ───────────────────────────────────
  // MUST create first — fresh DB has no users table, so the migration query below would find nothing
  db.run(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT CHECK(role IN ('msme','investor','admin','platform')) DEFAULT 'investor',
    phone TEXT,
    gst_number TEXT,
    business_name TEXT,
    wallet_balance REAL DEFAULT 50000,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Migration: expand role constraint on existing (old) users table
  db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'", [], (err, row) => {
    if (!err && row && row.sql && !row.sql.includes("'platform'")) {
      console.log('Migration: expanding users role constraint to include platform...');
      db.run("PRAGMA foreign_keys = OFF");
      db.serialize(() => {
        db.run(`CREATE TABLE users_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT UNIQUE NOT NULL,
          password TEXT NOT NULL,
          role TEXT CHECK(role IN ('msme','investor','admin','platform')) DEFAULT 'investor',
          phone TEXT,
          gst_number TEXT,
          business_name TEXT,
          wallet_balance REAL DEFAULT 50000,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);
        db.run(`INSERT INTO users_new SELECT * FROM users`);
        db.run(`DROP TABLE users`);
        db.run(`ALTER TABLE users_new RENAME TO users`);
        db.run("PRAGMA foreign_keys = ON");
        console.log('Migration: users role constraint expanded successfully');
      });
    }
  });

  // ─── Schema: buyers ───────────────────────────────────────────────────────
  db.run(`CREATE TABLE IF NOT EXISTS buyers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_name TEXT NOT NULL,
    gst_number TEXT UNIQUE NOT NULL,
    credit_score INTEGER DEFAULT 75,
    category TEXT CHECK(category IN ('psu','bluechip','private')) DEFAULT 'private',
    risk_weight REAL DEFAULT 1.0
  )`);

  // ─── Schema: invoices (with recourse_type) ──────────────────────────────
  db.run(`CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    msme_id INTEGER NOT NULL,
    buyer_id INTEGER NOT NULL,
    invoice_number TEXT NOT NULL,
    amount REAL NOT NULL,
    available_amount REAL NOT NULL,
    yield_rate REAL DEFAULT 10,
    due_date TEXT NOT NULL,
    status TEXT CHECK(status IN ('pending','verified','live','funded','paid')) DEFAULT 'pending',
    risk_score INTEGER,
    risk_flag TEXT DEFAULT 'low',
    invoice_hash TEXT,
    irn TEXT,
    buyer_confirmation_status TEXT DEFAULT 'pending',
    verification_notes TEXT,
    verified_by INTEGER,
    buyer_accepted INTEGER DEFAULT 0,
    cersai_registered INTEGER DEFAULT 0,
    recourse_type TEXT CHECK(recourse_type IN ('recourse','non_recourse')) DEFAULT 'non_recourse',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Migration: add recourse_type if missing
  db.all("PRAGMA table_info(invoices)", [], (err, columns) => {
    if (!err && columns && !columns.some(c => c.name === 'recourse_type')) {
      db.run("ALTER TABLE invoices ADD COLUMN recourse_type TEXT CHECK(recourse_type IN ('recourse','non_recourse')) DEFAULT 'non_recourse'", (alterErr) => {
        if (alterErr) console.log('Migration note (invoices.recourse_type):', alterErr.message);
        else console.log('Migration: added recourse_type to invoices');
      });
    }
  });

  // ─── Schema: investments (with is_platform_stake + actual_payout) ─────────
  db.run(`CREATE TABLE IF NOT EXISTS investments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL,
    investor_id INTEGER NOT NULL,
    amount REAL NOT NULL,
    expected_return REAL NOT NULL,
    yield_rate REAL DEFAULT 10,
    status TEXT DEFAULT 'active',
    purchase_date DATETIME DEFAULT CURRENT_TIMESTAMP,
    maturity_date TEXT,
    purchase_price REAL,
    is_platform_stake INTEGER DEFAULT 0,
    actual_payout REAL
  )`);

  // Migration: add is_platform_stake if missing
  db.all("PRAGMA table_info(investments)", [], (err, columns) => {
    if (!err && columns && !columns.some(c => c.name === 'is_platform_stake')) {
      db.run("ALTER TABLE investments ADD COLUMN is_platform_stake INTEGER DEFAULT 0", (alterErr) => {
        if (alterErr) console.log('Migration note (investments.is_platform_stake):', alterErr.message);
        else console.log('Migration: added is_platform_stake to investments');
      });
    }
  });

  // Migration: add actual_payout column if missing (NULL = not yet paid out, 0 = valid wipeout outcome)
  db.all("PRAGMA table_info(investments)", [], (err, columns) => {
    if (!err && columns && !columns.some(c => c.name === 'actual_payout')) {
      db.run("ALTER TABLE investments ADD COLUMN actual_payout REAL", (alterErr) => {
        if (alterErr) console.log('Migration note (investments.actual_payout):', alterErr.message);
        else console.log('Migration: added actual_payout to investments (defaults NULL)');
      });
    }
  });


  // Migration: add actual_payout if missing (NULL default — "not yet paid")
  db.all("PRAGMA table_info(investments)", [], (err, columns) => {
    if (!err && columns && !columns.some(c => c.name === 'actual_payout')) {
      db.run("ALTER TABLE investments ADD COLUMN actual_payout REAL", (alterErr) => {
        if (alterErr) console.log('Migration note (investments.actual_payout):', alterErr.message);
        else console.log('Migration: added actual_payout to investments (NULL default)');
      });
    }
  });

  // Migration: add purchase_price if missing
  db.run(`ALTER TABLE investments ADD COLUMN purchase_price REAL`, (err) => {
    if (err && !err.message.includes('duplicate column')) {
      console.log('Migration note:', err.message);
    }
  });

  db.run(`CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    hash TEXT NOT NULL,
    previous_hash TEXT,
    transaction_type TEXT NOT NULL,
    invoice_id INTEGER,
    from_user_id INTEGER,
    to_user_id INTEGER,
    amount REAL,
    timestamp INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS buyer_analysis (
    buyer_id INTEGER PRIMARY KEY,
    sector TEXT,
    revenue_cr REAL,
    profit_margin_pct REAL,
    debt_equity_ratio REAL,
    current_ratio REAL,
    market_cap_cr REAL,
    pe_ratio REAL,
    roe_pct REAL,
    ai_analysis TEXT,
    FOREIGN KEY (buyer_id) REFERENCES buyers(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS secondary_listings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investment_id INTEGER NOT NULL,
    seller_id INTEGER NOT NULL,
    invoice_id INTEGER NOT NULL,
    original_amount REAL NOT NULL,
    sale_amount REAL NOT NULL,
    asking_price REAL NOT NULL,
    discount_rate REAL NOT NULL,
    status TEXT DEFAULT 'active',
    buyer_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    sold_at DATETIME,
    FOREIGN KEY (investment_id) REFERENCES investments(id),
    FOREIGN KEY (seller_id) REFERENCES users(id),
    FOREIGN KEY (invoice_id) REFERENCES invoices(id),
    FOREIGN KEY (buyer_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS auto_invest_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investor_id INTEGER NOT NULL,
    name TEXT DEFAULT 'Auto Invest Rule',
    min_yield REAL DEFAULT 12,
    max_amount_per_deal REAL DEFAULT 25000,
    categories TEXT DEFAULT 'psu,bluechip,private',
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (investor_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS auto_sell_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    investment_id INTEGER NOT NULL,
    investor_id INTEGER NOT NULL,
    target_discount_rate REAL DEFAULT 5,
    min_days_held INTEGER DEFAULT 7,
    status TEXT DEFAULT 'active',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (investment_id) REFERENCES investments(id),
    FOREIGN KEY (investor_id) REFERENCES users(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS auto_invest_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id INTEGER,
    investor_id INTEGER,
    invoice_id INTEGER,
    amount REAL,
    status TEXT,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS auto_sell_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    rule_id INTEGER NOT NULL,
    investment_id INTEGER NOT NULL,
    investor_id INTEGER NOT NULL,
    invoice_id INTEGER,
    amount REAL,
    asking_price REAL,
    status TEXT NOT NULL,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS buyer_confirmations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL,
    buyer_id INTEGER NOT NULL,
    status TEXT DEFAULT 'pending',
    confirmed_at DATETIME,
    confirmation_token TEXT UNIQUE,
    notes TEXT,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id),
    FOREIGN KEY (buyer_id) REFERENCES buyers(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS invoice_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    invoice_id INTEGER NOT NULL,
    file_name TEXT,
    file_path TEXT,
    file_hash TEXT,
    uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (invoice_id) REFERENCES invoices(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT DEFAULT 'info',
    category TEXT,
    reference_id INTEGER,
    reference_type TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS wallet_transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT CHECK(type IN ('credit','debit')) NOT NULL,
    amount REAL NOT NULL,
    balance_after REAL NOT NULL,
    description TEXT,
    category TEXT,
    reference_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // Migration: add reason column to auto_invest_logs if missing
  db.all("PRAGMA table_info(auto_invest_logs)", [], (err, columns) => {
    if (!err && columns && !columns.some(c => c.name === 'reason')) {
      db.run("ALTER TABLE auto_invest_logs ADD COLUMN reason TEXT", (alterErr) => {
        if (alterErr) console.log('Migration note (auto_invest_logs.reason):', alterErr.message);
        else console.log('Migration: added reason column to auto_invest_logs');
      });
    }
  });

  // ─── Seed sample buyers ──────────────────────────────────────────────────
  const buyers = [
    ['Bharat Petroleum', '27AABCB1234C1Z5', 95, 'psu', 0.5],
    ['Reliance Industries', '27AAACR5055K1Z8', 92, 'bluechip', 0.6],
    ['Tata Motors', '27AAACT3957G1Z7', 88, 'bluechip', 0.7],
    ['Infosys', '29AAACI4798L1ZU', 90, 'bluechip', 0.6],
    ['Local Pvt Ltd', '27AAPFU1234C1Z2', 65, 'private', 1.5]
  ];

  const stmt = db.prepare('INSERT OR IGNORE INTO buyers (company_name, gst_number, credit_score, category, risk_weight) VALUES (?, ?, ?, ?, ?)');
  buyers.forEach(b => stmt.run(b));
  stmt.finalize();

  // ─── Seed admin user ────────────────────────────────────────────────────
  bcrypt.hash('admin123', 10, (err, hash) => {
    if (err) console.log('Hash error:', err);
    db.run('INSERT OR IGNORE INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
      ['Admin User', 'admin@invoicefintech.com', hash, 'admin', 100000], function(err) {
        if (err) console.log('Admin seed error:', err);
        else console.log('Admin user ready: admin@invoicefintech.com / admin123');
      });
  });

  // ─── Seed platform co-investor user ───────────────────────────────────────
  bcrypt.hash('platform123', 10, (err, hash) => {
    if (!err) {
      db.run('INSERT OR IGNORE INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
        ['Platform Co-Investor', 'platform@invoicefintech.com', hash, 'platform', 100000000], function(err) {
          if (err) console.log('Platform seed error:', err);
          else console.log('Platform user ready: platform@invoicefintech.com / platform123 (₹10Cr wallet)');
        });
    }
  });

  // ─── Seed demo MSME ───────────────────────────────────────────────────────
  bcrypt.hash('demo123', 10, (err, hash) => {
    if (!err) {
      db.run('INSERT OR IGNORE INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
        ['Demo MSME', 'demo@msme.com', hash, 'msme', 50000]);
    }
  });

  // ─── Seed demo investor ─────────────────────────────────────────────────
  bcrypt.hash('demo123', 10, (err, hash) => {
    if (!err) {
      db.run('INSERT OR IGNORE INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
        ['Demo Investor', 'demo@investor.com', hash, 'investor', 100000]);
    }
  });

  // ─── Seed analysis data for buyers ──────────────────────────────────────
  setTimeout(() => {
    const analysisData = [
      [1, 'Oil & Gas', 450000, 8.5, 0.85, 1.35, 850000, 12.4, 18.2, 
       'Bharat Petroleum is a Maharatna PSU with strong government backing. Revenue exceeds ₹4.5L Cr with stable profit margins. Low debt-equity ratio (0.85) indicates conservative leverage. Current ratio of 1.35 shows adequate short-term liquidity. Recommended for conservative investors seeking stable returns.'],
      [2, 'Conglomerate', 920000, 12.8, 0.72, 1.48, 1850000, 22.1, 15.6,
       'Reliance Industries demonstrates diversified revenue streams across telecom, retail, and energy. Strong profit margins at 12.8% with manageable debt. Market cap leadership provides stability. Suitable for moderate-risk investors.'],
      [3, 'Automotive', 380000, 6.2, 1.15, 1.12, 280000, 18.5, 12.4,
       'Tata Motors shows improving EV transition momentum but carries higher debt-equity (1.15) due to capital-intensive operations. Current ratio is tight at 1.12. Creditworthy but monitor quarterly debt levels.'],
      [4, 'IT Services', 165000, 18.5, 0.12, 2.85, 620000, 28.3, 32.1,
       'Infosys represents premium IT services with exceptional profit margins (18.5%) and near-zero debt. Current ratio of 2.85 reflects strong cash reserves. Lowest risk profile among peers. Ideal for conservative capital allocation.'],
      [5, 'Manufacturing', 45, 4.2, 2.85, 0.95, 120, 8.4, 6.8,
       'Local Pvt Ltd is a small-cap private entity with limited financial transparency. High debt-equity (2.85) and thin current ratio (0.95) signal elevated risk. Only suitable for aggressive investors with high risk appetite.']
    ];

    const stmt = db.prepare(`INSERT OR REPLACE INTO buyer_analysis 
      (buyer_id, sector, revenue_cr, profit_margin_pct, debt_equity_ratio, current_ratio, market_cap_cr, pe_ratio, roe_pct, ai_analysis) 
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    analysisData.forEach(row => stmt.run(row));
    stmt.finalize();
    console.log('Buyer analysis data seeded.');
  }, 500);

  console.log('Database ready! Sample buyers inserted.');
});

module.exports = db;