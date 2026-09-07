import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import {
  PieChart, Pie, Cell, ResponsiveContainer,
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  LineChart, Line, AreaChart, Area
} from 'recharts';
import SellInvestmentModal from '../components/SellInvestmentModal';

const API_URL = 'http://localhost:5001';
const COLORS = ['#059669', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function Portfolio() {
  const [investments, setInvestments] = useState([]);
  const [charts, setCharts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [selectedInvestment, setSelectedInvestment] = useState(null);
  const [filter, setFilter] = useState('all');
  const [cancelling, setCancelling] = useState(false);
  const token = localStorage.getItem('token');

  const fetchData = async () => {
    try {
      const [invRes, chartRes] = await Promise.all([
        fetch(`${API_URL}/api/investments`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/investments/portfolio-charts`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);
      if (invRes.ok) setInvestments(await invRes.json());
      if (chartRes.ok) setCharts(await chartRes.json());
    } catch {
      toast.error('Failed to load portfolio');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  // NEW: Cancel a secondary listing
  const handleCancelListing = async (listingId) => {
    if (!listingId) return;
    if (!window.confirm('Cancel this listing? It will return to Active status.')) return;

    setCancelling(true);
    try {
      const res = await fetch(`${API_URL}/api/secondary-market/${listingId}/cancel`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Listing cancelled successfully');
        fetchData();
      } else {
        toast.error(data.error || 'Failed to cancel');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setCancelling(false);
    }
  };

  const openSellModal = (inv) => { setSelectedInvestment(inv); setSellModalOpen(true); };
  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);
  const fmtK = (n) => n >= 100000 ? `₹${(n/100000).toFixed(1)}L` : `₹${(n/1000).toFixed(0)}K`;

  const costBasis = (inv) => inv.purchase_price || inv.amount || 0;
  const totalReturn = (inv) => (inv.amount || 0) + (parseFloat(inv.expected_return) || 0);
  const netProfit = (inv) => totalReturn(inv) - costBasis(inv);

  const stats = {
    total: investments.reduce((s, i) => s + costBasis(i), 0),
    returns: investments.reduce((s, i) => s + netProfit(i), 0),
    active: investments.filter(i => i.status === 'active').length,
    listed: investments.filter(i => i.status === 'listed').length
  };

  const filtered = investments.filter(inv => filter === 'all' ? true : inv.status === filter);

  const getStatusBadge = (status) => {
    const styles = {
      active: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      listed: 'bg-amber-100 text-amber-800 border-amber-200',
      sold: 'bg-blue-100 text-blue-800 border-blue-200',
      matured: 'bg-gray-100 text-gray-800 border-gray-200',
      defaulted: 'bg-red-100 text-red-800 border-red-200'
    };
    return styles[status] || styles.active;
  };

  const daysLeft = (due) => {
    const d = Math.ceil((new Date(due) - new Date()) / (1000 * 60 * 60 * 24));
    return d > 0 ? `${d} days remaining` : 'Matured';
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full" />
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">My Portfolio</h1>
              <p className="text-gray-500 mt-1">Track, analyze, and manage your investments</p>
            </div>
            <Link to="/marketplace" className="btn-primary text-sm">Browse Marketplace</Link>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="stat-card">
            <p className="text-sm text-gray-500">Total Invested</p>
            <p className="text-2xl font-bold text-gray-900">{fmt(stats.total)}</p>
          </div>
          <div className="stat-card">
            <p className="text-sm text-gray-500">Expected Returns</p>
            <p className="text-2xl font-bold text-emerald-600">{fmt(stats.returns)}</p>
          </div>
          <div className="stat-card">
            <p className="text-sm text-gray-500">Active Deals</p>
            <p className="text-2xl font-bold text-blue-600">{stats.active}</p>
          </div>
          <div className="stat-card">
            <p className="text-sm text-gray-500">Listed for Sale</p>
            <p className="text-2xl font-bold text-amber-600">{stats.listed}</p>
          </div>
        </div>

        {/* Charts Section */}
        {charts && charts.dealCount > 0 && (
          <div className="mb-8 space-y-6">
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="card p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-1">Sector Allocation</h3>
                <p className="text-sm text-gray-500 mb-4">Investment distribution by industry</p>
                <ResponsiveContainer width="100%" height={260}>
                  <PieChart>
                    <Pie data={charts.sectorData} cx="50%" cy="50%" innerRadius={60} outerRadius={90} paddingAngle={4} dataKey="value">
                      {charts.sectorData.map((_, i) => (
                        <Cell key={i} fill={COLORS[i % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(v) => fmt(v)} />
                    <Legend verticalAlign="bottom" height={36} iconType="circle" />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="card p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-1">Yield Distribution</h3>
                <p className="text-sm text-gray-500 mb-4">Capital deployed by yield range</p>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={charts.yieldData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis dataKey="range" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => fmtK(v)} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => fmt(v)} />
                    <Bar dataKey="amount" fill="#059669" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="card p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-1">Return Projection</h3>
                <p className="text-sm text-gray-500 mb-4">Estimated monthly returns (next 6 months)</p>
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={charts.monthlyReturns}>
                    <defs>
                      <linearGradient id="colorRet" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#059669" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                    <YAxis tickFormatter={(v) => fmtK(v)} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => fmt(v)} />
                    <Area type="monotone" dataKey="returns" stroke="#059669" strokeWidth={2.5} fill="url(#colorRet)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="card p-6">
                <h3 className="text-lg font-bold text-gray-900 mb-1">Recent Deals</h3>
                <p className="text-sm text-gray-500 mb-4">Investment amount vs expected return</p>
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={charts.timeline}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} interval={0} angle={-15} textAnchor="end" height={50} />
                    <YAxis yAxisId="left" tickFormatter={(v) => fmtK(v)} tick={{ fontSize: 12 }} />
                    <YAxis yAxisId="right" orientation="right" tickFormatter={(v) => fmtK(v)} tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => fmt(v)} />
                    <Legend />
                    <Bar yAxisId="left" dataKey="amount" name="Invested" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    <Bar yAxisId="right" dataKey="return" name="Return" fill="#059669" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        )}

        {/* Filters */}
        <div className="flex gap-2 mb-6">
          {[
            { key: 'all', label: 'All Investments' },
            { key: 'active', label: 'Active' },
            { key: 'listed', label: 'Listed' },
            { key: 'sold', label: 'Sold' }
          ].map(f => (
            <button
              key={f.key}
              onClick={() => setFilter(f.key)}
              className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                filter === f.key
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        {/* Investment Cards */}
        {filtered.length === 0 ? (
          <div className="card p-16 text-center">
            <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">No investments yet</h3>
            <p className="text-gray-500 mt-1 mb-6">Start building your portfolio by investing in verified invoices</p>
            <Link to="/marketplace" className="btn-primary">Explore Marketplace</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((inv) => (
              <div key={inv.id} className="card flex flex-col">
                <div className="card-header">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-emerald-100 text-xs font-medium uppercase tracking-wider">Invoice</p>
                      <p className="text-white font-bold text-lg mt-0.5">{inv.invoice_number || `INV-${inv.id}`}</p>
                    </div>
                    <span className={`badge border ${getStatusBadge(inv.status)} bg-white/90`}>
                      {(inv.status || 'ACTIVE').toUpperCase()}
                    </span>
                  </div>
                </div>

                <div className="p-5 flex-1 space-y-4">
                  <div>
                    <p className="text-xs text-gray-400 uppercase tracking-wider">Buyer</p>
                    <p className="font-semibold text-gray-900">{inv.buyer_name || 'Unknown'}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wider">
                        {inv.purchase_price && inv.purchase_price !== inv.amount ? 'Your Cost' : 'Invested'}
                      </p>
                      <p className="font-bold text-gray-900">{fmt(costBasis(inv))}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wider">Expected Profit</p>
                      <p className="font-bold text-emerald-600">{fmt(netProfit(inv))}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wider">Yield</p>
                      <p className="font-bold text-gray-900">{inv.yield_rate || 10}%</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase tracking-wider">Due</p>
                      <p className="font-bold text-gray-900">{daysLeft(inv.due_date)}</p>
                    </div>
                  </div>

                  {inv.purchase_price && inv.purchase_price !== inv.amount && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-2 text-xs text-blue-700">
                      Secondary purchase • Face value {fmt(inv.amount)} • Total return {fmt(totalReturn(inv))}
                    </div>
                  )}

                  <div className="h-px bg-gray-100" />

                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500">Purchased</span>
                    <span className="text-gray-700">
                      {inv.purchase_date ? new Date(inv.purchase_date).toLocaleDateString() : 'N/A'}
                    </span>
                  </div>

                  {inv.status === 'active' && (
                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={() => openSellModal(inv)}
                        className="flex-1 btn-secondary text-sm py-2 flex items-center justify-center gap-2"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
                        </svg>
                        Sell Now
                      </button>
                      <button
                        onClick={async () => {
                          const discount = prompt('Auto-sell discount rate (%):', '5');
                          const days = prompt('Min days to hold before selling:', '7');
                          if (!discount || !days) return;
                          const res = await fetch(`${API_URL}/api/auto-invest-rules/sell-rules`, {
                            method: 'POST',
                            headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
                            body: JSON.stringify({ investment_id: inv.id, target_discount_rate: parseFloat(discount), min_days_held: parseInt(days) })
                          });
                          if (res.ok) {
                            toast.success('Auto-sell rule set');
                          } else {
                            toast.error('Failed to set rule');
                          }
                        }}
                        className="flex-1 bg-amber-50 border border-amber-200 text-amber-700 hover:bg-amber-100 font-medium py-2 rounded-xl text-sm transition"
                      >
                        Auto-Sell
                      </button>
                    </div>
                  )}

                  {/* NEW: Cancel button for listed investments */}
                  {inv.status === 'listed' && (
                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={() => handleCancelListing(inv.listing_id)}
                        disabled={cancelling || !inv.listing_id}
                        className="w-full bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 font-medium py-2 rounded-xl text-sm transition disabled:opacity-50"
                      >
                        {cancelling ? 'Cancelling...' : 'Cancel Listing'}
                      </button>
                    </div>
                  )}

                  {inv.status === 'sold' && (
                    <div className="w-full bg-blue-50 text-blue-800 font-medium py-2.5 rounded-xl text-center text-sm border border-blue-200">
                      Sold on Secondary Market
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {sellModalOpen && selectedInvestment && (
        <SellInvestmentModal
          investment={selectedInvestment}
          onClose={() => setSellModalOpen(false)}
          onSuccess={fetchData}
        />
      )}
    </div>
  );
}