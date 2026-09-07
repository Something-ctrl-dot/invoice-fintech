import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function Dashboard() {
  const [user, setUser] = useState(null);
  const [investments, setInvestments] = useState([]);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchDashboard();
  }, []);

  const fetchDashboard = async () => {
    try {
      const meRes = await fetch(`${API_URL}/api/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const meData = await meRes.json();
      if (meRes.ok) setUser(meData);

      if (meData?.role === 'investor') {
        const invRes = await fetch(`${API_URL}/api/investments/my`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (invRes.ok) {
          const data = await invRes.json();
          setInvestments(data.investments || []);
        }
      }

      if (meData?.role === 'msme') {
        const invRes = await fetch(`${API_URL}/api/invoices`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (invRes.ok) setInvoices(await invRes.json());
      }
    } catch {
      toast.error('Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <p className="text-gray-600 mb-4">Session expired. Please sign in again.</p>
          <Link to="/login" className="btn-primary">Sign In</Link>
        </div>
      </div>
    );
  }

  // INVESTOR DASHBOARD
  if (user.role === 'investor') {
    const stats = {
      wallet: user.wallet_balance || 0,
      invested: investments.reduce((s, i) => s + (i.amount || 0), 0),
      returns: investments.reduce((s, i) => s + (parseFloat(i.expected_return) || 0), 0),
      active: investments.filter(i => i.status === 'active').length
    };

    return (
      <div className="min-h-screen">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
          {/* Welcome */}
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">Welcome back, {user.name}</h1>
            <p className="text-gray-500 mt-1">Here's what's happening with your investments</p>
          </div>

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="stat-card">
              <p className="text-sm text-gray-500">Wallet Balance</p>
              <p className="text-2xl font-bold text-emerald-600">{fmt(stats.wallet)}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Total Invested</p>
              <p className="text-2xl font-bold text-gray-900">{fmt(stats.invested)}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Expected Returns</p>
              <p className="text-2xl font-bold text-emerald-600">{fmt(stats.returns)}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Active Deals</p>
              <p className="text-2xl font-bold text-blue-600">{stats.active}</p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="grid md:grid-cols-3 gap-4 mb-8">
            <Link to="/marketplace" className="card p-6 hover:border-emerald-300 transition group">
              <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-emerald-200 transition">
                <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Browse Marketplace</h3>
              <p className="text-sm text-gray-500">Discover verified invoices to invest in</p>
            </Link>

            <Link to="/portfolio" className="card p-6 hover:border-emerald-300 transition group">
              <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-blue-200 transition">
                <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0" />
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 mb-1">View Portfolio</h3>
              <p className="text-sm text-gray-500">Track your active investments</p>
            </Link>

            <Link to="/secondary-market" className="card p-6 hover:border-emerald-300 transition group">
              <div className="w-12 h-12 bg-amber-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-amber-200 transition">
                <svg className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Secondary Market</h3>
              <p className="text-sm text-gray-500">Buy or sell investments before maturity</p>
            </Link>
          </div>

          {/* Recent Investments */}
          <div className="card">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center">
              <h2 className="text-lg font-bold text-gray-900">Recent Investments</h2>
              <Link to="/portfolio" className="text-sm font-medium text-emerald-600 hover:text-emerald-700">
                View All
              </Link>
            </div>
            {investments.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-gray-500 mb-4">No investments yet</p>
                <Link to="/marketplace" className="btn-primary text-sm">Start Investing</Link>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {investments.slice(0, 5).map(inv => (
                  <div key={inv.id} className="p-4 flex items-center justify-between hover:bg-gray-50 transition">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
                        <span className="text-emerald-700 font-bold text-sm">#</span>
                      </div>
                      <div>
                        <p className="font-medium text-gray-900">{inv.buyer_name || `Invoice #${inv.invoice_number}`}</p>
                        <p className="text-sm text-gray-500">{inv.yield_rate || 10}% yield • Due {inv.due_date}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-gray-900">{fmt(inv.amount)}</p>
                      <p className="text-sm text-emerald-600">+{fmt(inv.expected_return)}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // MSME DASHBOARD
  if (user.role === 'msme') {
    const myInvoices = invoices.filter(i => i.msme_id === user.id);
    const stats = {
      total: myInvoices.reduce((s, i) => s + (i.amount || 0), 0),
      funded: myInvoices.filter(i => i.status === 'funded').length,
      pending: myInvoices.filter(i => i.status === 'pending').length,
      received: myInvoices.reduce((s, i) => s + ((i.amount || 0) - (i.available_amount || 0)), 0)
    };

    return (
      <div className="min-h-screen">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
          <div className="mb-8">
            <h1 className="text-3xl font-bold text-gray-900">Welcome back, {user.name}</h1>
            <p className="text-gray-500 mt-1">Manage your invoices and liquidity</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="stat-card">
              <p className="text-sm text-gray-500">Total Invoiced</p>
              <p className="text-2xl font-bold text-gray-900">{fmt(stats.total)}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Funds Received</p>
              <p className="text-2xl font-bold text-emerald-600">{fmt(stats.received)}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Funded</p>
              <p className="text-2xl font-bold text-blue-600">{stats.funded}</p>
            </div>
            <div className="stat-card">
              <p className="text-sm text-gray-500">Pending</p>
              <p className="text-2xl font-bold text-amber-600">{stats.pending}</p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4 mb-8">
            <Link to="/upload" className="card p-6 hover:border-emerald-300 transition group">
              <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-emerald-200 transition">
                <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V9.75m0 0l-3 3m3-3l3 3M6.75 19.5h10.5a2.25 2.25 0 002.25-2.25v-10.5a2.25 2.25 0 00-2.25-2.25H6.75a2.25 2.25 0 00-2.25 2.25v10.5a2.25 2.25 0 002.25 2.25z" />
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 mb-1">Upload Invoice</h3>
              <p className="text-sm text-gray-500">Convert receivables into instant cash</p>
            </Link>

            <Link to="/marketplace" className="card p-6 hover:border-emerald-300 transition group">
              <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-blue-200 transition">
                <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 3h1.386c.51 0 .955.343 1.087.835l.383 1.437M7.5 14.25a3 3 0 00-3 3h15.75m-12.75-3h11.218c1.121-2.3 2.1-4.684 2.924-7.138a60.114 60.114 0 00-16.536-1.84M7.5 14.25L5.106 5.272M6 20.25a.75.75 0 11-1.5 0 .75.75 0 011.5 0zm12.75 0a.75.75 0 11-1.5 0 .75.75 0 011.5 0z" />
                </svg>
              </div>
              <h3 className="font-bold text-gray-900 mb-1">View Marketplace</h3>
              <p className="text-sm text-gray-500">See how your invoices are performing</p>
            </Link>
          </div>

          <div className="card">
            <div className="p-6 border-b border-gray-100">
              <h2 className="text-lg font-bold text-gray-900">Your Invoices</h2>
            </div>
            {myInvoices.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-gray-500 mb-4">No invoices uploaded yet</p>
                <Link to="/upload" className="btn-primary text-sm">Upload First Invoice</Link>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {myInvoices.slice(0, 5).map(inv => (
                  <div key={inv.id} className="p-4 flex items-center justify-between hover:bg-gray-50 transition">
                    <div>
                      <p className="font-medium text-gray-900">Invoice #{inv.invoice_number}</p>
                      <p className="text-sm text-gray-500">{fmt(inv.amount)} • Due {inv.due_date}</p>
                    </div>
                    <span className={`badge border ${
                      inv.status === 'funded' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                      inv.status === 'live' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                      'bg-amber-100 text-amber-800 border-amber-200'
                    }`}>
                      {inv.status?.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ADMIN DASHBOARD
  return (
    <div className="min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900">Admin Dashboard</h1>
          <p className="text-gray-500 mt-1">Platform overview and management</p>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mb-8">
          <Link to="/admin" className="card p-6 hover:border-emerald-300 transition group">
            <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-emerald-200 transition">
              <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="font-bold text-gray-900 mb-1">Verify Invoices</h3>
            <p className="text-sm text-gray-500">Review and approve pending invoices</p>
          </Link>

          <Link to="/admin" className="card p-6 hover:border-emerald-300 transition group">
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-blue-200 transition">
              <svg className="w-6 h-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z" />
              </svg>
            </div>
            <h3 className="font-bold text-gray-900 mb-1">Manage Users</h3>
            <p className="text-sm text-gray-500">View and oversee platform users</p>
          </Link>

          <Link to="/admin" className="card p-6 hover:border-emerald-300 transition group">
            <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center mb-4 group-hover:bg-purple-200 transition">
              <svg className="w-6 h-6 text-purple-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
              </svg>
            </div>
            <h3 className="font-bold text-gray-900 mb-1">Blockchain Ledger</h3>
            <p className="text-sm text-gray-500">View immutable transaction records</p>
          </Link>
        </div>

        <div className="card p-8 text-center">
          <div className="w-16 h-16 bg-emerald-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <svg className="w-8 h-8 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
            </svg>
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-2">Platform Active</h3>
          <p className="text-gray-500 mb-6">All systems operational. Use the Admin Panel for detailed management.</p>
          <Link to="/admin" className="btn-primary">Open Admin Panel</Link>
        </div>
      </div>
    </div>
  );
}