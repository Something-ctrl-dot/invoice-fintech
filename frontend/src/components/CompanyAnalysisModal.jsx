import { useState, useEffect } from 'react'
import axios from 'axios'
import { X, Shield, Brain, BarChart3, AlertTriangle } from 'lucide-react'

function MetricCard({ label, value }) {
  return (
    <div className="bg-gray-50 rounded-lg p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="font-semibold text-lg">{value}</p>
    </div>
  )
}

function RiskBar({ label, value, good, inverse }) {
    const isGood = good  // Fixed: removed the ! that was flipping it
    const rawPct = Math.min(100, Math.max(0, value ? (value / (inverse ? 3 : 20)) * 100 : 50))
    const pct = inverse ? 100 - rawPct : rawPct  // Invert bar fill for inverse metrics
    
    return (
      <div className="flex items-center gap-3">
        <span className="text-sm text-gray-600 w-32">{label}</span>
        <div className="flex-1 h-2 bg-gray-200 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${isGood ? 'bg-green-500' : 'bg-red-500'}`} style={{ width: `${pct}%` }} />
        </div>
        <span className={`text-xs font-medium ${isGood ? 'text-green-600' : 'text-red-600'}`}>
          {isGood ? 'Low' : 'Elevated'}
        </span>
      </div>
    )
  }

function CompanyAnalysisModal({ buyerId, onClose }) {
  const [data, setData] = useState(null)
  const [aiAnalysis, setAiAnalysis] = useState(null)
  const [loading, setLoading] = useState(true)
  const [aiLoading, setAiLoading] = useState(false)

  useEffect(() => {
    const token = localStorage.getItem('token')
    axios.get(`/api/analysis/buyer/${buyerId}`, { headers: { Authorization: `Bearer ${token}` }})
      .then(res => {
        setData(res.data)
        setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [buyerId])

  const generateAI = () => {
    setAiLoading(true)
    const token = localStorage.getItem('token')
    axios.post(`/api/analysis/buyer/${buyerId}/ai`, {}, { headers: { Authorization: `Bearer ${token}` }})
      .then(res => {
        setAiAnalysis(res.data.analysis)
        setAiLoading(false)
      })
      .catch(() => setAiLoading(false))
  }

  if (loading) return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl p-8">Loading analysis...</div>
    </div>
  )

  if (!data) return null

  const getRiskColor = (score) => {
    if (score >= 90) return 'text-green-600 bg-green-50'
    if (score >= 75) return 'text-blue-600 bg-blue-50'
    if (score >= 60) return 'text-amber-600 bg-amber-50'
    return 'text-red-600 bg-red-50'
  }

  const getRiskLabel = (score) => {
    if (score >= 90) return 'Excellent'
    if (score >= 75) return 'Good'
    if (score >= 60) return 'Moderate'
    return 'High Risk'
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b flex justify-between items-center">
          <div>
            <h2 className="text-2xl font-bold">{data.company_name}</h2>
            <p className="text-gray-500 text-sm">{data.sector || 'Sector N/A'} · {data.category?.toUpperCase()}</p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-6 space-y-6">
          {/* Credit Score Gauge */}
          <div className={`rounded-xl p-4 ${getRiskColor(data.credit_score)}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Shield className="w-5 h-5" />
                <span className="font-semibold">Credit Score</span>
              </div>
              <span className="text-2xl font-bold">{data.credit_score}/100</span>
            </div>
            <p className="text-sm mt-1">{getRiskLabel(data.credit_score)} — {data.credit_score >= 75 ? 'Low default probability' : 'Proceed with caution'}</p>
          </div>

          {/* Fundamental Metrics Grid */}
          <div>
            <h3 className="font-semibold mb-3 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-gray-600" />
              Fundamental Metrics
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <MetricCard label="Revenue" value={data.revenue_cr ? `₹${(data.revenue_cr/1000).toFixed(1)}K Cr` : 'N/A'} />
              <MetricCard label="Profit Margin" value={data.profit_margin_pct ? `${data.profit_margin_pct}%` : 'N/A'} />
              <MetricCard label="Debt/Equity" value={data.debt_equity_ratio ?? 'N/A'} />
              <MetricCard label="Current Ratio" value={data.current_ratio ?? 'N/A'} />
              <MetricCard label="P/E Ratio" value={data.pe_ratio ?? 'N/A'} />
              <MetricCard label="ROE" value={data.roe_pct ? `${data.roe_pct}%` : 'N/A'} />
            </div>
          </div>

          {/* Risk Indicators */}
          <div>
            <h3 className="font-semibold mb-3 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-gray-600" />
              Risk Indicators
            </h3>
            <div className="space-y-2">
              <RiskBar label="Liquidity Risk" value={data.current_ratio} good={data.current_ratio >= 1.2} />
              <RiskBar label="Leverage Risk" value={data.debt_equity_ratio} good={data.debt_equity_ratio <= 1.0} inverse />
              <RiskBar label="Profitability" value={data.profit_margin_pct} good={data.profit_margin_pct >= 10} />
            </div>
          </div>

          {/* AI Analysis Section */}
          <div className="bg-gray-50 rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-semibold flex items-center gap-2">
                <Brain className="w-4 h-4 text-purple-600" />
                AI Investment Analysis
              </h3>
              {!aiAnalysis && (
                <button 
                  onClick={generateAI}
                  disabled={aiLoading}
                  className="text-sm px-3 py-1.5 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
                >
                  {aiLoading ? 'Analyzing...' : 'Generate AI Report'}
                </button>
              )}
            </div>
            
            {aiAnalysis ? (
              <div className="text-sm text-gray-700 space-y-3 leading-relaxed whitespace-pre-line">
                {aiAnalysis}
              </div>
            ) : (
              <div className="text-sm text-gray-600 space-y-3 leading-relaxed">
                <p className="font-medium text-gray-800">Pre-seeded Expert Analysis:</p>
                <p>{data.ai_analysis || 'No analysis available for this buyer.'}</p>
                <p className="text-xs text-gray-400 mt-2">
                  Click "Generate AI Report" for a live GPT-powered risk assessment (requires OPENAI_API_KEY).
                </p>
              </div>
            )}
          </div>

          {/* Investment Suitability Badge */}
          <div className="flex gap-2">
            {data.credit_score >= 90 && <span className="px-3 py-1 bg-green-100 text-green-700 rounded-full text-sm font-medium">Conservative ✅</span>}
            {data.credit_score >= 75 && data.credit_score < 90 && <span className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium">Moderate</span>}
            {data.credit_score < 75 && <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-sm font-medium">Aggressive Only</span>}
            {data.debt_equity_ratio > 2 && <span className="px-3 py-1 bg-red-100 text-red-700 rounded-full text-sm font-medium">High Leverage</span>}
          </div>
        </div>
      </div>
    </div>
  )
}

export default CompanyAnalysisModal