import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function SecondaryMarket() {
  const [listings, setListings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [sortBy, setSortBy] = useState('discount');
  const [buyModal, setBuyModal] = useState(null);
  const [processing, setProcessing] = useState(false);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchListings();
  }, []);

  const fetchListings = async () => {
    try {
      const res = await fetch(`${API_URL}/api/secondary-market`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) setListings(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch secondary market error:', err);
      toast.error('Failed to load secondary market');
    } finally {
      setLoading(false);
    }
  };

  const handleBuy = async () => {
    if (!buyModal) return;
    setProcessing(true);
    try {
      const res = await fetch(`${API_URL}/api/secondary-market/${buyModal.id}/buy`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Purchase successful!');
        setBuyModal(null);
        fetchListings();
      } else {
        toast.error(data.error || data.message || 'Purchase failed');
      }
    } catch (err) {
      console.error('Buy error:', err);
      toast.error('Network error. Check console.');
    } finally {
      setProcessing(false);
    }
  };

  const filtered = (Array.isArray(listings) ? listings : [])
    .filter(l => {
      if (filter === 'all') return true;
      return l.category === filter;
    })
    .sort((a, b) => {
      if (sortBy === 'discount') return (a.discount_rate || 0) - (b.discount_rate || 0);
      if (sortBy === 'price') return (a.asking_price || 0) - (b.asking_price || 0);
      if (sortBy === 'yield') return (b.yield_rate || 0) - (a.yield_rate || 0);
      if (sortBy === 'credit') return (b.credit_score || 0) - (a.credit_score || 0);
      return 0;
    });

  const stats = {
    total: listings.reduce((s, l) => s + (l.sale_amount || 0), 0),
    count: listings.length,
    avgDiscount: listings.length ? (listings.reduce((s, l) => s + (l.discount_rate || 0), 0) / listings.length).toFixed(1) : 0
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
      {/* Header */}
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Secondary Market</h1>
              <p className="text-gray-500 mt-1">Buy discounted investments from other investors before maturity</p>
            </div>
            <div className="flex flex-wrap gap-4">
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Total Listed</p>
                <p className="text-2xl font-bold text-gray-900">{fmt(stats.total)}</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Active Listings</p>
                <p className="text-2xl font-bold text-gray-900">{stats.count}</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-200 p-4 min-w-[160px]">
                <p className="text-sm text-gray-500">Avg Discount</p>
                <p className="text-2xl font-bold text-emerald-600">{stats.avgDiscount}%</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mb-6">
        <div className="flex flex-col sm:flex-row gap-4 justify-between items-start sm:items-center bg-white p-4 rounded-xl border border-gray-200">
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All Listings' },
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
              <option value="discount">Lowest Discount</option>
              <option value="price">Lowest Price</option>
              <option value="yield">Highest Yield</option>
              <option value="credit">Credit Score</option>
            </select>
          </div>
        </div>
      </div>

      {/* Listings Grid */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        {filtered.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-200 p-16 text-center">
            <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-900">No active listings</h3>
            <p className="text-gray-500 mt-1 mb-6">Investors haven't listed anything yet. Check back later or list your own investments.</p>
            <Link to="/portfolio" className="btn-primary">Go to Portfolio</Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map(l => (
              <div key={l.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col">
                <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-5 text-white">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-emerald-100 text-xs font-medium uppercase">Invoice #{l.invoice_number}</p>
                      <h3 className="font-bold text-lg mt-0.5">{l.buyer_name || 'Unknown Buyer'}</h3>
                    </div>
                    <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${getRiskColor(l.category)}`}>
                      {(l.category || 'private').toUpperCase()}
                    </span>
                  </div>
                </div>
                <div className="p-5 flex-1 space-y-4">
                  {/* Discount badge */}
                  <div className="flex items-center gap-2">
                    <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-2.5 py-1 rounded-full">
                      {l.discount_rate?.toFixed(1)}% OFF
                    </span>
                    <span className="text-xs text-gray-500">from face value</span>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-gray-400 uppercase">Face Value</p>
                      <p className="font-bold text-gray-900">{fmt(l.sale_amount)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase">Your Price</p>
                      <p className="font-bold text-emerald-600">{fmt(l.asking_price)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase">Yield</p>
                      <p className="font-bold text-gray-900">{l.yield_rate || 10}%</p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-400 uppercase">Due In</p>
                      <p className="font-bold text-gray-900">{daysLeft(l.due_date)}</p>
                    </div>
                  </div>

                  <div className="h-px bg-gray-100" />

                  <div className="flex justify-between items-center">
                    <span className="text-sm text-gray-500">Credit Score</span>
                    <div className="flex items-center gap-2">
                      <div className="w-24 h-2 bg-gray-100 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(l.credit_score || 75, 100)}%` }} />
                      </div>
                      <span className="text-sm font-bold text-gray-900">{l.credit_score || 75}</span>
                    </div>
                  </div>

                  <div className="flex justify-between items-center text-sm">
                    <span className="text-gray-500">Seller</span>
                    <span className="text-gray-700 font-medium">{l.seller_name || 'Anonymous'}</span>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <Link to={`/analysis/${l.buyer_id}`} className="flex-1 text-center text-sm py-2 px-4 border border-gray-300 rounded-lg hover:bg-gray-50 transition">
                      View Analysis
                    </Link>
                    <button 
                      onClick={() => setBuyModal(l)} 
                      className="flex-1 text-sm py-2 px-4 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition"
                    >
                      Buy Now
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Buy Confirmation Modal */}
      {buyModal && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
            <h2 className="text-xl font-bold text-gray-900 mb-1">Confirm Purchase</h2>
            <p className="text-gray-500 text-sm mb-6">Invoice #{buyModal.invoice_number} — {buyModal.buyer_name}</p>

            <div className="bg-gray-50 rounded-xl p-4 mb-6 space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Face Value</span>
                <span className="font-semibold">{fmt(buyModal.sale_amount)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Discount</span>
                <span className="font-semibold text-emerald-600">{buyModal.discount_rate?.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">You Pay</span>
                <span className="font-semibold text-emerald-600">{fmt(buyModal.asking_price)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Yield at Maturity</span>
                <span className="font-semibold">{buyModal.yield_rate || 10}%</span>
              </div>
              <div className="h-px bg-gray-200 my-2" />
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Your Profit</span>
                <span className="font-bold text-emerald-600">
                  {fmt((buyModal.sale_amount || 0) * ((buyModal.yield_rate || 10) / 100) + (buyModal.sale_amount - buyModal.asking_price))}
                </span>
              </div>
            </div>

            <div className="flex gap-3">
              <button 
                type="button" 
                onClick={() => setBuyModal(null)} 
                className="flex-1 py-2 px-4 border border-gray-300 rounded-lg hover:bg-gray-50 font-medium"
              >
                Cancel
              </button>
              <button 
                onClick={handleBuy} 
                disabled={processing} 
                className="flex-1 py-2 px-4 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 font-medium"
              >
                {processing ? 'Processing...' : 'Confirm Purchase'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}