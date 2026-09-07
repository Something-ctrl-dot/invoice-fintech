const db = require('../database');
const contract = require('../smartContractEngine');
const bcrypt = require('bcryptjs');
const { createNotification, createWalletTx } = require('../helpers/notifications');

// ─── UTILS ──────────────────────────────────────────────────────────────────

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => err ? reject(err) : resolve(row));
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function(err) {
      err ? reject(err) : resolve(this.lastID);
    });
  });
}

function weightedRandomDay() {
  const r = Math.random();
  if (r < 0.60) return Math.floor(Math.random() * 30);      // 0-30 days (60%)
  if (r < 0.90) return 30 + Math.floor(Math.random() * 30); // 30-60 days (30%)
  return 60 + Math.floor(Math.random() * 30);                // 60-90 days (10%)
}

function randomDateInLast90Days() {
  const daysAgo = weightedRandomDay();
  const d = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
  return d.toISOString().split('T')[0];
}

function randomAmount() {
  return Math.round((15000 + Math.random() * 185000) / 100) * 100; // ₹15k–₹2L, rounded to ₹100
}

function randomGST() {
  const prefixes = ['27', '29', '33', '07', '06', '24'];
  const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
  const alphaNum = Array.from({ length: 10 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 36)]).join('');
  const suffix = String.fromCharCode(65 + Math.floor(Math.random() * 26)) + Math.floor(Math.random() * 10);
  return `${prefix}${alphaNum}1Z${suffix}`;
}

function randomDueDate(createdAt) {
  const created = new Date(createdAt);
  const days = 15 + Math.floor(Math.random() * 75); // 15-90 days after creation
  const due = new Date(created.getTime() + days * 24 * 60 * 60 * 1000);
  return due.toISOString().split('T')[0];
}

function fmt(n) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
}

// ─── DATA ───────────────────────────────────────────────────────────────────

const BUYERS = [
  { name: 'Bharat Petroleum Corporation Ltd', gst: '27AABCB1234C1Z5', score: 95, cat: 'psu', weight: 0.5 },
  { name: 'Oil & Natural Gas Corp', gst: '27AADCO1234C1Z6', score: 93, cat: 'psu', weight: 0.5 },
  { name: 'NTPC Limited', gst: '27AAACN1234C1Z7', score: 91, cat: 'psu', weight: 0.55 },
  { name: 'Reliance Industries Ltd', gst: '27AAACR5055K1Z8', score: 92, cat: 'bluechip', weight: 0.6 },
  { name: 'Tata Motors Ltd', gst: '27AAACT3957G1Z7', score: 88, cat: 'bluechip', weight: 0.7 },
  { name: 'Infosys Ltd', gst: '29AAACI4798L1ZU', score: 90, cat: 'bluechip', weight: 0.6 },
  { name: 'HDFC Bank Ltd', gst: '27AAACH1234C1Z8', score: 94, cat: 'bluechip', weight: 0.55 },
  { name: 'ICICI Bank Ltd', gst: '27AAACI1234C1Z9', score: 93, cat: 'bluechip', weight: 0.6 },
  { name: 'Adani Enterprises Ltd', gst: '24AAACA1234C1Z1', score: 82, cat: 'bluechip', weight: 0.8 },
  { name: 'Local Pvt Ltd', gst: '27AAPFU1234C1Z2', score: 65, cat: 'private', weight: 1.5 },
  { name: 'Sharma Manufacturing Co', gst: '27AACFS1234C1Z3', score: 58, cat: 'private', weight: 1.8 },
  { name: 'Patel Logistics Services', gst: '29AADFP1234C1Z4', score: 62, cat: 'private', weight: 1.6 },
  { name: 'Kumar Steel Traders', gst: '33AAACK1234C1Z5', score: 55, cat: 'private', weight: 1.9 },
  { name: 'Verma Agro Exports', gst: '07AAAFV1234C1Z6', score: 60, cat: 'private', weight: 1.7 },
  { name: 'Reddy Construction Pvt Ltd', gst: '36AACAR1234C1Z7', score: 57, cat: 'private', weight: 1.85 }
];

const MSME_NAMES = [
  'Shree Ganesh Engineering Works',
  'Patel Textile Mills Pvt Ltd',
  'Krishna Agro Products',
  'Aarti Packaging Solutions',
  'Rajendra Steel Fabricators',
  'Lakshmi Food Processing Unit',
  'Verma Electrical Components',
  'Sundaram Plastics & Polymers',
  'Mehta Auto Parts Ltd',
  'Bharat Handloom Exports',
  'Singh Refrigeration Services',
  'Gupta Cement Suppliers'
];

const INVESTOR_NAMES = [
  'Rahul Sharma', 'Priya Patel', 'Amit Kumar', 'Sneha Reddy',
  'Vikram Singh', 'Ananya Gupta', 'Rajesh Iyer', 'Neha Mehta',
  'Arun Nair', 'Divya Joshi'
];

// ─── MAIN ─────────────────────────────────────────────────────────────────────

async function seed() {
  console.log('🔍 Checking for existing data...');
  const existing = await dbGet('SELECT COUNT(*) as cnt FROM invoices');
  if (existing.cnt > 5) {
    console.log(`⚠️  Database already has ${existing.cnt} invoices. Aborting to prevent duplication.`);
    console.log('   If you want to re-seed, wipe the DB first (delete invoicefintech.db).');
    process.exit(0);
  }

  console.log('🌱 Starting demo data seed...\n');

  // ─── 1. CREATE BUYERS ───────────────────────────────────────────────────
  console.log('🏢 Creating 15 buyers...');
  const buyerIds = [];
  for (const b of BUYERS) {
    const id = await dbRun(
      'INSERT OR IGNORE INTO buyers (company_name, gst_number, credit_score, category, risk_weight) VALUES (?, ?, ?, ?, ?)',
      [b.name, b.gst, b.score, b.cat, b.weight]
    );
    // If IGNORE fired, fetch existing id
    if (!id) {
      const row = await dbGet('SELECT id FROM buyers WHERE gst_number = ?', [b.gst]);
      buyerIds.push(row.id);
    } else {
      buyerIds.push(id);
    }
  }
  console.log(`   ✓ ${buyerIds.length} buyers ready`);

  // ─── 2. CREATE MSMEs ──────────────────────────────────────────────────────
  console.log('🏭 Creating 12 MSMEs...');
  const msmeIds = [];
  for (let i = 0; i < MSME_NAMES.length; i++) {
    const hash = await bcrypt.hash('demo123', 10);
    const id = await dbRun(
      'INSERT INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
      [MSME_NAMES[i], `msme${i+1}@demo.com`, hash, 'msme', 50000 + Math.floor(Math.random() * 100000)]
    );
    msmeIds.push(id);
  }
  console.log(`   ✓ ${msmeIds.length} MSMEs ready`);

  // ─── 3. CREATE INVESTORS ──────────────────────────────────────────────────
  console.log('💰 Creating 10 investors...');
  const investorIds = [];
  for (let i = 0; i < INVESTOR_NAMES.length; i++) {
    const hash = await bcrypt.hash('demo123', 10);
    const id = await dbRun(
      'INSERT INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
      [INVESTOR_NAMES[i], `investor${i+1}@demo.com`, hash, 'investor', 200000 + Math.floor(Math.random() * 300000)]
    );
    investorIds.push(id);
  }
  console.log(`   ✓ ${investorIds.length} investors ready`);

  // ─── 4. ENSURE ADMIN EXISTS ───────────────────────────────────────────────
  let admin = await dbGet('SELECT id FROM users WHERE role = "admin" LIMIT 1');
  if (!admin) {
    const hash = await bcrypt.hash('admin123', 10);
    const adminId = await dbRun(
      'INSERT INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
      ['Admin User', 'admin@invoicefintech.com', hash, 'admin', 100000]
    );
    admin = { id: adminId };
    console.log('   ✓ Admin user created');
  }

  // ─── 5. ENSURE PLATFORM USER EXISTS ───────────────────────────────────────
  let platform = await dbGet('SELECT id, wallet_balance FROM users WHERE role = "platform" LIMIT 1');
  if (!platform) {
    const hash = await bcrypt.hash('platform123', 10);
    const platformId = await dbRun(
      'INSERT INTO users (name, email, password, role, wallet_balance) VALUES (?, ?, ?, ?, ?)',
      ['Platform Co-Investor', 'platform@invoicefintech.com', hash, 'platform', 100000000]
    );
    platform = { id: platformId, wallet_balance: 100000000 };
    console.log('   ✓ Platform user created');
  }

  // ─── 6. CREATE INVOICES ───────────────────────────────────────────────────
  console.log('\n📄 Creating 45 invoices across all statuses...');

  // Status distribution: 18 paid, 9 funded, 11 live, 5 verified, 2 pending
  const statusPlan = [
    ...Array(13).fill('paid_full_ontime'),
    ...Array(3).fill('paid_full_late'),
    ...Array(2).fill('paid_partial_default'),
    ...Array(9).fill('funded'),
    ...Array(11).fill('live'),
    ...Array(5).fill('verified'),
    ...Array(2).fill('pending')
  ];

  // Shuffle
  for (let i = statusPlan.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [statusPlan[i], statusPlan[j]] = [statusPlan[j], statusPlan[i]];
  }

  let created = 0;
  for (const plan of statusPlan) {
    created++;
    const msmeId = msmeIds[Math.floor(Math.random() * msmeIds.length)];
    const buyerId = buyerIds[Math.floor(Math.random() * buyerIds.length)];
    const buyer = BUYERS[buyerIds.indexOf(buyerId)];
    const amount = randomAmount();
    const createdAt = randomDateInLast90Days();
    const dueDate = randomDueDate(createdAt);
    const recourseType = Math.random() < 0.35 ? 'recourse' : 'non_recourse';
    const invNum = `INV-${2024}-${String(1000 + created).slice(1)}`;

    // Register invoice
    const result = await contract.registerInvoice({
      msme_id: msmeId,
      buyer_id: buyerId,
      buyer_gst: buyer.gst,
      invoice_number: invNum,
      amount: amount,
      due_date: dueDate,
      irn: null,
      recourse_type: recourseType
    });

    const invoiceId = result.invoiceId;

    // Backdate created_at
    await dbRun('UPDATE invoices SET created_at = ? WHERE id = ?', [createdAt, invoiceId]);

    // ─── PENDING: stop here ────────────────────────────────────────────────
    if (plan === 'pending') {
      console.log(`   [${created}/45] ${invNum} → pending`);
      continue;
    }

    // ─── VERIFIED+: buyer confirms ─────────────────────────────────────────
    await contract.buyerConfirm(result.buyer_confirmation_token, 'Confirmed via demo seed');

    // ─── VERIFIED: stop here ──────────────────────────────────────────────
    if (plan === 'verified') {
      await contract.verifyInvoice(invoiceId, admin.id, 'Verified for demo platform listing', null);
      await dbRun('UPDATE invoices SET created_at = ? WHERE id = ?', [createdAt, invoiceId]);
      console.log(`   [${created}/45] ${invNum} → verified`);
      continue;
    }

    // ─── LIVE/FUNDED/PAID: verify + list live ─────────────────────────────
    await contract.verifyInvoice(invoiceId, admin.id, 'Verified for demo platform listing', null);
    await contract.listLive(invoiceId, admin.id);
    await contract.platformAutoInvest(invoiceId);

    // Backdate again after status changes
    await dbRun('UPDATE invoices SET created_at = ? WHERE id = ?', [createdAt, invoiceId]);

    // ─── LIVE: partial investor fills ───────────────────────────────────────
    if (plan === 'live') {
      const fillPct = 0.2 + Math.random() * 0.5; // 20-70% of remaining filled by investors
      const remaining = await dbGet('SELECT available_amount FROM invoices WHERE id = ?', [invoiceId]);
      const investAmt = Math.floor(remaining.available_amount * fillPct / 100) * 100;
      if (investAmt >= 1000) {
        const invId = investorIds[Math.floor(Math.random() * investorIds.length)];
        const invUser = await dbGet('SELECT wallet_balance FROM users WHERE id = ?', [invId]);
        try {
          await contract.invest(invoiceId, invId, investAmt, invUser.wallet_balance);
        } catch (e) {
          console.log(`      Invest skipped: ${e.message}`);
        }
      }
      console.log(`   [${created}/45] ${invNum} → live (partially filled)`);
      continue;
    }

    // ─── FUNDED/PAID: fill completely ───────────────────────────────────────
    let remaining = await dbGet('SELECT available_amount FROM invoices WHERE id = ?', [invoiceId]);
    while (remaining.available_amount > 1000) {
      const invId = investorIds[Math.floor(Math.random() * investorIds.length)];
      const invUser = await dbGet('SELECT wallet_balance FROM users WHERE id = ?', [invId]);
      const investAmt = Math.min(
        remaining.available_amount,
        Math.max(1000, Math.floor((0.3 + Math.random() * 0.7) * remaining.available_amount / 100) * 100)
      );
      if (investAmt < 1000 || invUser.wallet_balance < investAmt) break;
      try {
        await contract.invest(invoiceId, invId, investAmt, invUser.wallet_balance);
      } catch (e) {
        break;
      }
      remaining = await dbGet('SELECT available_amount FROM invoices WHERE id = ?', [invoiceId]);
    }

    // ─── FUNDED: stop here ─────────────────────────────────────────────────
    if (plan === 'funded') {
      console.log(`   [${created}/45] ${invNum} → funded`);
      continue;
    }

    // ─── PAID: simulate payout ────────────────────────────────────────────
    if (plan === 'paid_full_ontime') {
      await contract.distributePayout(invoiceId, admin.id);
      await createPayoutNotifications(invoiceId, admin.id, 'full');
      console.log(`   [${created}/45] ${invNum} → paid (full, on-time)`);
    } else if (plan === 'paid_full_late') {
      // Simulate "late" by backdating due_date to before today
      const pastDue = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      await dbRun('UPDATE invoices SET due_date = ? WHERE id = ?', [pastDue, invoiceId]);
      await contract.distributePayout(invoiceId, admin.id);
      await createPayoutNotifications(invoiceId, admin.id, 'full');
      console.log(`   [${created}/45] ${invNum} → paid (full, late)`);
    } else if (plan === 'paid_partial_default') {
      const recovery = 40 + Math.floor(Math.random() * 40); // 40-80% recovery
      await contract.distributePayoutWithLoss(invoiceId, admin.id, recovery);
      await createPayoutNotifications(invoiceId, admin.id, 'partial', recovery);
      console.log(`   [${created}/45] ${invNum} → paid (partial default, ${recovery}% recovery)`);
    }
  }

  console.log('\n✅ Demo seed complete!');
  console.log(`   ${statusPlan.length} invoices created`);
  console.log('   Run the app and check Marketplace, Transparency, and Admin panels.');
  process.exit(0);
}

// ─── HELPERS ────────────────────────────────────────────────────────────────

async function createPayoutNotifications(invoiceId, adminId, type, recoveryPct = null) {
  try {
    const invoice = await dbGet('SELECT invoice_number, msme_id FROM invoices WHERE id = ?', [invoiceId]);
    const investments = await new Promise((resolve, reject) => {
      db.all(
        `SELECT i.*, u.name, u.wallet_balance FROM investments i
         JOIN users u ON i.investor_id = u.id
         WHERE i.invoice_id = ? AND i.status = "matured"`,
        [invoiceId],
        (err, rows) => err ? reject(err) : resolve(rows)
      );
    });

    for (const inv of investments) {
      const payout = inv.actual_payout || 0;
      const promised = inv.amount + inv.expected_return;

      // Wallet transaction
      await createWalletTx(
        inv.investor_id,
        'credit',
        payout,
        inv.wallet_balance + payout,
        `Payout from Invoice ${invoice.invoice_number}${recoveryPct ? ` (${recoveryPct}% recovery)` : ''}`,
        'payout',
        invoiceId
      );

      // Notification
      const title = recoveryPct ? 'Partial Payout Received' : 'Payout Received';
      const msg = recoveryPct
        ? `₹${fmt(payout)} credited from Invoice ${invoice.invoice_number} (promised: ₹${fmt(promised)}, recovery: ${recoveryPct}%)`
        : `₹${fmt(payout)} credited from Invoice ${invoice.invoice_number}`;
      await createNotification(inv.investor_id, title, msg, 'success', 'payout', invoiceId);
    }

    // MSME notification
    await createNotification(
      invoice.msme_id,
      type === 'partial' ? 'Invoice Settled (Partial)' : 'Invoice Settled',
      `Invoice ${invoice.invoice_number} has been ${type === 'partial' ? 'partially settled' : 'paid in full'}.`,
      'info',
      'invoice',
      invoiceId
    );
  } catch (err) {
    console.error('   Notification helper error:', err.message);
  }
}

seed().catch(err => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});