import { useState, useEffect, useRef } from 'react';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

const QUICK_AMOUNTS = [5000, 10000, 25000, 50000];
const BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra Bank'
];

function luhnCheck(cardNumber) {
  let sum = 0;
  let alternate = false;
  for (let i = cardNumber.length - 1; i >= 0; i--) {
    let n = parseInt(cardNumber.substring(i, i + 1), 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function formatCardNumber(value) {
  const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
  const parts = [];
  for (let i = 0; i < v.length; i += 4) {
    parts.push(v.substring(i, i + 4));
  }
  return parts.join(' ');
}

function formatExpiry(value) {
  const v = value.replace(/\s+/g, '').replace(/[^0-9]/gi, '');
  if (v.length >= 2) return v.substring(0, 2) + ' / ' + v.substring(2, 4);
  return v;
}

export default function AddFundsModal({ onClose, onSuccess }) {
  const [step, setStep] = useState(1);
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const [upiId, setUpiId] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [selectedBank, setSelectedBank] = useState('');

  const confirmBtnRef = useRef(null);
  const token = localStorage.getItem('token');

  const fmt = (n) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0
    }).format(n || 0);

  const handleAmountSelect = (val) => setAmount(val.toString());
  const handleCustomAmount = (e) => {
    const val = e.target.value.replace(/[^0-9]/g, '');
    setAmount(val);
  };

  const parsedAmount = parseInt(amount, 10) || 0;
  const amountValid = parsedAmount >= 100 && parsedAmount <= 500000;

  const canConfirm = () => {
    if (!paymentMethod) return false;
    if (paymentMethod === 'upi') return /^[a-zA-Z0-9._-]+@[a-zA-Z]+$/.test(upiId);
    if (paymentMethod === 'card') {
      const rawCard = cardNumber.replace(/\s/g, '');
      const rawExpiry = cardExpiry.replace(/\s/g, '').replace(/\//g, '');
      return (
        rawCard.length >= 13 &&
        rawCard.length <= 19 &&
        luhnCheck(rawCard) &&
        rawExpiry.length === 4 &&
        /^[0-9]{3,4}$/.test(cardCvv)
      );
    }
    if (paymentMethod === 'netbanking') return selectedBank !== '';
    return false;
  };

  const handleConfirm = async () => {
    if (confirmBtnRef.current) confirmBtnRef.current.disabled = true;
    setProcessing(true);
    setError('');
    setStep(3);

    await new Promise((r) => setTimeout(r, 1500 + Math.random() * 500));

    try {
      const res = await fetch(`${API_URL}/api/wallet/add-funds`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          amount: parsedAmount,
          payment_method: paymentMethod
        })
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please try again.');
        setProcessing(false);
        setStep(2);
        if (confirmBtnRef.current) confirmBtnRef.current.disabled = false;
        return;
      }

      setResult(data);
      setStep(4);
      onSuccess?.();
    } catch (err) {
      setError('Network error. Please check your connection and try again.');
      setProcessing(false);
      setStep(2);
      if (confirmBtnRef.current) confirmBtnRef.current.disabled = false;
    }
  };

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm px-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-gray-900">
            {step === 1 && 'Add Funds'}
            {step === 2 && 'Payment Method'}
            {step === 3 && 'Processing Payment'}
            {step === 4 && 'Payment Successful'}
          </h2>
          {step !== 3 && (
            <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition text-xl leading-none">×</button>
          )}
        </div>

        <div className="px-6 py-6">
          {step === 1 && (
            <div className="space-y-5">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Enter Amount</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500 font-medium">₹</span>
                  <input type="text" inputMode="numeric" value={amount} onChange={handleCustomAmount} placeholder="e.g. 25000"
                    className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-xl text-lg font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition" autoFocus />
                </div>
                {amount && !amountValid && <p className="text-red-500 text-xs mt-1.5">Minimum ₹100, maximum ₹5,00,000</p>}
              </div>
              <div>
                <p className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">Quick Select</p>
                <div className="grid grid-cols-2 gap-3">
                  {QUICK_AMOUNTS.map((amt) => (
                    <button key={amt} onClick={() => handleAmountSelect(amt)}
                      className={`py-2.5 px-4 rounded-xl border text-sm font-medium transition ${parsedAmount === amt ? 'bg-emerald-50 border-emerald-500 text-emerald-700' : 'bg-white border-gray-200 text-gray-700 hover:border-gray-300'}`}>
                      {fmt(amt)}
                    </button>
                  ))}
                </div>
              </div>
              <button onClick={() => setStep(2)} disabled={!amountValid}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition">
                Continue
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between text-sm text-gray-600 mb-1">
                <span>Amount</span><span className="font-semibold text-gray-900">{fmt(parsedAmount)}</span>
              </div>
              <div className="space-y-2">
                {[{id:'upi',label:'UPI',sub:'Pay using any UPI app'},{id:'card',label:'Debit / Credit Card',sub:'Visa, Mastercard, RuPay'},{id:'netbanking',label:'Net Banking',sub:'All major banks supported'}].map((m) => (
                  <button key={m.id} onClick={() => setPaymentMethod(m.id)}
                    className={`w-full flex items-center p-4 rounded-xl border text-left transition ${paymentMethod === m.id ? 'bg-emerald-50 border-emerald-500' : 'bg-white border-gray-200 hover:border-gray-300'}`}>
                    <div className={`w-5 h-5 rounded-full border-2 mr-3 flex items-center justify-center ${paymentMethod === m.id ? 'border-emerald-500' : 'border-gray-300'}`}>
                      {paymentMethod === m.id && <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />}
                    </div>
                    <div><p className="font-medium text-gray-900 text-sm">{m.label}</p><p className="text-xs text-gray-500">{m.sub}</p></div>
                  </button>
                ))}
              </div>

              {paymentMethod === 'upi' && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">UPI ID</label>
                  <input type="text" value={upiId} onChange={(e) => setUpiId(e.target.value)} placeholder="yourname@upi"
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition" />
                  {upiId && !/^[a-zA-Z0-9._-]+@[a-zA-Z]+$/.test(upiId) && <p className="text-red-500 text-xs mt-1">Enter a valid UPI ID format</p>}
                </div>
              )}

              {paymentMethod === 'card' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1.5">Card Number</label>
                    <input type="text" inputMode="numeric" value={cardNumber} onChange={(e) => setCardNumber(formatCardNumber(e.target.value))} placeholder="1234 5678 9012 3456" maxLength={23}
                      className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition" />
                    {cardNumber.replace(/\s/g, '').length >= 13 && !luhnCheck(cardNumber.replace(/\s/g, '')) && <p className="text-red-500 text-xs mt-1">Invalid card number</p>}
                  </div>
                  <div className="flex gap-3">
                    <div className="flex-1">
                      <label className="block text-xs font-medium text-gray-600 mb-1.5">Expiry (MM / YY)</label>
                      <input type="text" inputMode="numeric" value={cardExpiry} onChange={(e) => setCardExpiry(formatExpiry(e.target.value))} placeholder="MM / YY" maxLength={7}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition" />
                    </div>
                    <div className="w-24">
                      <label className="block text-xs font-medium text-gray-600 mb-1.5">CVV</label>
                      <input type="password" inputMode="numeric" value={cardCvv} onChange={(e) => setCardCvv(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))} placeholder="123" maxLength={4}
                        className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition" />
                    </div>
                  </div>
                </div>
              )}

              {paymentMethod === 'netbanking' && (
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1.5">Select Bank</label>
                  <select value={selectedBank} onChange={(e) => setSelectedBank(e.target.value)}
                    className="w-full px-4 py-2.5 border border-gray-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 transition">
                    <option value="">Choose your bank</option>
                    {BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
                  </select>
                </div>
              )}

              {error && <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3"><p className="text-red-700 text-sm">{error}</p></div>}

              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 py-3 border border-gray-300 text-gray-700 font-medium rounded-xl hover:bg-gray-50 transition">Back</button>
                <button ref={confirmBtnRef} onClick={handleConfirm} disabled={!canConfirm() || processing}
                  className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition">
                  {processing ? 'Processing...' : 'Confirm Payment'}
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="py-10 flex flex-col items-center">
              <div className="animate-spin h-12 w-12 border-4 border-emerald-200 border-t-emerald-600 rounded-full mb-4" />
              <p className="text-gray-700 font-medium">Processing payment...</p>
              <p className="text-gray-400 text-sm mt-1">Please do not close this window</p>
            </div>
          )}

          {step === 4 && result && (
            <div className="space-y-5">
              <div className="text-center">
                <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-3">
                  <svg className="w-7 h-7 text-emerald-600" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <p className="text-2xl font-bold text-gray-900">{fmt(result.amount)}</p>
                <p className="text-sm text-gray-500 mt-1">Added to wallet successfully</p>
              </div>
              <div className="bg-gray-50 rounded-xl p-4 space-y-3 text-sm">
                <div className="flex justify-between"><span className="text-gray-500">Payment Method</span><span className="font-medium text-gray-900 capitalize">{result.payment_method === 'netbanking' ? 'Net Banking' : result.payment_method}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">Reference ID</span><span className="font-mono font-medium text-gray-900">{result.reference_id}</span></div>
                <div className="flex justify-between"><span className="text-gray-500">New Balance</span><span className="font-semibold text-emerald-700">{fmt(result.new_balance)}</span></div>
              </div>
              <button onClick={onClose} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl transition">Done</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
