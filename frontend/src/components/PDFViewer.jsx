import { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';

const API_URL = 'http://localhost:5001';

export default function PDFViewer({ invoiceId, onClose }) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('token');

  useEffect(() => {
    fetchDoc();
  }, [invoiceId]);

  const fetchDoc = async () => {
    try {
      const res = await fetch(`${API_URL}/api/invoices/${invoiceId}/document`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        setDoc(await res.json());
      } else {
        toast.error('No document found for this invoice');
      }
    } catch {
      toast.error('Failed to load document');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b">
          <div>
            <h3 className="font-semibold text-gray-900">Invoice Document</h3>
            <p className="text-xs text-gray-500">{doc?.file_name || 'Loading...'}</p>
          </div>
          <div className="flex items-center gap-2">
            {doc?.file_url && (
              <a
                href={doc.file_url}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-emerald-600 hover:underline font-medium"
              >
                Open in New Tab ↗
              </a>
            )}
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-lg transition"
            >
              <svg className="w-5 h-5 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* Viewer */}
        <div className="flex-1 bg-gray-100 overflow-hidden">
          {loading ? (
            <div className="h-full flex items-center justify-center">
              <div className="animate-spin h-8 w-8 border-b-2 border-emerald-600 rounded-full" />
            </div>
          ) : doc?.file_url ? (
            <iframe
              src={doc.file_url}
              className="w-full h-full"
              title="Invoice Document"
            />
          ) : (
            <div className="h-full flex items-center justify-center text-gray-500">
              No document available
            </div>
          )}
        </div>
      </div>
    </div>
  );
}