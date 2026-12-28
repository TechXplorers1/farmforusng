import React, { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  CheckCircle, XCircle, Clock, ShoppingBag, Package,
  ShieldCheck, RefreshCw, Calendar, Crown
} from 'lucide-react';
import { api } from '../services/api';
import { useCart } from '../context/CartContext';

export default function PaystackCallback() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { clearCart } = useCart();

  const reference = searchParams.get('reference') || searchParams.get('trxref') || '';
  const initialType = searchParams.get('type') || 'order';
  const initialTargetId = searchParams.get('targetId') || '';

  const [status, setStatus] = useState(reference ? 'VERIFYING' : 'FAILED');
  const [orderType, setOrderType] = useState(initialType);
  const [targetId, setTargetId] = useState(initialTargetId);
  const [paymentInfo, setPaymentInfo] = useState(null);
  const [errorReason, setErrorReason] = useState(
    reference ? '' : 'Missing Paystack transaction reference in callback URL.'
  );

  useEffect(() => {
    if (!reference) return;

    let cancelled = false;
    const verifyTransaction = async () => {
      try {
        const res = await api.verifyPaystackPayment(reference);
        if (cancelled) return;

        if (res.orderType) setOrderType(res.orderType);
        if (res.targetId) setTargetId(res.targetId);

        if (res.isPaid || res.status === 'SUCCESS') {
          setPaymentInfo(res);
          setStatus('SUCCESS');
          const resolvedType = res.orderType || initialType;
          if (resolvedType === 'order') {
            clearCart?.();
          } else if (resolvedType === 'farm_booking') {
            sessionStorage.removeItem('pendingFarmBooking');
          }
        } else if (res.status === 'FAILED') {
          setErrorReason(res.message || 'Transaction was declined or cancelled on Paystack.');
          setStatus('FAILED');
        } else {
          setStatus('PENDING');
        }
      } catch (err) {
        if (cancelled) return;
        setErrorReason(err.message || 'Could not verify transaction with Paystack.');
        setStatus('FAILED');
      }
    };

    verifyTransaction();
    return () => { cancelled = true; };
  }, [reference]);

  const isSuccess = status === 'SUCCESS';
  const isFailed = status === 'FAILED';
  const isVerifying = status === 'VERIFYING' || status === 'PENDING';

  return (
    <div className="min-h-screen py-10 sm:py-16 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto flex items-center justify-center font-sans">
      <div className="w-full bg-white/85 backdrop-blur-md border border-white/80 p-6 sm:p-10 rounded-3xl shadow-2xl text-center relative overflow-hidden">
        <div
          className={`absolute top-0 right-0 -mr-16 -mt-16 w-56 h-56 rounded-full blur-3xl pointer-events-none opacity-40 ${
            isSuccess ? 'bg-emerald-400' : isFailed ? 'bg-rose-400' : 'bg-sky-400'
          }`}
        />

        {isVerifying && (
          <div className="space-y-6 relative z-10 py-6">
            <div className="w-20 h-20 bg-sky-50 border border-sky-100 rounded-3xl flex items-center justify-center mx-auto shadow-xl shadow-sky-500/10 text-[#09a5db]">
              <Clock size={40} className="animate-spin" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-800 font-headings">
                Verifying Payment with Paystack...
              </h1>
              <p className="text-slate-500 text-xs mt-1 max-w-sm mx-auto">
                Confirming your Naira payment directly with Paystack servers. Please keep this tab open.
              </p>
            </div>
            {reference && (
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs font-mono text-slate-600 inline-block">
                Reference: <strong>{reference}</strong>
              </div>
            )}
          </div>
        )}

        {isSuccess && (
          <div className="space-y-6 relative z-10 animate-fade-in">
            <div className="inline-flex items-center gap-2 bg-sky-50 text-[#09a5db] border border-sky-200/80 px-4 py-1.5 rounded-full text-xs font-bold font-headings shadow-xs">
              <span className="w-5 h-5 rounded-full bg-[#09a5db] text-white flex items-center justify-center text-[10px] font-black">
                P
              </span>
              <span>Verified by Paystack</span>
            </div>

            <div className="w-20 h-20 bg-emerald-50 border border-emerald-100 rounded-3xl flex items-center justify-center mx-auto shadow-xl shadow-emerald-500/20 text-emerald-600">
              <CheckCircle size={44} className="stroke-[2.5]" />
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-800 font-headings tracking-tight">
                {orderType === 'farm_booking'
                  ? 'Farm Visit Booking Confirmed!'
                  : orderType === 'farm_subscription'
                  ? 'Farm Plan Activated!'
                  : 'Payment Successful!'}
              </h1>
              <p className="text-slate-500 text-sm mt-1 max-w-md mx-auto">
                {orderType === 'farm_booking'
                  ? 'Your farm tour reservation has been paid via Paystack and confirmed.'
                  : orderType === 'farm_subscription'
                  ? 'Your vendor farm listing plan is now active and published to customers.'
                  : 'Your fresh produce order has been paid via Paystack and confirmed.'}
              </p>
            </div>

            <div className="bg-slate-50/90 border border-slate-200/80 rounded-2xl p-5 text-left text-xs font-medium space-y-3 shadow-inner">
              {targetId && (
                <div className="flex flex-wrap justify-between items-center gap-2 py-1 border-b border-slate-200/60">
                  <span className="text-slate-500">
                    FarmForUs {orderType === 'farm_booking' ? 'Booking' : orderType === 'farm_subscription' ? 'Subscription' : 'Order'} ID:
                  </span>
                  <span className="font-mono font-bold text-slate-800 text-sm">{targetId}</span>
                </div>
              )}
              <div className="flex flex-wrap justify-between items-center gap-2 py-1 border-b border-slate-200/60">
                <span className="text-slate-500">Paystack Reference:</span>
                <span className="font-mono font-bold text-[#09a5db] text-xs">{reference}</span>
              </div>
              {paymentInfo?.amount > 0 && (
                <div className="flex flex-wrap justify-between items-center gap-2 py-1 border-b border-slate-200/60">
                  <span className="text-slate-500">Amount Paid:</span>
                  <span className="font-bold text-slate-800 text-sm font-sans">
                    ₦{Number(paymentInfo.amount).toLocaleString('en-NG', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center pt-1">
                <span className="text-slate-500">Payment Status:</span>
                <span className="bg-emerald-100 text-emerald-800 font-bold px-2.5 py-0.5 rounded-full text-[11px] font-mono uppercase">
                  Paid ({paymentInfo?.channel || 'Paystack'})
                </span>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              {orderType === 'farm_booking' ? (
                <button
                  type="button"
                  onClick={() => navigate('/visit-farms')}
                  className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer font-headings"
                >
                  <Calendar size={16} /> View My Bookings
                </button>
              ) : orderType === 'farm_subscription' ? (
                <button
                  type="button"
                  onClick={() => navigate('/profile?tab=farm_subscription')}
                  className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer font-headings"
                >
                  <Crown size={16} /> Go to Farm Subscription
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => navigate(`/order/${targetId}`)}
                  className="flex-1 bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer font-headings"
                >
                  <Package size={16} /> Track Live Delivery
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('/marketplace')}
                className="flex-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer font-headings shadow-xs"
              >
                <ShoppingBag size={16} className="text-emerald-600" /> Continue Shopping
              </button>
            </div>

            <p className="text-[11px] text-slate-400 flex items-center justify-center gap-1">
              <ShieldCheck size={13} className="text-emerald-500" />
              Payment confirmed securely via Paystack API verification.
            </p>
          </div>
        )}

        {isFailed && (
          <div className="space-y-6 relative z-10 animate-fade-in">
            <div className="w-20 h-20 bg-rose-50 border border-rose-100 rounded-3xl flex items-center justify-center mx-auto shadow-xl shadow-rose-500/10 text-rose-600">
              <XCircle size={44} className="stroke-[2.5]" />
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-800 font-headings tracking-tight">
                Payment Not Completed
              </h1>
              <p className="text-rose-600 text-sm mt-1 max-w-md mx-auto font-medium">
                {errorReason || 'Transaction was not completed on Paystack.'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    orderType === 'farm_booking'
                      ? '/farm-checkout'
                      : orderType === 'farm_subscription'
                      ? '/profile?tab=farm_subscription'
                      : '/checkout'
                  )
                }
                className="flex-1 bg-[#09a5db] hover:bg-[#0789b7] text-white font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all shadow-lg flex items-center justify-center gap-2 cursor-pointer font-headings"
              >
                <RefreshCw size={15} /> Try Again with Paystack
              </button>

              <button
                type="button"
                onClick={() => navigate('/')}
                className="flex-1 bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 font-bold py-3.5 px-5 rounded-2xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer font-headings"
              >
                Return Home
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
