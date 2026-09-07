import { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function InvestModal({ invoice, onClose, onInvested }) {
  const [amount, setAmount] = useState('');
  const [balance, setBalance] = useState(0);
  const [loading, setLoading] = useState(false);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchBalance();
    if (invoice?.available_amount) {
      setAmount(Math.floor(invoice.available_amount).toString());
    }
  }, [invoice]);

  const fetchBalance = async () => {
    try {
      const res = await fetch(`${API_URL}/api/wallet/balance`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        const d = await res.json();
        setBalance(d.balance || 0);
      }
    } catch {}
  };

  const handleInvest = async () => {
    const investAmount = parseFloat(amount);
    if (!investAmount || investAmount <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    if (investAmount > (invoice?.available_amount || 0)) {
      toast.error('Amount exceeds available balance');
      return;
    }
    if (investAmount > balance) {
      toast.error('Insufficient wallet balance');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/investments`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ invoice_id: invoice.id, amount: investAmount })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success(`Invested ₹${investAmount.toLocaleString('en-IN')}!`);
        onInvested?.();
        onClose();
      } else {
        toast.error(data.error || 'Investment failed');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setLoading(false);
    }
  };

  if (!invoice) return null;

  const maxInvest = Math.min(invoice.available_amount || 0, balance);
  const expectedReturn = parseFloat(amount || 0) * ((invoice.yield_rate || 10) / 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-gray-900">Invest in Invoice</h3>
            <p className="text-xs text-gray-500">#{invoice.invoice_number}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-lg">
            <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="bg-gray-50 rounded-xl p-4 space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Buyer</span>
              <span className="font-medium text-gray-900">{invoice.buyer_name}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Yield</span>
              <span className="font-medium text-emerald-600">{invoice.yield_rate || 10}%</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Due Date</span>
              <span className="font-medium text-gray-900">{invoice.due_date}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Available</span>
              <span className="font-medium text-gray-900">₹{(invoice.available_amount || 0).toLocaleString('en-IN')}</span>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Investment Amount (₹)</label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              placeholder="Enter amount"
              min="1"
              max={maxInvest}
            />
            <div className="flex justify-between mt-1">
              <span className="text-xs text-gray-500">Wallet: ₹{balance.toLocaleString('en-IN')}</span>
              <button 
                onClick={() => setAmount(Math.floor(maxInvest).toString())}
                className="text-xs text-emerald-600 hover:underline font-medium"
              >
                Max
              </button>
            </div>
          </div>

          {expectedReturn > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
              <p className="text-sm text-emerald-800">
                Expected Return: <span className="font-bold">+₹{expectedReturn.toLocaleString('en-IN', {maximumFractionDigits: 0})}</span>
              </p>
            </div>
          )}

          <button
            onClick={handleInvest}
            disabled={loading || !amount || parseFloat(amount) <= 0}
            className="w-full py-2.5 bg-emerald-600 text-white font-medium rounded-lg hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed transition"
          >
            {loading ? 'Processing...' : 'Confirm Investment'}
          </button>
        </div>
      </div>
    </div>
  );
}