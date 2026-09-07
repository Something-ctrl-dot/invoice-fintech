import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function Analysis() {
  const { buyerId } = useParams();
  const navigate = useNavigate();
  const [buyer, setBuyer] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchAnalysis();
  }, [buyerId]);

  const fetchAnalysis = async () => {
    try {
      const [buyerRes, analysisRes] = await Promise.all([
        fetch(`${API_URL}/api/invoices/buyers/${buyerId}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        }),
        fetch(`${API_URL}/api/invoices/buyers/${buyerId}/analysis`, {
          headers: { 'Authorization': `Bearer ${token}` }
        })
      ]);

      if (buyerRes.ok) setBuyer(await buyerRes.json());
      if (analysisRes.ok) setAnalysis(await analysisRes.json());
    } catch {
      toast.error('Failed to load analysis');
    } finally {
      setLoading(false);
    }
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

  const getRiskBadge = (score) => {
    if (score >= 85) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (score >= 70) return 'bg-blue-100 text-blue-800 border-blue-200';
    if (score >= 50) return 'bg-amber-100 text-amber-800 border-amber-200';
    return 'bg-red-100 text-red-800 border-red-200';
  };

  const getCategoryLabel = (cat) => {
    if (cat === 'psu') return 'PSU (Government)';
    if (cat === 'bluechip') return 'Blue Chip';
    return 'Private';
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full" />
      </div>
    );
  }

  if (!buyer) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-bold text-gray-900">Buyer not found</h2>
          <button onClick={() => navigate(-1)} className="mt-4 text-emerald-600 hover:underline">← Go Back</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 pb-16">
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          <button onClick={() => navigate(-1)} className="text-sm text-emerald-600 hover:text-emerald-700 mb-4 flex items-center gap-1">
            ← Back to Marketplace
          </button>
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">{buyer.company_name}</h1>
              <p className="text-gray-500 mt-1">GST: {buyer.gst_number}</p>
            </div>
            <span className={`inline-flex px-3 py-1 rounded-full text-sm font-medium border ${getRiskBadge(buyer.credit_score)}`}>
              {getCategoryLabel(buyer.category)} — Credit Score: {buyer.credit_score}/100
            </span>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 mt-8 space-y-6">
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-4">Credit Assessment</h3>
          <div className="flex items-center gap-6">
            <div className="w-24 h-24 rounded-full border-4 border-emerald-500 flex items-center justify-center">
              <span className="text-2xl font-bold text-gray-900">{buyer.credit_score}</span>
            </div>
            <div className="flex-1">
              <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${buyer.credit_score >= 70 ? 'bg-emerald-500' : buyer.credit_score >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                  style={{ width: `${buyer.credit_score}%` }} />
              </div>
              <p className="text-sm text-gray-500 mt-2">
                {buyer.credit_score >= 85 ? 'Excellent creditworthiness. Lowest risk profile.' :
                 buyer.credit_score >= 70 ? 'Good creditworthiness. Moderate risk.' :
                 buyer.credit_score >= 50 ? 'Average creditworthiness. Monitor closely.' :
                 'High risk. Exercise caution.'}
              </p>
            </div>
          </div>
        </div>

        {analysis && (
          <div className="bg-white rounded-xl border border-gray-200 p-6">
            <h3 className="text-lg font-bold text-gray-900 mb-4">Financial Metrics</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Sector</p>
                <p className="font-semibold text-gray-900">{analysis.sector || 'N/A'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Revenue</p>
                <p className="font-semibold text-gray-900">₹{analysis.revenue_cr || 0} Cr</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Profit Margin</p>
                <p className="font-semibold text-emerald-600">{analysis.profit_margin_pct || 0}%</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Debt/Equity</p>
                <p className={`font-semibold ${(analysis.debt_equity_ratio || 0) > 1.5 ? 'text-red-600' : 'text-gray-900'}`}>
                  {analysis.debt_equity_ratio || 0}
                </p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Current Ratio</p>
                <p className={`font-semibold ${(analysis.current_ratio || 0) < 1 ? 'text-red-600' : 'text-gray-900'}`}>
                  {analysis.current_ratio || 0}
                </p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Market Cap</p>
                <p className="font-semibold text-gray-900">₹{analysis.market_cap_cr || 0} Cr</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">P/E Ratio</p>
                <p className="font-semibold text-gray-900">{analysis.pe_ratio || 'N/A'}</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">ROE</p>
                <p className="font-semibold text-emerald-600">{analysis.roe_pct || 0}%</p>
              </div>
              <div className="bg-gray-50 rounded-lg p-4">
                <p className="text-xs text-gray-500 uppercase">Risk Weight</p>
                <p className="font-semibold text-gray-900">{buyer.risk_weight || 1.0}x</p>
              </div>
            </div>
          </div>
        )}

        {analysis?.ai_analysis && (
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-6">
            <div className="flex items-center gap-2 mb-3">
              <svg className="w-5 h-5 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z" />
              </svg>
              <h3 className="text-lg font-bold text-emerald-800">AI Risk Assessment</h3>
            </div>
            <p className="text-emerald-700 leading-relaxed">{analysis.ai_analysis}</p>
          </div>
        )}

        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-3">Investment Recommendation</h3>
          <div className="flex items-start gap-3">
            <div className={`w-3 h-3 rounded-full mt-1.5 ${buyer.credit_score >= 70 ? 'bg-emerald-500' : buyer.credit_score >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} />
            <div>
              <p className="font-medium text-gray-900">
                {buyer.credit_score >= 85 ? 'STRONG BUY — Government-backed PSU with excellent fundamentals' :
                 buyer.credit_score >= 70 ? 'BUY — Established blue-chip with stable cash flows' :
                 buyer.credit_score >= 50 ? 'HOLD — Moderate risk, monitor quarterly results' :
                 'AVOID — High debt and liquidity concerns'}
              </p>
              <p className="text-sm text-gray-500 mt-1">
                Based on credit score of {buyer.credit_score}/100 and debt-equity ratio of {analysis?.debt_equity_ratio || 'N/A'}.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}