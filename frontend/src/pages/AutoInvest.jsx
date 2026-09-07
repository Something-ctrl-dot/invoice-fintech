import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function AutoInvest() {
  const [rules, setRules] = useState([]);
  const [sellRules, setSellRules] = useState([]);
  const [logs, setLogs] = useState([]);
  const [sellLogs, setSellLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({ name: '', min_yield: 12, max_amount_per_deal: 25000, categories: 'psu,bluechip' });
  const token = localStorage.getItem('token');

  const fetchData = async () => {
    try {
      const [rRes, sRes, lRes, slRes] = await Promise.all([
        fetch(`${API_URL}/api/auto-invest-rules/rules`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/auto-invest-rules/sell-rules`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/auto-invest-rules/logs`, { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch(`${API_URL}/api/auto-invest-rules/sell-logs`, { headers: { 'Authorization': `Bearer ${token}` } })
      ]);
      if (rRes.ok) setRules(await rRes.json());
      if (sRes.ok) setSellRules(await sRes.json());
      if (lRes.ok) setLogs(await lRes.json());
      if (slRes.ok) setSellLogs(await slRes.json());
    } catch {
      toast.error('Failed to load auto-invest data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const createRule = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_URL}/api/auto-invest-rules/rules`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(form)
    });
    if (res.ok) {
      toast.success('Auto-invest rule created');
      setShowCreate(false);
      setForm({ name: '', min_yield: 12, max_amount_per_deal: 25000, categories: 'psu,bluechip' });
      fetchData();
    } else {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || 'Failed to create rule');
    }
  };

  const deleteRule = async (id) => {
    if (!confirm('Delete this rule?')) return;
    const res = await fetch(`${API_URL}/api/auto-invest-rules/rules/${id}`, {
      method: 'DELETE',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    if (res.ok) { toast.success('Rule deleted'); fetchData(); }
  };

  const runAutoSell = async () => {
    const res = await fetch(`${API_URL}/api/auto-invest-rules/run-sell`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (res.ok) {
      toast.success(data.message);
      fetchData();
    } else {
      toast.error(data.error || 'Failed');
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

  return (
    <div className="min-h-screen">
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Auto-Invest</h1>
              <p className="text-gray-500 mt-1">Set rules and let your capital work 24/7</p>
            </div>
            <div className="flex gap-3">
              <button onClick={runAutoSell} className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 text-sm font-medium transition">Run Auto-Sell Check</button>
              <button onClick={() => setShowCreate(!showCreate)} className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-sm font-medium transition">
                {showCreate ? 'Cancel' : 'New Rule'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16 space-y-8">
        {/* Create Rule Form */}
        {showCreate && (
          <div className="bg-white rounded-xl shadow-sm border p-6 border-l-4 border-l-emerald-500">
            <h3 className="text-lg font-bold text-gray-900 mb-4">New Auto-Invest Rule</h3>
            <form onSubmit={createRule} className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Rule Name</label>
                <input type="text" value={form.name} onChange={e => setForm({...form, name: e.target.value})} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500" placeholder="e.g. PSU Only" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Min Yield (%)</label>
                <input type="number" value={form.min_yield} onChange={e => setForm({...form, min_yield: e.target.value})} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500" min="1" max="50" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Max per Deal</label>
                <input type="number" value={form.max_amount_per_deal} onChange={e => setForm({...form, max_amount_per_deal: e.target.value})} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500" min="1000" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Categories</label>
                <select value={form.categories} onChange={e => setForm({...form, categories: e.target.value})} className="w-full px-3 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500">
                  <option value="psu,bluechip,private">All Categories</option>
                  <option value="psu">PSU Only</option>
                  <option value="bluechip">Blue Chip Only</option>
                  <option value="private">Private Only</option>
                  <option value="psu,bluechip">PSU + Blue Chip</option>
                </select>
              </div>
              <div className="md:col-span-2 lg:col-span-4">
                <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-medium transition">Create Rule</button>
              </div>
            </form>
          </div>
        )}

        {/* Stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl shadow-sm border p-4">
            <p className="text-sm text-gray-500">Active Rules</p>
            <p className="text-2xl font-bold text-gray-900">{rules.filter(r => r.status === 'active').length}</p>
          </div>
          <div className="bg-white rounded-xl shadow-sm border p-4">
            <p className="text-sm text-gray-500">Auto-Sell Rules</p>
            <p className="text-2xl font-bold text-amber-600">{sellRules.filter(r => r.status === 'active').length}</p>
          </div>
          <div className="bg-white rounded-xl shadow-sm border p-4">
            <p className="text-sm text-gray-500">Auto-Investments</p>
            <p className="text-2xl font-bold text-emerald-600">{logs.filter(l => l.status === 'success').length}</p>
          </div>
          <div className="bg-white rounded-xl shadow-sm border p-4">
            <p className="text-sm text-gray-500">Total Deployed</p>
            <p className="text-2xl font-bold text-emerald-600">{fmt(logs.filter(l => l.status === 'success').reduce((s, l) => s + (l.amount || 0), 0))}</p>
          </div>
        </div>

        {/* Auto-Invest Rules */}
        <div className="bg-white rounded-xl shadow-sm border">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Buy Rules</h2>
            <p className="text-sm text-gray-500">Automatically invest when new invoices match these criteria</p>
          </div>
          {rules.length === 0 ? (
            <div className="p-12 text-center text-gray-500">No rules yet. Create one above.</div>
          ) : (
            <div className="divide-y divide-gray-100">
              {rules.map(rule => (
                <div key={rule.id} className="p-4 flex items-center justify-between hover:bg-gray-50 transition">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
                      <svg className="w-5 h-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">{rule.name}</p>
                      <p className="text-sm text-gray-500">Min {rule.min_yield}% yield • Max {fmt(rule.max_amount_per_deal)} • {rule.categories}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-1 text-xs font-medium rounded border ${rule.status === 'active' ? 'bg-emerald-100 text-emerald-800 border-emerald-200' : 'bg-gray-100 text-gray-800'}`}>
                      {rule.status.toUpperCase()}
                    </span>
                    <button onClick={() => deleteRule(rule.id)} className="text-sm text-red-600 hover:text-red-700 font-medium">Delete</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Auto-Sell Rules */}
        <div className="bg-white rounded-xl shadow-sm border">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Sell Rules</h2>
            <p className="text-sm text-gray-500">Automatically list investments on Secondary Market</p>
          </div>
          {sellRules.length === 0 ? (
            <div className="p-12 text-center text-gray-500">No auto-sell rules. Set them from your Portfolio.</div>
          ) : (
            <div className="divide-y divide-gray-100">
              {sellRules.map(rule => (
                <div key={rule.id} className="p-4 flex items-center justify-between hover:bg-gray-50 transition">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 bg-amber-100 rounded-lg flex items-center justify-center">
                      <svg className="w-5 h-5 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">Invoice #{rule.invoice_number}</p>
                      <p className="text-sm text-gray-500">{rule.buyer_name} • Sell at {rule.target_discount_rate}% discount after {rule.min_days_held} days</p>
                    </div>
                  </div>
                  <span className={`px-2 py-1 text-xs font-medium rounded border ${rule.status === 'active' ? 'bg-amber-100 text-amber-800 border-amber-200' : rule.status === 'executed' ? 'bg-blue-100 text-blue-800' : 'bg-gray-100 text-gray-800'}`}>
                    {rule.status.toUpperCase()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Activity Log */}
        <div className="bg-white rounded-xl shadow-sm border">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Activity Log</h2>
          </div>
          {logs.length === 0 && sellLogs.length === 0 ? (
            <div className="p-12 text-center text-gray-500">No auto-investments executed yet.</div>
          ) : (
            <div className="divide-y divide-gray-100">
              {[...logs, ...sellLogs].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).map(log => (
                <div key={`${log.id}-${log.status}`} className="p-4 flex items-center justify-between hover:bg-gray-50 transition">
                  <div className="flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${log.status === 'success' ? 'bg-emerald-100' : log.status === 'skipped' ? 'bg-yellow-100' : 'bg-red-100'}`}>
                      <svg className={`w-5 h-5 ${log.status === 'success' ? 'text-emerald-600' : log.status === 'skipped' ? 'text-yellow-600' : 'text-red-600'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                    </div>
                    <div>
                      <p className="font-medium text-gray-900">
                        {log.invoice_id ? `Invoice #${log.invoice_id}` : `Investment #${log.investment_id}`}
                        {log.status === 'success' ? ' — Success' : log.status === 'skipped' ? ` — Skipped (${log.reason})` : ` — Error (${log.reason})`}
                      </p>
                      <p className="text-sm text-gray-500">{new Date(log.created_at).toLocaleString()}</p>
                    </div>
                  </div>
                  <p className="font-bold text-emerald-600">{log.amount ? fmt(log.amount) : log.asking_price ? fmt(log.asking_price) : ''}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}