import { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

function getTrustBadgeColor(label) {
  if (label === 'Trusted Payer') return 'bg-emerald-100 text-emerald-700 border-emerald-200';
  if (label === 'Building Trust') return 'bg-amber-100 text-amber-700 border-amber-200';
  return 'bg-gray-100 text-gray-600 border-gray-200';
}

export default function Upload() {
  const [buyers, setBuyers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [fetchingBuyers, setFetchingBuyers] = useState(true);
  const [showPreview, setShowPreview] = useState(true);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadedInvoice, setUploadedInvoice] = useState(null);

  const [form, setForm] = useState({
    invoice_number: '',
    buyer_gst: '',
    amount: '',
    due_date: '',
    irn: '',
    recourse_type: 'non_recourse'
  });

  const [fileDoc, setFileDoc] = useState(null);
  const formRef = useRef(null);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetch(`${API_URL}/api/buyers`)
      .then(r => r.ok ? r.json() : [])
      .then(data => {
        setBuyers(data);
        setFetchingBuyers(false);
      })
      .catch(() => {
        toast.error('Failed to load buyers');
        setFetchingBuyers(false);
      });
  }, []);

  const selectedBuyer = buyers.find(b => b.gst_number === form.buyer_gst);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(prev => ({ ...prev, [name]: value }));
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file && file.size > 5 * 1024 * 1024) {
      toast.error('File size must be under 5MB');
      e.target.value = '';
      return;
    }
    setFileDoc(file);
  };

  const resetForm = () => {
    setUploadSuccess(false);
    setUploadedInvoice(null);
    setForm({ invoice_number: '', buyer_gst: '', amount: '', due_date: '', irn: '', recourse_type: 'non_recourse' });
    setFileDoc(null);
    const fileInput = document.getElementById('invoice-doc');
    if (fileInput) fileInput.value = '';
  };

  const doSubmit = async () => {
    if (!form.invoice_number.trim()) return toast.error('Invoice number required');
    if (!form.buyer_gst) return toast.error('Select a buyer');
    if (!form.amount || parseFloat(form.amount) <= 0) return toast.error('Valid amount required');
    if (!form.due_date) return toast.error('Due date required');
    if (!fileDoc) return toast.error('Invoice document (PDF/Image) is mandatory');

    setLoading(true);

    const formData = new FormData();
    formData.append('invoice_number', form.invoice_number.trim());
    formData.append('buyer_gst', form.buyer_gst);
    formData.append('amount', form.amount);
    formData.append('due_date', form.due_date);
    formData.append('irn', form.irn);
    formData.append('recourse_type', form.recourse_type);
    formData.append('document', fileDoc);

    try {
      const res = await fetch(`${API_URL}/api/invoices`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });

      const data = await res.json();

      if (res.ok) {
        toast.success(data.message || 'Invoice uploaded successfully');
        setUploadedInvoice(data);
        setUploadSuccess(true);

        if (data.buyer_confirmation_token) {
          const confirmUrl = `${window.location.origin}/buyer-confirm/${data.buyer_confirmation_token}`;
          toast(
            <div className="text-sm">
              <p className="font-semibold mb-1">Buyer confirmation required!</p>
              <p className="text-xs text-gray-600 mb-2">Share this link with {data.buyer_name}:</p>
              <code className="block bg-gray-100 p-1 rounded text-xs break-all">{confirmUrl}</code>
            </div>,
            { duration: 10000 }
          );
        }
      } else if (res.status === 409) {
        toast.error(data.error + (data.details ? `: ${data.details}` : ''));
      } else {
        toast.error(data.error || 'Upload failed');
      }
    } catch (err) {
      toast.error('Network error. Is backend running?');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    doSubmit();
  };

  const handleButtonClick = () => {
    doSubmit();
  };

  const fmt = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="bg-white border-b border-gray-200 mb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <h1 className="text-3xl font-bold text-gray-900">Upload Invoice</h1>
          <p className="text-gray-500 mt-1">Submit for verification with fraud protection</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        {uploadSuccess && (
          <div className="mb-8 bg-emerald-50 border border-emerald-200 rounded-xl p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center shrink-0">
                <svg className="w-6 h-6 text-emerald-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <div className="flex-1">
                <h2 className="text-lg font-bold text-emerald-800">Invoice Uploaded Successfully!</h2>
                <p className="text-emerald-700 mt-1">
                  Your invoice <span className="font-semibold">{uploadedInvoice?.invoice_number || form.invoice_number}</span> has been submitted and is pending verification.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button onClick={resetForm} className="px-4 py-2 bg-emerald-600 text-white rounded-lg text-sm font-medium hover:bg-emerald-700 transition">
                    Upload Another Invoice
                  </button>
                  <Link to="/dashboard" className="px-4 py-2 bg-white border border-emerald-300 text-emerald-700 rounded-lg text-sm font-medium hover:bg-emerald-50 transition">
                    Go to Dashboard →
                  </Link>
                </div>
                <p className="text-xs text-emerald-600 mt-3">
                  Status: <span className="font-semibold uppercase tracking-wide">Pending</span> — Admin will review shortly.
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2">
            {!uploadSuccess && (
              <form ref={formRef} onSubmit={handleSubmit} className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 space-y-6">

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Invoice Document <span className="text-red-500">*</span>
                  </label>
                  <div className="border-2 border-dashed border-gray-300 rounded-xl p-6 text-center hover:border-emerald-400 transition">
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={handleFileChange}
                      className="hidden"
                      id="invoice-doc"
                    />
                    <label htmlFor="invoice-doc" className="cursor-pointer">
                      {fileDoc ? (
                        <div className="text-emerald-600 font-medium">
                          <svg className="w-8 h-8 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          {fileDoc.name} ({(fileDoc.size / 1024).toFixed(0)} KB)
                        </div>
                      ) : (
                        <div className="text-gray-500">
                          <svg className="w-8 h-8 mx-auto mb-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                          </svg>
                          Click to upload PDF or Image (Max 5MB)
                        </div>
                      )}
                    </label>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Invoice Number <span className="text-red-500">*</span></label>
                    <input type="text" name="invoice_number" value={form.invoice_number} onChange={handleChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none" placeholder="INV-2024-001" required />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">E-Invoice IRN (Optional)</label>
                    <input type="text" name="irn" value={form.irn} onChange={handleChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none" placeholder="50-64 character alphanumeric" maxLength={64} />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Buyer Name <span className="text-red-500">*</span></label>
                  <select name="buyer_gst" value={form.buyer_gst} onChange={handleChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none" required disabled={fetchingBuyers}>
                    <option value="">-- Select registered buyer --</option>
                    {buyers.map(b => (
                      <option key={b.id} value={b.gst_number}>
                        {b.company_name} {b.category ? `(${b.category.toUpperCase()})` : ''} — GST: {b.gst_number} [{b.trust_label}]
                      </option>
                    ))}
                  </select>
                </div>

                {/* NEW: Recourse type selection */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Recourse Type <span className="text-red-500">*</span></label>
                  <div className="grid grid-cols-2 gap-4">
                    <label className={`border rounded-xl p-4 cursor-pointer transition ${form.recourse_type === 'non_recourse' ? 'border-emerald-500 bg-emerald-50' : 'border-gray-200 hover:border-gray-300'}`}>
                      <input type="radio" name="recourse_type" value="non_recourse" checked={form.recourse_type === 'non_recourse'} onChange={handleChange} className="sr-only" />
                      <div className="font-medium text-gray-900">Non-Recourse</div>
                      <div className="text-xs text-gray-500 mt-1">MSME not liable if buyer defaults. Higher yield for investors.</div>
                    </label>
                    <label className={`border rounded-xl p-4 cursor-pointer transition ${form.recourse_type === 'recourse' ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-gray-300'}`}>
                      <input type="radio" name="recourse_type" value="recourse" checked={form.recourse_type === 'recourse'} onChange={handleChange} className="sr-only" />
                      <div className="font-medium text-gray-900">Recourse</div>
                      <div className="text-xs text-gray-500 mt-1">MSME backs the debt if buyer defaults. Lower yield (−2%, floor 6%).</div>
                    </label>
                  </div>
                </div>

                <div className="grid md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Amount (₹) <span className="text-red-500">*</span></label>
                    <input type="number" name="amount" value={form.amount} onChange={handleChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none" placeholder="50000" min="1000" step="0.01" required />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">Due Date <span className="text-red-500">*</span></label>
                    <input type="date" name="due_date" value={form.due_date} onChange={handleChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none" required />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input type="checkbox" id="preview" checked={showPreview} onChange={(e) => setShowPreview(e.target.checked)} className="w-4 h-4 text-emerald-600 rounded" />
                  <label htmlFor="preview" className="text-sm text-gray-600">Show live preview</label>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    onClick={handleButtonClick}
                    disabled={loading}
                    className="px-6 py-3 bg-emerald-600 text-white font-medium rounded-lg hover:bg-emerald-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {loading ? 'Uploading...' : 'Submit Invoice'}
                  </button>
                </div>
              </form>
            )}
          </div>

          {!uploadSuccess && showPreview && (
            <div className="lg:col-span-1">
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 sticky top-24">
                <h3 className="text-lg font-bold text-gray-900 mb-4">Security Preview</h3>
                <div className="space-y-4">
                  <div>
                    <p className="text-xs text-gray-400 uppercase">Invoice #</p>
                    <p className="font-semibold">{form.invoice_number || '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 uppercase">Buyer</p>
                    <p className="font-semibold">{selectedBuyer?.company_name || '—'}</p>
                    {selectedBuyer && (
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border mt-1 ${getTrustBadgeColor(selectedBuyer.trust_label)}`}>
                        {selectedBuyer.trust_label}
                      </span>
                    )}
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 uppercase">Amount</p>
                    <p className="font-semibold text-emerald-600 text-lg">{form.amount ? fmt(form.amount) : '—'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 uppercase">Recourse Type</p>
                    <p className="font-semibold">
                      {form.recourse_type === 'recourse' ? (
                        <span className="text-blue-600">Recourse (−2% yield, floor 6%)</span>
                      ) : (
                        <span className="text-gray-700">Non-Recourse (standard yield)</span>
                      )}
                    </p>
                  </div>

                  {selectedBuyer && (
                    <>
                      <div className="h-px bg-gray-100" />
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
                        <p className="text-xs font-medium text-amber-800 uppercase mb-1">Risk Assessment</p>
                        <p className="text-sm text-amber-700">
                          Credit Score: <span className="font-bold">{selectedBuyer.credit_score || 'N/A'}/100</span>
                        </p>
                        <p className="text-sm text-amber-700">
                          Risk Level: <span className={`font-bold ${(100 - (selectedBuyer.credit_score || 80)) > 40 ? 'text-red-600' : (100 - (selectedBuyer.credit_score || 80)) > 20 ? 'text-amber-600' : 'text-emerald-600'}`}>
                            {(100 - (selectedBuyer.credit_score || 80)) > 40 ? 'HIGH' : (100 - (selectedBuyer.credit_score || 80)) > 20 ? 'MEDIUM' : 'LOW'}
                          </span>
                        </p>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}