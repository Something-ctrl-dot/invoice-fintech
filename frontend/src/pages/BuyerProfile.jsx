import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';

const API_URL = 'http://localhost:5001';

function getTrustBadgeColor(label) {
  if (label === 'Trusted Payer') return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  if (label === 'Building Trust') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-gray-100 text-gray-600 border-gray-200';
}

function getTrustLabel(score, totalPaid) {
  if (totalPaid === 0 || score === null || score === undefined) return 'New / Unproven';
  if (score >= 80) return 'Trusted Payer';
  if (score >= 50) return 'Building Trust';
  return 'New / Unproven';
}

export default function BuyerProfile() {
  const { id } = useParams();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetch(`${API_URL}/api/buyers/${id}/profile`)
      .then(r => {
        if (!r.ok) throw new Error('Failed to load profile');
        return r.json();
      })
      .then(data => {
        setProfile(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message);
        setLoading(false);
      });
  }, [id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin h-10 w-10 border-b-2 border-emerald-600 rounded-full" />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <h2 className="text-xl font-bold text-gray-900">Buyer Not Found</h2>
          <p className="text-gray-500 mt-2">This buyer profile does not exist.</p>
          <Link to="/transparency" className="mt-4 inline-block text-emerald-600 hover:text-emerald-700 font-medium">
            ← Back to Transparency
          </Link>
        </div>
      </div>
    );
  }

  const onTimePct = profile.on_time_percentage !== null ? profile.on_time_percentage : 0;
  const scoreDisplay = profile.credit_score !== null && profile.credit_score !== undefined
    ? profile.credit_score
    : '—';

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
          <Link to="/transparency" className="text-sm text-emerald-600 hover:text-emerald-700 font-medium mb-4 inline-block">
            ← Back to Transparency
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 mt-2">
            <div className="w-16 h-16 bg-emerald-100 rounded-xl flex items-center justify-center text-2xl font-bold text-emerald-700 shrink-0">
              {profile.company_name.charAt(0)}
            </div>
            <div>
              <h1 className="text-3xl font-bold text-gray-900">{profile.company_name}</h1>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-sm text-gray-500 uppercase tracking-wide">{profile.category}</span>
                <span className="text-gray-300">|</span>
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${getTrustBadgeColor(profile.trust_label)}`}>
                  {profile.trust_label}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <div className="grid md:grid-cols-3 gap-6">
          {/* Score Card */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 text-center">
            <p className="text-sm text-gray-500 uppercase tracking-wide">Credit Score</p>
            <p className="text-5xl font-bold text-gray-900 mt-2">{scoreDisplay}</p>
            <p className="text-xs text-gray-400 mt-1">out of 100</p>
          </div>

          {/* Total Paid */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 text-center">
            <p className="text-sm text-gray-500 uppercase tracking-wide">Invoices Paid</p>
            <p className="text-5xl font-bold text-gray-900 mt-2">{profile.total_paid}</p>
            <p className="text-xs text-gray-400 mt-1">total settled</p>
          </div>

          {/* On-Time Rate */}
          <div className="bg-white rounded-xl border border-gray-200 p-6 text-center">
            <p className="text-sm text-gray-500 uppercase tracking-wide">On-Time Rate</p>
            <p className="text-5xl font-bold text-emerald-600 mt-2">
              {profile.on_time_percentage !== null ? `${profile.on_time_percentage}%` : 'N/A'}
            </p>
            <p className="text-xs text-gray-400 mt-1">
              {profile.on_time_count} on time · {profile.late_count} late
            </p>
          </div>
        </div>

        {/* Progress Bar */}
        {profile.total_paid > 0 && (
          <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-gray-700">Payment History</span>
              <span className="text-sm text-gray-500">{profile.on_time_count} / {profile.total_paid} on time</span>
            </div>
            <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${onTimePct}%` }}
              />
            </div>
          </div>
        )}

        {/* How Score Works */}
        <div className="mt-6 bg-white rounded-xl border border-gray-200 p-6">
          <h3 className="text-lg font-bold text-gray-900 mb-3">How This Score Works</h3>
          <div className="space-y-2 text-sm text-gray-600">
            <p>• Score starts at 50 when a buyer has paid invoices</p>
            <p>• <span className="text-emerald-600 font-medium">+5 points</span> for every on-time payment</p>
            <p>• <span className="text-red-500 font-medium">−15 points</span> for every late payment</p>
            <p>• Score is clamped between 0 and 100</p>
            <p>• Buyers with no paid invoices show &quot;New / Unproven&quot;</p>
          </div>
        </div>
      </div>
    </div>
  );
}