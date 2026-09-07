import { Link } from 'react-router-dom';

export default function Home() {
  return (
    <div className="min-h-screen bg-white">
      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gray-900 text-white">
        <div className="absolute inset-0 bg-emerald-900/20" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
        
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-24 lg:py-32">
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm font-medium mb-6">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Now Live: Secondary Market Trading
            </div>
            <h1 className="text-5xl lg:text-7xl font-bold tracking-tight mb-6 leading-tight">
              Invoice Financing,{' '}
              <span className="text-emerald-400">Reimagined</span>
            </h1>
            <p className="text-xl text-gray-300 mb-10 leading-relaxed max-w-2xl">
              India's first blockchain-powered invoice discounting platform. 
              MSMEs get instant liquidity. Investors earn yields up to 14% annually.
            </p>
            <div className="flex flex-wrap gap-4">
              <Link to="/register" className="btn-primary text-lg px-8 py-3.5">
                Start Investing
              </Link>
              <Link to="/register" className="bg-white/10 hover:bg-white/20 text-white font-semibold px-8 py-3.5 rounded-xl transition border border-white/20">
                Upload Invoice
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Trust Stats */}
      <section className="border-b border-gray-100 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
            <div>
              <p className="text-3xl font-bold text-gray-900">14%</p>
              <p className="text-sm text-gray-500 mt-1">Annual Yield</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-gray-900">48hrs</p>
              <p className="text-sm text-gray-500 mt-1">Average Funding</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-gray-900">500+</p>
              <p className="text-sm text-gray-500 mt-1">MSMEs Onboarded</p>
            </div>
            <div>
              <p className="text-3xl font-bold text-gray-900">0</p>
              <p className="text-sm text-gray-500 mt-1">Default Rate</p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="py-24 bg-gray-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-gray-900 mb-4">How It Works</h2>
            <p className="text-gray-600 max-w-2xl mx-auto">
              Three simple steps to unlock liquidity or start earning returns
            </p>
          </div>
          
          <div className="grid md:grid-cols-3 gap-8">
            <div className="card p-8 text-center">
              <div className="w-14 h-14 bg-emerald-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <svg className="w-7 h-7 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Upload Invoice</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                MSMEs upload verified invoices against blue-chip buyers. Our AI verifies buyer creditworthiness instantly.
              </p>
            </div>

            <div className="card p-8 text-center">
              <div className="w-14 h-14 bg-blue-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <svg className="w-7 h-7 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Invest & Earn</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Investors browse verified invoices, view AI risk analysis, and deploy capital in minutes.
              </p>
            </div>

            <div className="card p-8 text-center">
              <div className="w-14 h-14 bg-amber-100 rounded-2xl flex items-center justify-center mx-auto mb-6">
                <svg className="w-7 h-7 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                </svg>
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Trade or Hold</h3>
              <p className="text-gray-600 text-sm leading-relaxed">
                Hold to maturity for full yield, or sell on our Secondary Market for instant liquidity.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-16">
            <h2 className="text-3xl font-bold text-gray-900 mb-4">Built for Trust</h2>
            <p className="text-gray-600 max-w-2xl mx-auto">
              Enterprise-grade security and transparency at every step
            </p>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[
              { title: 'Blockchain Ledger', desc: 'Every transaction immutably recorded on our private blockchain.', color: 'bg-emerald-50 text-emerald-600' },
              { title: 'AI Risk Analysis', desc: 'Real-time fundamental analysis powered by Groq LLM.', color: 'bg-blue-50 text-blue-600' },
              { title: 'CERSAI Registered', desc: 'All invoices registered with Central Registry for transparency.', color: 'bg-purple-50 text-purple-600' },
              { title: 'Buyer Verification', desc: 'Credit scores and financials verified for every counterparty.', color: 'bg-amber-50 text-amber-600' },
              { title: 'Secondary Market', desc: 'Sell investments before maturity with zero friction.', color: 'bg-rose-50 text-rose-600' },
              { title: 'Auto-Invest', desc: 'Set criteria and let the system deploy capital 24/7.', color: 'bg-teal-50 text-teal-600' },
            ].map((f, i) => (
              <div key={i} className="card p-6">
                <div className={`w-10 h-10 rounded-lg ${f.color} flex items-center justify-center mb-4`}>
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="font-bold text-gray-900 mb-1">{f.title}</h3>
                <p className="text-sm text-gray-600 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 bg-gray-900 text-white">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center">
          <h2 className="text-3xl lg:text-4xl font-bold mb-6">Ready to get started?</h2>
          <p className="text-gray-400 mb-10 text-lg">
            Join hundreds of MSMEs and investors already on the platform
          </p>
          <div className="flex flex-wrap justify-center gap-4">
            <Link to="/register" className="btn-primary text-lg px-8 py-3.5">
              Create Account
            </Link>
            <Link to="/login" className="bg-white/10 hover:bg-white/20 text-white font-semibold px-8 py-3.5 rounded-xl transition border border-white/20">
              Sign In
            </Link>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-gray-200 py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 bg-emerald-600 rounded-md flex items-center justify-center">
              <span className="text-white font-bold text-xs">IF</span>
            </div>
            <span className="font-bold text-gray-900">InvoiceFintech</span>
          </div>
          <p className="text-sm text-gray-500">Secure. Transparent. Decentralized.</p>
        </div>
      </footer>
    </div>
  );
}