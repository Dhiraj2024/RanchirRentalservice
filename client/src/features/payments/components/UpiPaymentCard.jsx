import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Copy, ExternalLink, Smartphone } from 'lucide-react';
import { z } from 'zod';
import { api } from '../../../services/api.js';

const utrSchema = z
  .string()
  .trim()
  .regex(/^\d{12}$/, 'UTR must be exactly 12 numeric digits');

export function UpiPaymentCard({ amount, referenceCode, onSubmitUtr, submitting = false, serverError = '' }) {
  const [utr, setUtr] = useState('');
  const [localError, setLocalError] = useState('');
  const [copied, setCopied] = useState(false);

  const { data: upi } = useQuery({
    queryKey: ['payments', 'upi-details'],
    queryFn: async () => (await api.get('/payments/upi-details')).data.data
  });

  const upiId = upi?.upiId || '';
  const upiName = upi?.upiName || 'Ranchi Rental Service';
  const upiUri = upiId
    ? `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(upiName)}&am=${encodeURIComponent(
        String(amount)
      )}&cu=INR&tn=${encodeURIComponent(referenceCode || 'RRS')}`
    : '';

  const copyUpiId = async () => {
    if (!upiId) return;
    await navigator.clipboard.writeText(upiId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setLocalError('');
    const parsed = utrSchema.safeParse(utr);
    if (!parsed.success) {
      setLocalError(parsed.error.errors[0].message);
      return;
    }
    onSubmitUtr(parsed.data);
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-lg font-bold text-slate-900">Direct UPI Payment</h3>
          <p className="text-xs text-slate-500">
            Supports Google Pay, PhonePe, Paytm &amp; any BHIM UPI app
          </p>
        </div>
        <div className="text-right">
          <span className="text-xs text-slate-500 block">Amount Payable</span>
          <span className="text-2xl font-extrabold text-brand-700">
            ₹{Number(amount).toLocaleString('en-IN')}
          </span>
        </div>
      </div>

      <div className="grid sm:grid-cols-2 gap-5 items-center">
        <div className="flex flex-col items-center justify-center p-4 bg-slate-50 rounded-xl border border-slate-200">
          {upiUri ? (
            <QRCodeSVG value={upiUri} size={180} includeMargin />
          ) : (
            <div className="w-[180px] h-[180px] flex items-center justify-center text-xs text-slate-500 text-center">
              Configure ADMIN_UPI_ID in server .env to render QR
            </div>
          )}
          <span className="text-xs text-slate-500 mt-2">Scan with any UPI app</span>
        </div>

        <div className="space-y-3 text-sm">
          <div>
            <span className="text-xs text-slate-500 block">Receiver Name</span>
            <span className="font-semibold text-slate-900">{upiName}</span>
          </div>
          <div>
            <span className="text-xs text-slate-500 block">UPI ID</span>
            <div className="flex items-center gap-2 mt-0.5">
              <code className="px-2.5 py-1 rounded bg-slate-100 text-slate-800 text-xs font-mono">
                {upiId || 'Not configured'}
              </code>
              {upiId && (
                <button
                  type="button"
                  onClick={copyUpiId}
                  className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline"
                >
                  {copied ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              )}
            </div>
          </div>

          {upiUri && (
            <a
              href={upiUri}
              className="inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition"
            >
              <Smartphone className="w-4 h-4" />
              Pay via UPI App
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs sm:text-sm text-amber-950">
        <strong>
          Please go to your UPI Transaction History, copy the 12-digit UTR number of your successful
          payment, and paste it here to submit your payment for admin approval.
        </strong>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label className="block text-sm font-semibold text-slate-800 mb-1">
            12-Digit UTR / Reference Number *
          </label>
          <input
            type="text"
            inputMode="numeric"
            maxLength={12}
            required
            value={utr}
            onChange={(e) => {
              setUtr(e.target.value.replace(/\D/g, '').slice(0, 12));
              setLocalError('');
            }}
            placeholder="e.g. 432198765432"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm tracking-widest font-mono focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
          {(localError || serverError) && (
            <p className="text-xs text-red-600 mt-1">{localError || serverError}</p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm disabled:opacity-60"
        >
          {submitting ? 'Submitting UTR...' : 'Submit Payment UTR for Verification'}
        </button>
      </form>
    </div>
  );
}
