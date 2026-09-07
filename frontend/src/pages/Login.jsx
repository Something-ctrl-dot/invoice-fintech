import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const formRef = useRef(null);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const doLogin = async () => {
    console.log('🔐 Attempting login with:', form.email);
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      console.log('📥 Response:', res.status, data);
      
      if (res.ok && data.token) {
        localStorage.setItem('token', data.token);
        toast.success('Welcome back!');
        navigate('/dashboard');
        window.location.reload();
      } else {
        toast.error(data.error || 'Invalid credentials');
      }
    } catch (err) {
      console.error('❌ Network error:', err);
      toast.error('Network error. Is backend running on port 5001?');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    console.log('🚀 Form submitted');
    doLogin();
  };

  // Fallback: if form onSubmit is blocked, button onClick will still work
  const handleButtonClick = (e) => {
    console.log('👆 Button clicked');
    // Try form submit first
    if (formRef.current) {
      formRef.current.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    }
    // If that doesn't trigger handleSubmit, call directly
    doLogin();
  };

  const quickLogin = (email, pass) => {
    setForm({ email, password: pass });
    toast(`Quick fill: ${email}`, { icon: '👤' });
  };

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-gray-900 text-white flex-col justify-between p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-emerald-900/20" />
        <div className="absolute -top-24 -right-24 w-96 h-96 bg-emerald-500/10 rounded-full blur-3xl" />
        <div className="absolute -bottom-24 -left-24 w-96 h-96 bg-teal-500/10 rounded-full blur-3xl" />
        
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-12">
            <div className="w-10 h-10 bg-emerald-600 rounded-xl flex items-center justify-center">
              <span className="text-white font-bold text-lg">IF</span>
            </div>
            <span className="text-2xl font-bold tracking-tight">InvoiceFintech</span>
          </div>
          
          <h2 className="text-4xl font-bold leading-tight mb-6">
            India's first<br />
            <span className="text-emerald-400">blockchain-powered</span><br />
            invoice platform
          </h2>
          <p className="text-gray-400 text-lg leading-relaxed max-w-md">
            MSMEs get instant liquidity. Investors earn up to 14% annual yields. 
            All secured on an immutable ledger.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white/10 rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="font-semibold">CERSAI Registered</p>
              <p className="text-sm text-gray-400">All invoices verified</p>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-white/10 rounded-xl flex items-center justify-center">
              <svg className="w-6 h-6 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" />
              </svg>
            </div>
            <div>
              <p className="font-semibold">AI Risk Analysis</p>
              <p className="text-sm text-gray-400">Powered by Groq LLM</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Side - Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-12 bg-gray-50">
        <div className="w-full max-w-md">
          <div className="text-center mb-10">
            <h1 className="text-2xl font-bold text-gray-900">Welcome back</h1>
            <p className="text-gray-500 mt-2">Sign in to access your account</p>
          </div>

          <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Email Address</label>
              <input
                type="email"
                name="email"
                value={form.email}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                placeholder="you@company.com"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Password</label>
              <input
                type="password"
                name="password"
                value={form.password}
                onChange={handleChange}
                className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                placeholder="Enter your password"
                required
              />
            </div>

            <div className="flex items-center justify-between text-sm">
              <label className="flex items-center gap-2 text-gray-600">
                <input type="checkbox" className="w-4 h-4 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500" />
                Remember me
              </label>
              <button type="button" className="text-emerald-600 hover:text-emerald-700 font-medium">
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              onClick={handleButtonClick}
              disabled={loading}
              className="w-full px-6 py-3 bg-emerald-600 text-white font-medium rounded-lg hover:bg-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="mt-8">
            <div className="relative">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-gray-200" />
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-4 bg-gray-50 text-gray-500">Quick login for demo</span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-3">
              <button
                onClick={() => quickLogin('admin@invoicefintech.com', 'admin123')}
                className="text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 px-3 rounded-lg transition text-center"
              >
                Admin
              </button>
              <button
                onClick={() => quickLogin('demo@investor.com', 'demo123')}
                className="text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 px-3 rounded-lg transition text-center"
              >
                Investor
              </button>
              <button
                onClick={() => quickLogin('demo@msme.com', 'demo123')}
                className="text-xs font-medium bg-gray-100 hover:bg-gray-200 text-gray-700 py-2 px-3 rounded-lg transition text-center"
              >
                MSME
              </button>
            </div>
          </div>

          <p className="mt-8 text-center text-sm text-gray-600">
            Don't have an account?{' '}
            <Link to="/register" className="font-medium text-emerald-600 hover:text-emerald-700">
              Create one now
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}