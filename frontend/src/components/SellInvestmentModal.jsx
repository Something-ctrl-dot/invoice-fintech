import { useState } from 'react';
const API_URL = 'http://localhost:5001';
import { toast } from 'react-hot-toast';

export default function SellInvestmentModal({ investment, onClose, onSuccess }) {
  // FIXED: Full-amount listing only — sale amount locked to investment face value
  const fullAmount = investment.amount || 0;
  const [askingPrice, setAskingPrice] = useState('');
  const [loading, setLoading] = useState(false);
  const token = localStorage.getItem('token');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/secondary-market/list`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          investment_id: investment.id,
          sale_amount: fullAmount,
          asking_price: parseFloat(askingPrice)
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success('Listed successfully!');
        onSuccess();
        onClose();
      } else {
        toast.error(data.error || 'Failed to list');
      }
    } catch {
      toast.error('Network error');
    } finally {
      setLoading(false);
    }
  };

  const discount = fullAmount && askingPrice
    ? ((fullAmount - parseFloat(askingPrice)) / fullAmount * 100).toFixed(2)
    : 0;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6">
        <h2 className="text-xl font-bold mb-1">Sell on Secondary Market</h2>
        <p className="text-gray-500 text-sm mb-5">{investment.invoice_number}</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* FIXED: Sale amount is read-only, full investment only */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Sale Amount (₹)</label>
            <input 
              type="number" 
              value={fullAmount}
              readOnly
              className="w-full px-4 py-2 border rounded-lg bg-gray-50 text-gray-600 cursor-not-allowed"
            />
            <p className="text-xs text-gray-500 mt-1">Full investment amount only</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Asking Price (₹)</label>
            <input 
              type="number" 
              max={fullAmount} 
              value={askingPrice}
              onChange={(e) => setAskingPrice(e.target.value)}
              className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500" 
              required 
              placeholder="Enter asking price"
            />
            <p className="text-xs text-gray-500 mt-1">Max: {new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(fullAmount)}</p>
          </div>
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
            <div className="flex justify-between text-sm">
              <span className="text-amber-800">Discount offered:</span>
              <span className="font-bold text-amber-700">{discount}%</span>
            </div>
            <p className="text-amber-600 text-xs mt-1">Higher discount = faster sale. Typical: 2-8%</p>
          </div>
          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 px-4 py-2 border rounded-lg hover:bg-gray-50 font-medium">Cancel</button>
            <button type="submit" disabled={loading || parseFloat(askingPrice) > fullAmount || parseFloat(askingPrice) <= 0}
              className="flex-1 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:bg-gray-300 font-medium">
              {loading ? 'Listing...' : 'List for Sale'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}