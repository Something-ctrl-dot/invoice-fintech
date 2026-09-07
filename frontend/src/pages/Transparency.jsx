import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import BlockchainAnchorBadge from '../components/BlockchainAnchorBadge';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5001';

function formatCurrency(amount) {
  if (amount === null || amount === undefined) return '₹—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(amount);
}

function formatDate(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatDateTime(ts) {
  if (!ts) return '—';
  const d = new Date(typeof ts === 'number' ? ts : ts);
  return d.toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function getLedgerBadgeColor(type) {
  if (type === 'PAYOUT_WITH_LOSS') return 'bg-rose-100 text-rose-800 border-rose-200';
  if (type === 'PAYOUT') return 'bg-emerald-100 text-emerald-800 border-emerald-200';
  if (type === 'INVESTMENT') return 'bg-blue-100 text-blue-800 border-blue-200';
  return 'bg-gray-100 text-gray-800 border-gray-200';
}

function StatCard({ label, value, subtext, color = 'slate' }) {
  const colorMap = {
    slate: 'bg-slate-50 border-slate-200 text-slate-900',
    emerald: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    blue: 'bg-blue-50 border-blue-200 text-blue-900',
    amber: 'bg-amber-50 border-amber-200 text-amber-900',
    rose: 'bg-rose-50 border-rose-200 text-rose-900',
    violet: 'bg-violet-50 border-violet-200 text-violet-900'
  };
  return (
    <div className={`rounded-xl border p-5 ${colorMap[color] || colorMap.slate}`}>
      <p className="text-sm font-medium opacity-70 uppercase tracking-wide">{label}</p>
      <p className="text-2xl font-bold mt-1">{value}</p>
      {subtext && <p className="text-xs mt-1 opacity-60">{subtext}</p>}
    </div>
  );
}

export default function Transparency() {
  const [stats, setStats] = useState(null);
  const [ledger, setLedger] = useState({ entries: [], pagination: {} });
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState({ stats: true, ledger: true, invoices: true });
  const [error, setError] = useState(null);
  const [ledgerPage, setLedgerPage] = useState(1);

  useEffect(() => {
    fetchStats();
    fetchLedger(1);
    fetchInvoices();
  }, []);

  useEffect(() => {
    fetchLedger(ledgerPage);
  }, [ledgerPage]);

  async function fetchStats() {
    try {
      const res = await fetch(`${API_URL}/api/public/stats`);
      if (!res.ok) throw new Error('Failed to load stats');
      const data = await res.json();
      setStats(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(prev => ({ ...prev, stats: false }));
    }
  }

  async function fetchLedger(page) {
    try {
      setLoading(prev => ({ ...prev, ledger: true }));
      const res = await fetch(`${API_URL}/api/public/ledger?page=${page}&limit=20`);
      if (!res.ok) throw new Error('Failed to load ledger');
      const data = await res.json();
      setLedger(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(prev => ({ ...prev, ledger: false }));
    }
  }

  async function fetchInvoices() {
    try {
      const res = await fetch(`${API_URL}/api/public/invoices`);
      if (!res.ok) throw new Error('Failed to load invoices');
      const data = await res.json();
      setInvoices(data);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(prev => ({ ...prev, invoices: false }));
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-6xl mx-auto px-4 py-8">
          <h1 className="text-3xl font-bold text-gray-900">Platform Transparency</h1>
          <p className="text-gray-500 mt-2">
            Real-time, read-only view of all platform activity. No login required.
          </p>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-8 space-y-10">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg p-4">
            <p className="font-medium">Something went wrong</p>
            <p className="text-sm">{error}</p>
            <button onClick={() => { setError(null); fetchStats(); fetchLedger(1); fetchInvoices(); }} className="mt-2 text-sm font-medium underline hover:no-underline">Retry</button>
          </div>
        )}

        <section>
          <h2 className="text-lg font-semibold text-gray-800 mb-4">Platform Overview</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <StatCard label="Invoices Funded" value={stats?.total_invoices_funded ?? '—'} subtext="All time" color="slate" />
            <StatCard label="Total Amount Funded" value={stats ? formatCurrency(stats.total_amount_funded) : '—'} subtext="Invoice face value" color="blue" />
            <StatCard label="Total Paid Out" value={stats ? formatCurrency(stats.total_paid_out) : '—'} subtext="Principal + returns" color="emerald" />
            <StatCard label="On-Time Payment Rate" value={stats?.on_time_payment_rate != null ? `${stats.on_time_payment_rate}%` : 'N/A'} subtext={stats?.on_time_payment_rate != null ? 'Paid on or before due date' : 'No paid invoices yet'} color="violet" />
            <StatCard label="Total Investors" value={stats?.total_investors ?? '—'} subtext="Distinct investors who have ever funded" color="amber" />
            <StatCard label="Total MSMEs" value={stats?.total_msme ?? '—'} subtext="Businesses raising capital" color="rose" />
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Blockchain Ledger</h2>
            <span className="text-sm text-gray-500">{ledger.pagination.total ?? 0} total transactions</span>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Type</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Amount</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">From → To</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Invoice</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Timestamp</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading.ledger ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Loading ledger...</td></tr>
                  ) : ledger.entries.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No ledger entries yet</td></tr>
                  ) : (
                    ledger.entries.map(entry => (
                      <tr key={entry.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getLedgerBadgeColor(entry.type)}`}>
                            {entry.type}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900">{entry.amount ? formatCurrency(entry.amount) : '—'}</td>
                        <td className="px-4 py-3 text-gray-600">
                          <span className="font-mono text-xs">{entry.from}</span>
                          <span className="mx-1 text-gray-400">→</span>
                          <span className="font-mono text-xs">{entry.to}</span>
                        </td>
                        <td className="px-4 py-3 text-gray-600">{entry.invoice_id ? `Invoice #${entry.invoice_id}` : '—'}</td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{formatDateTime(entry.timestamp)}</td>
                        <td className="px-4 py-3">
                          <BlockchainAnchorBadge txHash={entry.hash} blockchainAnchored={entry.blockchain_anchored === 1 || entry.blockchain_anchored === true} />
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {ledger.pagination.total_pages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 bg-gray-50">
                <button onClick={() => setLedgerPage(p => Math.max(1, p - 1))} disabled={ledgerPage === 1} className="px-3 py-1.5 text-sm font-medium rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40">Previous</button>
                <span className="text-sm text-gray-600">Page {ledgerPage} of {ledger.pagination.total_pages}</span>
                <button onClick={() => setLedgerPage(p => Math.min(ledger.pagination.total_pages, p + 1))} disabled={ledgerPage >= ledger.pagination.total_pages} className="px-3 py-1.5 text-sm font-medium rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 disabled:opacity-40">Next</button>
              </div>
            )}
          </div>
        </section>

        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-800">Funded Invoices</h2>
            <span className="text-sm text-gray-500">{invoices.length} invoice{invoices.length !== 1 ? 's' : ''}</span>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Invoice #</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Buyer</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Amount</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Status</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Due Date</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Paid On Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loading.invoices ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">Loading invoices...</td></tr>
                  ) : invoices.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-8 text-center text-gray-400">No funded invoices yet</td></tr>
                  ) : (
                    invoices.map(inv => (
                      <tr key={inv.id} className="hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-mono text-xs text-gray-700">{inv.invoice_number}</td>
                        <td className="px-4 py-3">
                          <Link to={`/buyers/${inv.buyer_id}`} className="text-blue-600 hover:text-blue-800 hover:underline font-medium">{inv.buyer_name}</Link>
                        </td>
                        <td className="px-4 py-3 text-gray-900">{formatCurrency(inv.amount)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${inv.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : inv.status === 'funded' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>{inv.status}</span>
                        </td>
                        <td className="px-4 py-3 text-gray-600">{formatDate(inv.due_date)}</td>
                        <td className="px-4 py-3">
                          {inv.status !== 'paid' ? <span className="text-gray-400 text-xs">Pending</span> :
                           inv.paid_on_time === 1 ? <span className="inline-flex items-center text-emerald-700 text-xs font-medium"><svg className="w-3.5 h-3.5 mr-1" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>Yes</span> :
                           inv.paid_on_time === 0 ? <span className="inline-flex items-center text-rose-700 text-xs font-medium"><svg className="w-3.5 h-3.5 mr-1" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>No</span> :
                           <span className="text-gray-400 text-xs">Unknown</span>}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <div className="text-center text-xs text-gray-400 pb-8">
          All figures derived directly from the platform blockchain ledger and database. No estimates.
        </div>
      </div>
    </div>
  );
}