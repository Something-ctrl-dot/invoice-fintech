import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

function getTrustBadgeColor(label) {
  if (label === 'Trusted Payer') return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  if (label === 'Building Trust') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-gray-100 text-gray-600 border-gray-200';
}

export default function Marketplace() {
  const [invoices, setInvoices] = useState([]);
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('yield');
  const [investModal, setInvestModal] = useState(null);
  const [investAmount, setInvestAmount] = useState('');
  const [processing, setProcessing] = useState(false);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchInvoices();
    fetchBuyers();
  }, []);

  const fetchInvoices = async () => {
    try {
      const res = await fetch(`${API_URL}/api/invoices/marketplace`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) setInvoices(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch marketplace error:', err);
      toast.error('Failed to load marketplace');
    } finally {
      setLoading(false);
    }
  };

  const fetchBuyers = async () => {
    try {
      const res = await fetch(`${API_URL}/api/buyers`);
      if (res.ok) {
        const data = await res.json();
        setBuyers(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Fetch buyers error:', err);
    }
  };

  const getBuyerTrustLabel = (buyerId) => {
    const buyer = buyers.find(b => b.id === buyerId);
    return buyer?.trust_label || 'New / Unproven';
  };

  const handleInvest = async (e) => {
    e.preventDefault();
    if (!investAmount || parseFloat(investAmount) < 1000) {
      toast.error('Minimum investment is ₹1,000');
      return;
    }
    setProcessing(true);
    try {
      const res = await fetch(`${API_URL}/api/investments`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          invoice_id: investModal.id,
          amount: parseFloat(investAmount)
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Investment successful!');
        setInvestModal(null);
        setInvestAmount('');
        fetchInvoices();
      } else {
        const msg = data.error || data.message || 'Investment failed';
        if (res.status === 409) {
          toast.error('You already own this invoice. Check your Portfolio.');
        } else if (msg.includes('INSUFFICIENT')) {
          toast.error('Insufficient wallet balance.');
        } else if (msg.includes('EXCEEDS')) {
          toast.error('Amount exceeds available invoice amount.');
        } else if (msg.includes('NOT_LIVE')) {
          toast.error('This invoice is not available for investment yet.');
        } else {
          toast.error(msg);
        }
      }
    } catch (err) {
      console.error('Invest error:', err);
      toast.error('Network error. Check console.');
    } finally {
      setProcessing(false);
    }
  };

  const filtered = (Array.isArray(invoices) ? invoices : [])
    .filter(inv => {
      if (filter === 'all') return inv.status === 'live' || inv.status === 'verified';
      return inv.category === filter;
    })
    .sort((a, b) => {
      if (sortBy === 'yield') return (b.yield_rate || 0) - (a.yield_rate || 0);
      if (sortBy === 'amount') return (b.available_amount || 0) - (a.available_amount || 0);
      if (sortBy === 'credit') return (b.credit_score || 0) - (a.credit_score || 0);
      return 0;
    });

  const stats = {
    total: invoices.reduce((s, i) => s + (i.available_amount || 0), 0),
    count: invoices.filter(i => i.status === 'live' || i.status === 'verified').length,
    avgYield: invoices.length ? (invoices.reduce((s, i) => s + (i.yield_rate || 0), 0) / invoices.length).toFixed(1) : 0
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

  const getRiskColor = (cat) => {
    if (cat === 'psu') return 'bg-emerald-100 text-emerald-800';
    if (cat === 'bluechip') return 'bg-blue-100 text-blue-800';
    return 'bg-amber-100 text-amber-800';
  };

  const daysLeft = (due) => {
    try {
      const d = Math.ceil((new Date(due) - new Date()) / (1000 * 60 * 60 * 24));
      return d > 0 ? `${d} days` : 'Overdue';
    } catch {
      return 'Invalid date';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-white">
        <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Marketplace</h1>
              <p className="text-gray-500 mt-1">Verified invoices ready for investment</p>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Available Pool</p>
                <p className="text-2xl font-bold text-gray-900">{fmt(stats.total)}</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Active Invoices</p>
                <p className="text-2xl font-bold text-gray-900">{stats.count}</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Avg Yield</p>
                <p className="text-2xl font-bold text-emerald-600">{stats.avgYield}%</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 mb-6">
        <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center bg-white p-4 rounded-xl border border-gray-200">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All Invoices' },
              { key: 'psu', label: 'PSU' },
              { key: 'bluechip', label: 'Blue Chip' },
              { key: 'private', label: 'Private' }
            ].map(f => (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                  filter === f.key ? 'bg-emerald-600 text-white' : 'bg-gray-50 text-gray-600 hover:bg-gray-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-gray-500">Sort by:</span>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm">
              <option value="yield">Highest Yield</option>
              <option value="amount">Largest Amount</option>
              <option value="credit">Credit Score</option>
            </select>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
            <h3 className="text-lg font-semibold text-gray-900">No invoices available</h3>
            <p className="text-gray-500 mt-1">Check back later for new listings</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map(inv => {
              const platformPct = inv.amount > 0 ? ((inv.platform_stake_amount || 0) / inv.amount * 100).toFixed(0) : 0;
              return (
                <div key={inv.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col">
                  <div className="bg-emerald-600 p-5 text-white">
                    <div className="flex justify-between items-start">
                      <div className="flex-1 min-w-0">
                        <p className="text-emerald-100 text-xs font-medium uppercase">Invoice #{inv.invoice_number}</p>
                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                          <h3 className="font-bold text-lg">{inv.buyer_name || 'Unknown Buyer'}</h3>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${getTrustBadgeColor(getBuyerTrustLabel(inv.buyer_id))}`}>
                            {getBuyerTrustLabel(inv.buyer_id)}
                          </span>
                        </div>
                        <div className="flex gap-2 mt-1 flex-wrap">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                            inv.recourse_type === 'recourse' ? 'bg-blue-200 text-blue-900 border-blue-300' : 'bg-emerald-200/50 text-emerald-100 border-emerald-300/50'
                          }`}>
                            {inv.recourse_type === 'recourse' ? 'RECOURSE' : 'NON-RECOURSE'}
                          </span>
                          {platformPct > 0 && (
                            <span className="inline-flex px-2 py-0.5 rounded-full text-xs font-medium border bg-purple-200 text-purple-900 border-purple-300">
                              Platform co-invests {platformPct}%
                            </span>
                          )}
                        </div>
                      </div>
                      <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${getRiskColor(inv.category)}`}>
                        {(inv.category || 'private').toUpperCase()}
                      </span>
                    </div>
                  </div>
                  <div className="p-5 flex-1 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div><p className="text-xs text-gray-400 uppercase">Face Value</p><p className="font-bold text-gray-900">{fmt(inv.amount)}</p></div>
                      <div><p className="text-xs text-gray-400 uppercase">Available</p><p className="font-bold text-emerald-600">{fmt(inv.available_amount)}</p></div>
                      <div><p className="text-xs text-gray-400 uppercase">Yield</p><p className="font-bold text-emerald-600">{inv.yield_rate || 10}%</p></div>
                      <div><p className="text-xs text-gray-400 uppercase">Due In</p><p className="font-bold text-gray-900">{daysLeft(inv.due_date)}</p></div>
                    </div>
                    <div className="h-px bg-gray-100" />
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-gray-500">Credit Score</span>
                      <div className="flex items-center gap-2">
                        <div className="w-24 h-2 bg-gray-100 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(inv.credit_score || 75, 100)}%` }} />
                        </div>
                        <span className="text-sm font-bold text-gray-900">{inv.credit_score || 75}</span>
                      </div>
                    </div>
                    <div className="flex gap-3 pt-2">
                      <Link to={`/analysis/${inv.buyer_id}`} className="flex-1 text-center text-sm py-2 px-4 border border-gray-300 rounded-lg hover:bg-gray-50 transition">View Analysis</Link>
                      <button onClick={() => { setInvestModal(inv); setInvestAmount(Math.min(10000, inv.available_amount || 10000).toString()); }} className="flex-1 text-sm py-2 px-4 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition">Invest Now</button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {investModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-1">Invest in Invoice</h2>
            <p className="text-gray-500 text-sm mb-6">Invoice #{investModal.invoice_number} — {investModal.buyer_name}</p>
            <div className="bg-gray-50 rounded-xl p-4 mb-6 space-y-2">
              <div className="flex justify-between text-sm"><span className="text-gray-500">Face Value</span><span className="font-semibold">{fmt(investModal.amount)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-gray-500">Available</span><span className="font-semibold text-emerald-600">{fmt(investModal.available_amount)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-gray-500">Yield Rate</span><span className="font-semibold text-emerald-600">{investModal.yield_rate || 10}%</span></div>
              {investModal.recourse_type === 'recourse' && (
                <div className="flex justify-between text-sm"><span className="text-gray-500">Type</span><span className="font-semibold text-blue-600">Recourse</span></div>
              )}
            </div>
            <form onSubmit={handleInvest} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Investment Amount (INR)</label>
                <input type="number" min="1000" max={investModal.available_amount} value={investAmount} onChange={(e) => setInvestAmount(e.target.value)} className="w-full border border-gray-300 rounded-lg px-3 py-2" placeholder="Enter amount" required />
                <p className="text-xs text-gray-500 mt-1">Min: 1,000 | Max: {fmt(investModal.available_amount)}</p>
              </div>
              <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                <div className="flex justify-between text-sm">
                  <span className="text-emerald-800 font-medium">Expected Return</span>
                  <span className="text-emerald-700 font-bold">{fmt(parseFloat(investAmount || 0) * (investModal.yield_rate || 10) / 100)}</span>
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setInvestModal(null)} className="flex-1 py-2 px-4 border border-gray-300 rounded-lg hover:bg-gray-50">Cancel</button>
                <button type="submit" disabled={processing} className="flex-1 py-2 px-4 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50">{processing ? 'Processing...' : 'Confirm Investment'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}