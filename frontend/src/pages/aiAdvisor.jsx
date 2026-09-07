import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function AIAdvisor() {
  const [goal, setGoal] = useState('');
  const [budget, setBudget] = useState('');
  const [selectedMandate, setSelectedMandate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [proposal, setProposal] = useState(null);
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [mandates, setMandates] = useState([]);
  const [termsAccepted, setTermsAccepted] = useState(true);
  const [showTerms, setShowTerms] = useState(false);
  const [showMandateForm, setShowMandateForm] = useState(false);
  const [showTrainingPrompt, setShowTrainingPrompt] = useState(false);
  const [trainingMandateId, setTrainingMandateId] = useState(null);
  const token = localStorage.getItem('token');

  useEffect(() => {
    checkTerms();
    fetchHistory();
    fetchMandates();
  }, []);

  const checkTerms = async () => {
    try {
      const res = await fetch(`${API_URL}/api/advisor/terms-status`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        const data = await res.json();
        setTermsAccepted(data.accepted);
        if (!data.accepted) setShowTerms(true);
      }
    } catch {
      // silent
    }
  };

  const acceptTerms = async () => {
    try {
      const res = await fetch(`${API_URL}/api/advisor/accept-terms`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        setTermsAccepted(true);
        setShowTerms(false);
        toast.success('Terms accepted.');
      }
    } catch {
      toast.error('Failed to accept terms.');
    }
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch(`${API_URL}/api/advisor/history`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setHistory(await res.json());
    } catch {
      // silent
    }
  };

  const fetchMandates = async () => {
    try {
      const res = await fetch(`${API_URL}/api/advisor/mandates`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) setMandates(await res.json());
    } catch {
      // silent
    }
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0
  }).format(n || 0);

  const handlePropose = async (e) => {
    e.preventDefault();
    if (!termsAccepted) { setShowTerms(true); return; }

    const budgetNum = parseFloat(budget);
    if (!goal.trim()) return toast.error('Please describe your investment goal.');
    if (isNaN(budgetNum) || budgetNum < 100 || budgetNum > 500000) {
      return toast.error('Budget must be between ₹100 and ₹5,00,000.');
    }

    setLoading(true);
    setProposal(null);
    setResult(null);

    try {
      const body = { goal_text: goal.trim(), budget_cap: budgetNum };
      if (selectedMandate) body.mandate_id = selectedMandate;

      const res = await fetch(`${API_URL}/api/advisor/propose`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(body)
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Failed to generate proposal.');
        setLoading(false);
        return;
      }

      setProposal(data);
      toast.success('Investment plan generated!');

      if (data.mandate_id && data.training_wheels === false && data.auto_mode_unlocked === false) {
        setTrainingMandateId(data.mandate_id);
        setShowTrainingPrompt(true);
      }
    } catch {
      toast.error('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleExecute = async () => {
    if (!proposal?.proposal_id) return;
    setExecuting(true);

    try {
      const res = await fetch(`${API_URL}/api/advisor/execute`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ proposal_id: proposal.proposal_id })
      });

      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'Execution failed.');
        setExecuting(false);
        return;
      }

      setResult(data);
      toast.success(data.status === 'accepted' ? 'All investments executed!' : 'Plan executed with some skips.');
      fetchHistory();
      fetchMandates();

      if (proposal.mandate_id && data.status !== 'rejected') {
        const mandate = mandates.find(m => m.id === proposal.mandate_id);
        if (mandate && mandate.confirmed_executions_count + 1 >= 3 && mandate.auto_mode_unlocked === 0 && mandate.auto_mode_prompt_shown === 0) {
          setTrainingMandateId(proposal.mandate_id);
          setShowTrainingPrompt(true);
        }
      }
    } catch {
      toast.error('Network error during execution.');
    } finally {
      setExecuting(false);
    }
  };

  const handleDiscard = () => {
    setProposal(null);
    setResult(null);
    toast('Proposal discarded.');
  };

  const enableAutoMode = async () => {
    try {
      const res = await fetch(`${API_URL}/api/advisor/mandates/${trainingMandateId}/enable-auto`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success('Auto mode enabled!');
        setShowTrainingPrompt(false);
        fetchMandates();
      } else {
        const data = await res.json();
        toast.error(data.error || 'Failed to enable auto mode.');
      }
    } catch {
      toast.error('Network error.');
    }
  };

  const revokeMandate = async (id) => {
    if (!confirm('Are you sure? This will stop all auto-investments under this mandate.')) return;
    try {
      const res = await fetch(`${API_URL}/api/advisor/mandates/${id}/revoke`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.ok) {
        toast.success('Mandate revoked.');
        fetchMandates();
      }
    } catch {
      toast.error('Failed to revoke mandate.');
    }
  };

  const createMandate = async (e) => {
    e.preventDefault();
    const form = e.target;
    const goalText = form.goal_text.value;
    const budgetCap = parseFloat(form.budget_cap.value);
    if (!goalText.trim()) return toast.error('Goal text required.');
    if (isNaN(budgetCap) || budgetCap < 100 || budgetCap > 500000) {
      return toast.error('Budget cap must be ₹100-₹5,00,000.');
    }

    try {
      const res = await fetch(`${API_URL}/api/advisor/mandates`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          goal_text: goalText,
          budget_cap: budgetCap,
          max_per_invoice: form.max_per_invoice.value ? parseFloat(form.max_per_invoice.value) : null,
          max_per_day: form.max_per_day.value ? parseFloat(form.max_per_day.value) : null,
          max_per_week: form.max_per_week.value ? parseFloat(form.max_per_week.value) : null,
          max_percent_wallet: form.max_percent_wallet.value ? parseFloat(form.max_percent_wallet.value) : null
        })
      });

      const data = await res.json();
      if (res.ok) {
        toast.success('Mandate created!');
        setShowMandateForm(false);
        fetchMandates();
      } else {
        toast.error(data.error || 'Failed to create mandate.');
      }
    } catch {
      toast.error('Network error.');
    }
  };

  if (!termsAccepted && showTerms) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
        <div className="bg-white border border-gray-200 rounded-2xl shadow-lg w-full max-w-lg p-8">
          <h2 className="text-2xl font-bold text-gray-900 mb-4">Terms & Conditions</h2>
          <div className="text-sm text-gray-600 space-y-3 mb-6 max-h-64 overflow-y-auto">
            <p><strong>1. Risk Disclosure:</strong> Invoice discounting involves credit risk. Past buyer performance does not guarantee future results. The AI advisor provides recommendations, not guarantees.</p>
            <p><strong>2. Auto-Invest Mode:</strong> Enabling auto mode allows the system to invest on your behalf without manual confirmation for each transaction. You can revoke this at any time.</p>
            <p><strong>3. Guardrails:</strong> All auto-investments are subject to your configured budget cap, per-invoice limits, daily/weekly limits, and wallet percentage limits. The system will never exceed these bounds.</p>
            <p><strong>4. Audit Trail:</strong> Every AI-generated proposal and execution is logged to an immutable ledger for transparency. You can review all decisions in your history.</p>
            <p><strong>5. Revocation:</strong> You may pause or revoke any mandate at any time. Revoked mandates stop all future auto-investments immediately.</p>
          </div>
          <button onClick={acceptTerms} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition">
            I Understand & Accept
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
          <h1 className="text-3xl font-bold text-gray-900">AI Investment Advisor</h1>
          <p className="text-gray-500 mt-1">Describe your goal and let AI build a plan</p>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 space-y-8">
        {/* Mandates Dashboard */}
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-gray-900">Investment Mandates</h2>
            <button onClick={() => setShowMandateForm(!showMandateForm)} className="text-sm font-medium text-emerald-600 hover:text-emerald-700">
              {showMandateForm ? 'Cancel' : '+ New Mandate'}
            </button>
          </div>

          {showMandateForm && (
            <form onSubmit={createMandate} className="mb-6 bg-gray-50 rounded-xl p-4 space-y-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Goal</label>
                <textarea name="goal_text" rows={2} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="e.g. Safe PSU invoices, short term" required />
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Budget Cap (₹)</label>
                  <input type="number" name="budget_cap" min={100} max={500000} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" required />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Max/Invoice</label>
                  <input type="number" name="max_per_invoice" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="₹" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Max/Day</label>
                  <input type="number" name="max_per_day" className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="₹" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Max % Wallet</label>
                  <input type="number" name="max_percent_wallet" min={1} max={100} className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm" placeholder="%" />
                </div>
              </div>
              <button type="submit" className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium rounded-lg transition">
                Create Mandate
              </button>
            </form>
          )}

          {mandates.length === 0 ? (
            <p className="text-sm text-gray-500">No mandates yet. Create one to start auto-investing.</p>
          ) : (
            <div className="space-y-2">
              {mandates.map(m => (
                <div key={m.id} className={`flex items-center justify-between p-3 rounded-lg border ${m.status === 'active' ? 'bg-emerald-50 border-emerald-200' : 'bg-gray-50 border-gray-200'}`}>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{m.goal_text}</p>
                    <p className="text-xs text-gray-500">
                      Budget: {fmt(m.budget_cap)} · Executions: {m.confirmed_executions_count}
                      {m.auto_mode_unlocked === 1 && <span className="ml-2 text-emerald-600 font-medium">⚙️ Auto</span>}
                      {m.auto_mode_unlocked === 0 && m.confirmed_executions_count >= 3 && <span className="ml-2 text-amber-600">🔒 Ready to unlock</span>}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 ml-4">
                    {m.status === 'active' && (
                      <button onClick={() => revokeMandate(m.id)} className="text-xs px-3 py-1.5 border border-red-300 text-red-600 rounded-lg hover:bg-red-50 transition">
                        Revoke
                      </button>
                    )}
                    {m.status === 'revoked' && (
                      <span className="text-xs px-3 py-1.5 bg-gray-200 text-gray-600 rounded-lg">Revoked</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Training Wheels Prompt */}
        {showTrainingPrompt && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-amber-900 mb-2">🎉 Training Complete!</h3>
            <p className="text-sm text-amber-800 mb-4">
              You've successfully confirmed 3 manual investments. You can now enable <strong>Auto Mode</strong> for this mandate — the AI will invest on your behalf every 15 minutes without requiring your click each time. All guardrails remain active.
            </p>
            <div className="flex gap-3">
              <button onClick={enableAutoMode} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-lg transition">
                Enable Auto Mode
              </button>
              <button onClick={() => setShowTrainingPrompt(false)} className="px-5 py-2.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-white transition">
                Keep Manual
              </button>
            </div>
          </div>
        )}

        {/* Input Form */}
        {!proposal && !result && (
          <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
            <form onSubmit={handlePropose} className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Investment Goal</label>
                <textarea value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="e.g. Invest up to ₹50,000 in safe, short-term invoices from PSU buyers" rows={3} className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 resize-none" required />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Budget Cap (₹)</label>
                <input type="number" value={budget} onChange={(e) => setBudget(e.target.value)} placeholder="e.g. 50000" min={100} max={500000} className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500" required />
                <p className="text-xs text-gray-500 mt-1">Min ₹100, Max ₹5,00,000</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Under Mandate (optional)</label>
                <select value={selectedMandate || ''} onChange={(e) => setSelectedMandate(e.target.value ? parseInt(e.target.value) : null)} className="w-full px-4 py-3 border border-gray-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="">No mandate (one-time plan)</option>
                  {mandates.filter(m => m.status === 'active').map(m => (
                    <option key={m.id} value={m.id}>{m.goal_text} ({fmt(m.budget_cap)})</option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={loading} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition">
                {loading ? 'Analyzing Marketplace...' : 'Generate Investment Plan'}
              </button>
            </form>
          </div>
        )}

        {/* Loading */}
        {loading && (
          <div className="bg-white border border-gray-200 rounded-2xl p-12 text-center shadow-sm">
            <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full mx-auto mb-4" />
            <p className="text-gray-700 font-medium">AI is analyzing live marketplace data...</p>
            <p className="text-gray-400 text-sm mt-1">Checking invoices, buyer reputation, and yield rates</p>
          </div>
        )}

        {/* Proposal Display */}
        {proposal && !result && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-emerald-50">
              <h2 className="text-lg font-semibold text-emerald-900">Proposed Investment Plan</h2>
              <p className="text-sm text-emerald-700 mt-1">{proposal.summary}</p>
              {proposal.mandate_id && proposal.training_wheels && (
                <p className="text-xs text-amber-700 mt-1 font-medium">🔒 Training mode: {3 - (proposal.training_wheels === false ? 3 : proposal.training_wheels === true ? 0 : 0)} more manual confirmations to unlock auto mode</p>
              )}
            </div>
            <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 text-sm">
              <span className="text-gray-600">Total: <span className="font-semibold text-gray-900">{fmt(proposal.total_amount)}</span></span>
              <span className="text-gray-600">Budget: <span className="font-semibold text-gray-900">{fmt(proposal.budget_cap)}</span></span>
              <span className="text-gray-600">Wallet: <span className="font-semibold text-gray-900">{fmt(proposal.wallet_balance)}</span></span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-500 uppercase bg-gray-50">
                  <tr><th className="px-6 py-3">Invoice</th><th className="px-6 py-3">Buyer</th><th className="px-6 py-3">Category</th><th className="px-6 py-3 text-right">Yield</th><th className="px-6 py-3 text-right">Amount</th><th className="px-6 py-3">Reasoning</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {proposal.plan.map((item) => (
                    <tr key={item.invoice_id} className="hover:bg-gray-50 transition">
                      <td className="px-6 py-4 font-medium text-gray-900">{item.invoice_number}</td>
                      <td className="px-6 py-4 text-gray-700">{item.buyer_name}</td>
                      <td className="px-6 py-4"><span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-800">{item.category}</span></td>
                      <td className="px-6 py-4 text-right font-medium text-emerald-600">{item.yield_rate}%</td>
                      <td className="px-6 py-4 text-right font-semibold text-gray-900">{fmt(item.amount)}</td>
                      <td className="px-6 py-4 text-gray-600 max-w-xs text-xs leading-relaxed">{item.reasoning}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-6 py-4 bg-gray-50 flex gap-3">
              <button onClick={handleDiscard} className="flex-1 py-3 border border-gray-300 text-gray-700 font-medium rounded-xl hover:bg-white transition">Discard</button>
              <button onClick={handleExecute} disabled={executing} className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition">
                {executing ? 'Executing...' : 'Confirm & Invest'}
              </button>
            </div>
          </div>
        )}

        {/* Execution Result */}
        {result && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className={`px-6 py-4 border-b border-gray-200 ${result.status === 'accepted' ? 'bg-emerald-50' : result.status === 'partially_executed' ? 'bg-amber-50' : 'bg-red-50'}`}>
              <h2 className={`text-lg font-semibold ${result.status === 'accepted' ? 'text-emerald-900' : result.status === 'partially_executed' ? 'text-amber-900' : 'text-red-900'}`}>
                {result.status === 'accepted' ? '✅ All Executed' : result.status === 'partially_executed' ? '⚠️ Partially Executed' : '❌ Failed'}
              </h2>
              <p className="text-sm mt-1 text-gray-600">Invested: <span className="font-semibold">{fmt(result.total_invested)}</span> · Balance: <span className="font-semibold">{fmt(result.new_balance)}</span></p>
            </div>
            {result.executed.length > 0 && (
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">✅ Executed</h3>
                <div className="space-y-2">
                  {result.executed.map((item) => (
                    <div key={item.invoice_id} className="flex items-center justify-between bg-emerald-50 rounded-lg px-4 py-3">
                      <div><p className="font-medium text-gray-900">{item.invoice_number}</p><p className="text-xs text-gray-500">ID: {item.investment_id}</p></div>
                      <span className="font-semibold text-emerald-700">{fmt(item.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {result.skipped.length > 0 && (
              <div className="px-6 py-4 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-900 mb-3">⏭️ Skipped</h3>
                <div className="space-y-2">
                  {result.skipped.map((item, idx) => (
                    <div key={idx} className="flex items-center justify-between bg-red-50 rounded-lg px-4 py-3">
                      <div><p className="font-medium text-gray-900">{item.invoice_number || `Invoice #${item.invoice_id}`}</p><p className="text-xs text-red-600">{item.reason}</p></div>
                      <span className="font-semibold text-red-700">{fmt(item.amount)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="px-6 py-4">
              <button onClick={() => { setResult(null); setProposal(null); setGoal(''); setBudget(''); setSelectedMandate(null); }} className="w-full py-3 bg-gray-900 hover:bg-gray-800 text-white font-semibold rounded-xl transition">
                Start New Plan
              </button>
            </div>
          </div>
        )}

        {/* History */}
        {history.length > 0 && !proposal && !result && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200"><h3 className="font-semibold text-gray-900">Recent Proposals</h3></div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs text-gray-500 uppercase bg-gray-50">
                  <tr><th className="px-6 py-3">Date</th><th className="px-6 py-3">Goal</th><th className="px-6 py-3">Budget</th><th className="px-6 py-3">Mode</th><th className="px-6 py-3">Status</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {history.map((h) => (
                    <tr key={h.id} className="hover:bg-gray-50 transition">
                      <td className="px-6 py-4 text-gray-600">{new Date(h.created_at).toLocaleDateString()}</td>
                      <td className="px-6 py-4 text-gray-700 max-w-xs truncate">{h.goal_text}</td>
                      <td className="px-6 py-4 font-medium text-gray-900">{fmt(h.budget_cap)}</td>
                      <td className="px-6 py-4"><span className={`text-xs font-medium ${h.execution_mode === 'auto' ? 'text-purple-600' : 'text-gray-600'}`}>{h.execution_mode}</span></td>
                      <td className="px-6 py-4"><span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${h.status === 'accepted' ? 'bg-emerald-100 text-emerald-800' : h.status === 'rejected' ? 'bg-red-100 text-red-800' : h.status === 'partially_executed' ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-800'}`}>{h.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}