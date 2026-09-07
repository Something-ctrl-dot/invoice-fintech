import { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import PDFViewer from '../components/PDFViewer';

const API_URL = 'http://localhost:5001';

export default function Admin() {
  const [tab, setTab] = useState('invoices');
  const [invoices, setInvoices] = useState([]);
  const [users, setUsers] = useState([]);
  const [ledger, setLedger] = useState([]);
  const [loading, setLoading] = useState(true);
  const [viewDocId, setViewDocId] = useState(null);
  const [processing, setProcessing] = useState({});
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const [invRes, userRes, ledRes] = await Promise.all([
        fetch(`${API_URL}/api/invoices`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/admin/users`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/admin/ledger`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);

      if (invRes.ok) setInvoices(await invRes.json());
      if (userRes.ok) setUsers(await userRes.json());
      if (ledRes.ok) setLedger(await ledRes.json());
    } catch {
      toast.error('Failed to load admin data');
    } finally {
      setLoading(false);
    }
  };

  const setProcessingId = (id, val) => {
    setProcessing(prev => ({ ...prev, [id]: val }));
  };

  const verifyInvoice = async (id, riskFlag) => {
    const body = { 
      verification_notes: 'Verified by admin for platform listing and investor review' 
    };

    if (riskFlag === 'high') {
      const override = prompt('This is HIGH RISK. Type ACKNOWLEDGED to proceed:');
      if (override !== 'ACKNOWLEDGED') {
        toast.error('High risk override required');
        return;
      }
      body.risk_override = override;
    }

    setProcessingId(id, 'verify');
    try {
      const res = await fetch(`${API_URL}/api/invoices/${id}/verify`, {
        method: 'PATCH',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Invoice verified!`);
        fetchData();
      } else {
        toast.error(data.error || 'Verification failed');
      }
    } catch {
      toast.error('Network error');
    }
    setProcessingId(id, null);
  };

  const listLive = async (id) => {
    setProcessingId(id, 'list');
    try {
      const res = await fetch(`${API_URL}/api/invoices/${id}/live`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success('Invoice is now live on marketplace');
        fetchData();
      } else {
        const data = await res.json().catch(() => ({}));
        toast.error(data.error || 'Failed to list invoice');
      }
    } catch {
      toast.error('Network error');
    }
    setProcessingId(id, null);
  };

  const simulatePayment = async (id) => {
    if (!confirm('This will simulate buyer payment and credit all investors. Continue?')) return;

    setProcessingId(id, 'pay');
    try {
      const res = await fetch(`${API_URL}/api/admin/simulate-payment`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ invoice_id: id })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(data.message || 'Payment simulated! Investors have been credited.');
        fetchData();
      } else {
        toast.error(data.error || 'Payment simulation failed');
      }
    } catch {
      toast.error('Network error');
    }
    setProcessingId(id, null);
  };

  // NEW: Simulate partial/default payment
  const simulateDefault = async (id) => {
    const recovery = prompt('Enter recovery percentage (0-100):\n\n100 = full payout (same as Simulate Payment)\n70 = buyer only paid 70% of what they owed\n0 = total default');
    if (recovery === null) return;

    const rp = parseFloat(recovery);
    if (isNaN(rp) || rp < 0 || rp > 100) {
      toast.error('Please enter a number between 0 and 100');
      return;
    }

    if (!confirm(`Simulate default with ${rp}% recovery?\n\nPlatform stake will absorb loss first. Real investors get pro-rata if platform is wiped out.`)) return;

    setProcessingId(id, 'default');
    try {
      const res = await fetch(`${API_URL}/api/admin/simulate-default`, {
        method: 'POST',
        headers: { 
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ invoice_id: id, recovery_percentage: rp })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(
          <div>
            <p className="font-semibold">Default simulated!</p>
            <p className="text-sm">Recovery: {rp}% | Paid: ₹{data.totalPayout?.toLocaleString?.('en-IN') || data.totalPayout} / ₹{data.totalOwed?.toLocaleString?.('en-IN') || data.totalOwed}</p>
          </div>
        );
        fetchData();
      } else {
        toast.error(data.error || 'Default simulation failed');
      }
    } catch {
      toast.error('Network error');
    }
    setProcessingId(id, null);
  };

  const getStatusBadge = (status) => {
    const styles = {
      pending: 'bg-amber-100 text-amber-800 border-amber-200',
      verified: 'bg-blue-100 text-blue-800 border-blue-200',
      live: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      funded: 'bg-purple-100 text-purple-800 border-purple-200',
      paid: 'bg-gray-100 text-gray-800 border-gray-200'
    };
    return styles[status] || styles.pending;
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

  const stats = {
    totalInvoices: invoices.length,
    pending: invoices.filter(i => i.status === 'pending').length,
    live: invoices.filter(i => i.status === 'live').length,
    funded: invoices.filter(i => i.status === 'funded').length,
    totalValue: invoices.reduce((s, i) => s + (i.amount || 0), 0),
    totalInvested: invoices.reduce((s, i) => s + ((i.amount || 0) - (i.available_amount || 0)), 0),
    users: users.length,
    investors: users.filter(u => u.role === 'investor').length,
    msme: users.filter(u => u.role === 'msme').length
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
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <h1 className="text-3xl font-bold text-gray-900">Admin Panel</h1>
          <p className="text-gray-500 mt-1">Platform oversight with fraud protection</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Total Invoices</p>
            <p className="text-2xl font-bold text-gray-900">{stats.totalInvoices}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Pending Review</p>
            <p className="text-2xl font-bold text-amber-600">{stats.pending}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Live/Funded</p>
            <p className="text-2xl font-bold text-emerald-600">{stats.live + stats.funded}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Total Volume</p>
            <p className="text-2xl font-bold text-gray-900">{fmt(stats.totalValue)}</p>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Capital Deployed</p>
            <p className="text-2xl font-bold text-emerald-600">{fmt(stats.totalInvested)}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Total Users</p>
            <p className="text-2xl font-bold text-gray-900">{stats.users}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">Investors</p>
            <p className="text-2xl font-bold text-blue-600">{stats.investors}</p>
          </div>
          <div className="bg-white rounded-xl border border-gray-200 p-4">
            <p className="text-sm text-gray-500">MSMEs</p>
            <p className="text-2xl font-bold text-purple-600">{stats.msme}</p>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
          <div className="flex border-b border-gray-200">
            {[
              { key: 'invoices', label: 'Invoices' },
              { key: 'users', label: 'Users' },
              { key: 'ledger', label: 'Blockchain Ledger' }
            ].map(t => (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`px-6 py-4 text-sm font-medium border-b-2 transition ${
                  tab === t.key
                    ? 'border-emerald-600 text-emerald-700 bg-emerald-50/50'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:bg-gray-50'
                }`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-6">
            {tab === 'invoices' && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-500 uppercase bg-gray-50 rounded-lg">
                    <tr>
                      <th className="px-4 py-3 rounded-l-lg">Invoice #</th>
                      <th className="px-4 py-3">Buyer</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Available</th>
                      <th className="px-4 py-3">Yield</th>
                      <th className="px-4 py-3">Due Date</th>
                      <th className="px-4 py-3">Risk</th>
                      <th className="px-4 py-3">Recourse</th>
                      <th className="px-4 py-3">Buyer Confirm</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 rounded-r-lg text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {invoices.length === 0 ? (
                      <tr><td colSpan="11" className="px-4 py-12 text-center text-gray-500">No invoices found</td></tr>
                    ) : (
                      invoices.map(inv => (
                        <tr key={inv.id} className="hover:bg-gray-50 transition">
                          <td className="px-4 py-3 font-medium text-gray-900">{inv.invoice_number}</td>
                          <td className="px-4 py-3 text-gray-600">{inv.buyer_name || `Buyer #${inv.buyer_id}`}</td>
                          <td className="px-4 py-3 font-medium text-gray-900">{fmt(inv.amount)}</td>
                          <td className="px-4 py-3 text-emerald-600 font-medium">{fmt(inv.available_amount)}</td>
                          <td className="px-4 py-3 font-medium text-gray-900">{inv.yield_rate || 10}%</td>
                          <td className="px-4 py-3 text-gray-600">{inv.due_date}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                              inv.risk_flag === 'high' ? 'bg-red-100 text-red-800 border-red-200' :
                              inv.risk_flag === 'medium' ? 'bg-amber-100 text-amber-800 border-amber-200' :
                              'bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}>{(inv.risk_flag || 'low').toUpperCase()}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                              inv.recourse_type === 'recourse' 
                                ? 'bg-blue-100 text-blue-800 border-blue-200' 
                                : 'bg-gray-100 text-gray-600 border-gray-200'
                            }`}>
                              {inv.recourse_type === 'recourse' ? 'RECOURSE' : 'NON-RECOURSE'}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                              inv.buyer_confirmation_status === 'confirmed' 
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200' 
                                : 'bg-amber-100 text-amber-800 border-amber-200'
                            }`}>{inv.buyer_confirmation_status === 'confirmed' ? '✓ CONFIRMED' : '⏳ PENDING'}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${getStatusBadge(inv.status)}`}>
                              {inv.status?.toUpperCase()}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-2 flex-wrap">
                              <button onClick={() => setViewDocId(inv.id)}
                                className="text-xs font-medium bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg hover:bg-gray-200 transition">View Doc</button>
                              {inv.status === 'pending' && (
                                <button onClick={() => verifyInvoice(inv.id, inv.risk_flag)}
                                  disabled={processing[inv.id] === 'verify'}
                                  className="text-xs font-medium bg-emerald-600 text-white px-3 py-1.5 rounded-lg hover:bg-emerald-700 transition disabled:opacity-50">
                                  {processing[inv.id] === 'verify' ? 'Verifying...' : 'Verify'}
                                </button>
                              )}
                              {inv.status === 'verified' && (
                                <button onClick={() => listLive(inv.id)}
                                  disabled={processing[inv.id] === 'list'}
                                  className="text-xs font-medium bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 transition disabled:opacity-50">
                                  {processing[inv.id] === 'list' ? 'Listing...' : 'List Live'}
                                </button>
                              )}
                              {(inv.status === 'live' || inv.status === 'funded') && (
                                <>
                                  <button onClick={() => simulatePayment(inv.id)}
                                    disabled={processing[inv.id] === 'pay'}
                                    className="text-xs font-medium bg-purple-600 text-white px-3 py-1.5 rounded-lg hover:bg-purple-700 transition disabled:opacity-50">
                                    {processing[inv.id] === 'pay' ? 'Paying...' : 'Simulate Payment'}
                                  </button>
                                  <button onClick={() => simulateDefault(inv.id)}
                                    disabled={processing[inv.id] === 'default'}
                                    className="text-xs font-medium bg-rose-600 text-white px-3 py-1.5 rounded-lg hover:bg-rose-700 transition disabled:opacity-50">
                                    {processing[inv.id] === 'default' ? 'Simulating...' : 'Simulate Default'}
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'users' && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-500 uppercase bg-gray-50 rounded-lg">
                    <tr>
                      <th className="px-4 py-3 rounded-l-lg">Name</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Wallet</th>
                      <th className="px-4 py-3 rounded-r-lg">Joined</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {users.length === 0 ? (
                      <tr><td colSpan="5" className="px-4 py-12 text-center text-gray-500">No users found</td></tr>
                    ) : (
                      users.map(u => (
                        <tr key={u.id} className="hover:bg-gray-50 transition">
                          <td className="px-4 py-3 font-medium text-gray-900">{u.name}</td>
                          <td className="px-4 py-3 text-gray-600">{u.email}</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                              u.role === 'admin' ? 'bg-purple-100 text-purple-800 border-purple-200' :
                              u.role === 'investor' ? 'bg-blue-100 text-blue-800 border-blue-200' :
                              u.role === 'platform' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                              'bg-amber-100 text-amber-800 border-amber-200'
                            }`}>{u.role?.toUpperCase()}</span>
                          </td>
                          <td className="px-4 py-3 font-medium text-gray-900">{fmt(u.wallet_balance)}</td>
                          <td className="px-4 py-3 text-gray-600">{u.created_at ? new Date(u.created_at).toLocaleDateString() : '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}

            {tab === 'ledger' && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs text-gray-500 uppercase bg-gray-50 rounded-lg">
                    <tr>
                      <th className="px-4 py-3 rounded-l-lg">Hash</th>
                      <th className="px-4 py-3">Type</th>
                      <th className="px-4 py-3">Invoice</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3 rounded-r-lg">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {ledger.length === 0 ? (
                      <tr><td colSpan="5" className="px-4 py-12 text-center text-gray-500">No ledger entries</td></tr>
                    ) : (
                      ledger.slice().reverse().map((entry, i) => (
                        <tr key={i} className="hover:bg-gray-50 transition">
                          <td className="px-4 py-3 font-mono text-xs text-gray-600 truncate max-w-[150px]">{entry.hash?.slice(0, 16)}...</td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium border ${
                              entry.transaction_type === 'PAYOUT_WITH_LOSS' ? 'bg-rose-100 text-rose-800 border-rose-200' :
                              entry.transaction_type?.includes('INVESTMENT') ? 'bg-emerald-100 text-emerald-800 border-emerald-200' :
                              entry.transaction_type?.includes('SECONDARY') ? 'bg-blue-100 text-blue-800 border-blue-200' :
                              'bg-gray-100 text-gray-800 border-gray-200'
                            }`}>{entry.transaction_type}</span>
                          </td>
                          <td className="px-4 py-3 text-gray-600">#{entry.invoice_id}</td>
                          <td className="px-4 py-3 font-medium text-gray-900">{fmt(entry.amount)}</td>
                          <td className="px-4 py-3 text-gray-600">{entry.timestamp ? new Date(entry.timestamp).toLocaleString() : '-'}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {viewDocId && (
        <PDFViewer invoiceId={viewDocId} onClose={() => setViewDocId(null)} />
      )}
    </div>
  );
}