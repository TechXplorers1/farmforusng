import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { formatTelHref, formatWhatsAppHref } from '../utils/contactAndEarnings';
import {
  CheckCircle, MapPin, Calendar, Clock, Users, ArrowRight,
  ShieldCheck, AlertTriangle, Zap, Check, Store, Phone, MessageCircle, Banknote, CreditCard, Loader, ChevronRight, Tent, Smartphone
} from 'lucide-react';

// ─── Paystack Config ──────────────────────────────────────────────────────────
const PAYSTACK_METHODS = [
  { label: 'Bank Transfer',  color: '#09a5db', abbr: 'NIP'   },
  { label: 'Debit Cards',    color: '#011b33', abbr: 'CARD'  },
  { label: 'USSD Banking',   color: '#0d9488', abbr: '*737#' },
  { label: 'OPay / PalmPay', color: '#16a34a', abbr: 'PAY'   },
];

// ─── Farm Booking Confirmation Page ───────────────────────────────────────────
export default function FarmCheckout() {
  const { user, userProfile, loading } = useAuth();
  const navigate = useNavigate();

  const [booking, setBooking] = React.useState(null);
  const [selectedPayment, setSelectedPayment] = React.useState('Paystack (Card, Transfer & USSD)');
  const [isProcessing, setIsProcessing] = React.useState(false);
  const [paystackLoading, setPaystackLoading] = React.useState(false);
  const [paystackError, setPaystackError] = React.useState('');
  const [bookingSuccess, setBookingSuccess] = React.useState(false);

  React.useEffect(() => {
    if (!loading && !user) {
      navigate('/auth?redirect=farm-checkout');
    }
  }, [user, loading, navigate]);

  React.useEffect(() => {
    const raw = sessionStorage.getItem('pendingFarmBooking');
    if (!raw) {
      navigate('/visit-farms');
      return;
    }
    try {
      setBooking(JSON.parse(raw));
    } catch {
      navigate('/visit-farms');
    }
  }, [navigate]);

  if (loading || !booking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!user) return null;

  const PAYMENT_METHODS = [
    {
      id: 'paystack',
      name: 'Paystack (Card, Transfer & USSD)',
      icon: CreditCard,
      desc: 'Instant Bank Transfer, Debit Cards (Verve/Mastercard), USSD & OPay/PalmPay via Paystack',
      badge: 'Fast & Secure',
      isPaystack: true
    },
    {
      id: 'cod',
      name: 'Cash on Visit',
      icon: Banknote,
      desc: 'Pay cash at the farm on your visit day',
    },
  ];

  const handlePaystackPayment = async () => {
    setPaystackError('');
    setPaystackLoading(true);

    try {
      const bookingId = `book_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const customerPhone = userProfile?.phone || userProfile?.phoneNumber || user?.phoneNumber || '';

      const payload = {
        orderType: 'farm_booking',
        bookingId,
        farmId: booking.farmId || booking.id,
        farmName: booking.farmName,
        vendorId: booking.vendorId || booking.ownerId,
        vendorName: booking.vendorName,
        customerId: user.uid,
        customerName: userProfile?.displayName || user?.displayName || 'Customer',
        customerEmail: user.email || userProfile?.email || '',
        customerPhone,
        date: booking.date,
        visitorsCount: booking.visitorsCount || 1,
        totalAmount: booking.totalAmount || 0,
        includeStay: booking.includeStay || false,
        accommodationTitle: booking.accommodationTitle || ''
      };

      const res = await api.initiatePaystackPayment(payload);
      if (res && res.success && res.authorizationUrl) {
        window.location.href = res.authorizationUrl;
      } else {
        throw new Error(res?.message || res?.error || 'Could not initiate Paystack checkout.');
      }
    } catch (err) {
      console.error('Paystack farm booking payment failed:', err);
      setPaystackError(err.message || 'Failed to connect to Paystack gateway. Please try again.');
      setPaystackLoading(false);
    }
  };


  const commitBookingToDatabase = async (paymentMethod, paymentId = '') => {
    const finalBookingData = {
      ...booking,
      userId: user.uid,
      customerId: user.uid,
      userName: userProfile?.displayName || user?.displayName || 'Customer',
      customerName: userProfile?.displayName || user?.displayName || 'Customer',
      userEmail: user.email,
      customerEmail: user.email,
      userPhone: userProfile?.phone || userProfile?.phoneNumber || user?.phoneNumber || '',
      customerPhone: userProfile?.phone || userProfile?.phoneNumber || user?.phoneNumber || '',
      visitDate: booking.date,
      date: booking.date,
      guests: booking.visitorsCount || 1,
      visitorsCount: booking.visitorsCount || 1,
      totalPrice: booking.totalAmount || 0,
      totalAmount: booking.totalAmount || 0,
      paymentMethod,
      paymentId,
      status: 'confirmed'
    };

    const res = await api.createFarmBooking(finalBookingData);
    return res.bookingId;
  };

  const handleConfirmCOD = async () => {
    try {
      setIsProcessing(true);
      await commitBookingToDatabase('Cash on Visit');
      sessionStorage.removeItem('pendingFarmBooking');
      setBookingSuccess(true);
    } catch (err) {
      console.error('Farm booking failed:', err);
      alert('Failed to confirm booking. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirm = () => {
    if (selectedPayment === 'Cash on Visit' || selectedPayment === 'Cash on Delivery') {
      handleConfirmCOD();
    } else {
      handlePaystackPayment();
    }
  };

  const canConfirm = !isProcessing && !paystackLoading;
  const isPaystack = selectedPayment === 'Paystack (Card, Transfer & USSD)';


  // ── Success Screen ────────────────────────────────────────────────────────
  if (bookingSuccess) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="bg-white/80 backdrop-blur-md border border-white/60 rounded-3xl shadow-2xl shadow-emerald-950/[0.05] p-10 max-w-md w-full text-center">
          <div className="w-20 h-20 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg shadow-emerald-500/20">
            <CheckCircle className="text-emerald-500" size={42} />
          </div>
          <h1 className="text-2xl font-black font-headings text-slate-800 mb-2">Booking Confirmed!</h1>
          <p className="text-slate-500 text-sm mb-6">
            Your visit to <span className="font-bold text-emerald-700">{booking.farmName}</span> has been successfully booked.
          </p>

          <div className="bg-emerald-50/60 border border-emerald-100 rounded-2xl p-5 text-left space-y-3 mb-8">
            <div className="flex items-center gap-3 text-sm">
              <Calendar size={16} className="text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-slate-400 text-xs">Visit Date</p>
                <p className="font-bold text-slate-700">{booking.date}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Users size={16} className="text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-slate-400 text-xs">Visitors</p>
                <p className="font-bold text-slate-700">{booking.visitorsCount} person(s)</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <MapPin size={16} className="text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-slate-400 text-xs">Location</p>
                <p className="font-bold text-slate-700">{booking.location}</p>
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm">
              <Zap size={16} className="text-emerald-600 flex-shrink-0" />
              <div>
                <p className="text-slate-400 text-xs">Total Paid</p>
                <p className="font-bold text-emerald-700 text-base">₦{booking.totalAmount.toFixed(2)}</p>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => navigate('/visit-farms')}
              className="flex-1 py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm transition-all active:scale-95 shadow-lg shadow-emerald-600/20"
            >
              Browse More Farms
            </button>
            <button
              onClick={() => navigate('/profile')}
              className="flex-1 py-3 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all active:scale-95"
            >
              My Profile
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-6 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto">
      {/* Progress Stepper */}
      <div className="mb-6 sm:mb-10 bg-white/70 backdrop-blur-md border border-white/60 p-4 sm:p-6 rounded-3xl shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 md:gap-8">
          {[
            { label: 'Booking Details', desc: 'Select date & visitors' },
            { label: 'Payment', desc: 'Confirm your booking' },
            { label: 'Confirmation', desc: 'Visit slot secured!' }
          ].map((step, idx) => {
            const stepNum = idx + 1;
            const isActive = stepNum === 2;
            const isCompleted = stepNum < 2;
            return (
              <div key={idx} className="flex-1 w-full flex items-center gap-4 relative">
                <div className="relative flex items-center">
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center font-bold text-sm transition-all duration-300 ${isCompleted
                      ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-500/20'
                      : isActive
                        ? 'bg-emerald-800 text-white shadow-lg shadow-emerald-800/20'
                        : 'bg-slate-100 text-slate-400'
                    }`}>
                    {isCompleted ? <Check size={18} /> : stepNum}
                  </div>
                  {idx < 2 && (
                    <div className="hidden md:block absolute left-12 w-24 lg:w-44 h-[2px] bg-slate-100">
                      <div className={`h-full bg-emerald-500 transition-all duration-500 ${isCompleted ? 'w-full' : 'w-0'}`} />
                    </div>
                  )}
                </div>
                <div>
                  <p className={`font-semibold text-sm font-headings transition-colors ${isActive ? 'text-emerald-800 font-bold' : isCompleted ? 'text-emerald-600' : 'text-slate-500'}`}>
                    {step.label}
                  </p>
                  <p className="text-[11px] text-slate-400 font-normal">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Booking Summary */}
        <div className="lg:col-span-7 bg-white/70 backdrop-blur-md border border-white/60 p-6 md:p-8 rounded-3xl shadow-xl shadow-emerald-950/[0.02]">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center">
              <Tent className="text-emerald-600" size={18} />
            </div>
            <h2 className="text-xl font-bold font-headings text-slate-800">Booking Summary</h2>
          </div>

          {/* Farm Vendor Information Card */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-2xl p-4 mb-5 text-left space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-emerald-900 flex items-center gap-1.5 font-headings">
                <Store size={14} className="text-emerald-600" /> Farm Vendor Details
              </span>
              <span className="bg-emerald-600 text-white text-[9px] font-bold uppercase px-2 py-0.5 rounded-md font-mono shadow-2xs">
                Verified Host
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div>
                <span className="text-slate-400 font-medium block text-[10px]">Farm Name:</span>
                <span className="font-extrabold text-slate-800 font-headings text-sm">{booking.farmName}</span>
              </div>
              <div>
                <span className="text-slate-400 font-medium block text-[10px]">Farm Owner / Vendor:</span>
                <span className="font-bold text-slate-700">{booking.vendorName || booking.ownerName || 'Farm Host'}</span>
              </div>

              <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 bg-white/80 p-2.5 rounded-xl border border-emerald-100/60 mt-1">
                <div>
                  <span className="text-slate-400 font-bold uppercase tracking-wider block text-[9px] font-headings">Vendor Contact Phone:</span>
                  <span className="font-extrabold text-slate-800 font-mono text-xs">{booking.vendorPhone || booking.phone || 'Not provided'}</span>
                </div>
                {formatTelHref(booking.vendorPhone || booking.phone) && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={formatTelHref(booking.vendorPhone || booking.phone)}
                      className="p-1.5 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold transition-all text-[11px] flex items-center gap-1 cursor-pointer font-headings"
                      title="Call Farm Vendor"
                    >
                      <Phone size={11} /> Call Host
                    </a>
                    {formatWhatsAppHref(booking.vendorPhone || booking.phone) && (
                      <a
                        href={formatWhatsAppHref(booking.vendorPhone || booking.phone)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 px-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white font-bold transition-all text-[11px] flex items-center gap-1 cursor-pointer font-headings"
                        title="WhatsApp Farm Vendor"
                      >
                        <MessageCircle size={11} /> WhatsApp
                      </a>
                    )}
                  </div>
                )}
              </div>

              {booking.location && (
                <div className="sm:col-span-2 pt-1 border-t border-emerald-100">
                  <span className="text-slate-400 font-medium block text-[10px]">Farm Location Address:</span>
                  <p className="font-semibold text-emerald-900 flex items-center gap-1 truncate">
                    <MapPin size={12} className="text-emerald-600 shrink-0" />
                    {booking.location}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Farm Banner */}
          {booking.farmImage && (
            <div className="mb-5 rounded-2xl overflow-hidden h-40 border border-slate-100">
              <img
                src={booking.farmImage}
                alt={booking.farmName}
                className="w-full h-full object-cover"
                onError={e => { e.target.style.display = 'none'; }}
              />
            </div>
          )}

          {/* Booking Detail Card */}
          <div className="p-5 bg-white/40 border border-slate-100 rounded-2xl hover:bg-white/80 transition-all duration-300 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 bg-emerald-50 rounded-xl flex items-center justify-center flex-shrink-0">
                <Tent className="text-emerald-600" size={22} />
              </div>
              <div className="flex-grow min-w-0">
                <h3 className="font-bold text-base text-slate-800 font-headings">{booking.farmName}</h3>
                <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                  <MapPin size={11} /> {booking.location}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="bg-emerald-50/60 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-emerald-700 mb-1">
                  <Calendar size={13} />
                  <span className="text-[11px] font-bold uppercase tracking-wider">Visit Date</span>
                </div>
                <p className="font-bold text-slate-700 text-sm">{booking.date}</p>
              </div>
              <div className="bg-emerald-50/60 rounded-xl p-3">
                <div className="flex items-center gap-1.5 text-emerald-700 mb-1">
                  <Users size={13} />
                  <span className="text-[11px] font-bold uppercase tracking-wider">Visitors</span>
                </div>
                <p className="font-bold text-slate-700 text-sm">{booking.visitorsCount} person(s)</p>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 px-1">
              <span>Visit Farm Entry ({booking.visitorsCount || 1} Guests)</span>
              <span className="font-bold text-slate-700">₦{(Number(booking.costPerPerson) || 0) * (Number(booking.visitorsCount) || 1)}</span>
            </div>
            {booking.includeStay && Number(booking.accommodationPrice) > 0 && (
              <div className="flex items-center justify-between text-xs text-amber-900 bg-amber-50 p-2.5 rounded-xl border border-amber-200/80 font-medium">
                <span className="flex items-center gap-1 font-bold">🛖 Overnight Accommodation Stay</span>
                <span className="font-black">+₦{booking.accommodationPrice}</span>
              </div>
            )}
          </div>

          {/* Subtotal & Total */}
          <div className="mt-8 pt-6 border-t border-slate-100 space-y-3">
            <div className="flex justify-between text-sm text-slate-500 font-medium px-1">
              <span>Subtotal</span>
              <span>₦{booking.totalAmount.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-500 font-medium px-1">
              <span>Booking Fee</span>
              <span className="text-emerald-600 font-semibold uppercase tracking-wider">FREE</span>
            </div>
            <div className="flex justify-between items-center bg-emerald-50/30 p-4 rounded-2xl border border-emerald-100/50 mt-4">
              <span className="text-slate-700 font-bold text-sm">Total Amount Payable</span>
              <span className="text-2xl font-black text-emerald-800 font-sans">₦{booking.totalAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Right Column: Visitor Info & Payment */}
        <div className="lg:col-span-5 space-y-6">
          {/* Visitor Details */}
          <div className="bg-white/70 backdrop-blur-md border border-white/60 p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02]">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center">
                <Users className="text-emerald-600" size={18} />
              </div>
              <h2 className="text-lg font-bold font-headings text-slate-800">Visitor Information</h2>
            </div>
            <div className="p-4 bg-white/40 border border-slate-100 rounded-2xl space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Name</span>
                <span className="font-semibold text-slate-700">
                  {userProfile?.displayName || user?.displayName || 'Visitor'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Email</span>
                <span className="font-semibold text-slate-700 truncate ml-4">
                  {user?.email || '—'}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Farm</span>
                <span className="font-semibold text-slate-700">{booking.farmName}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-400">Visit Date</span>
                <span className="font-semibold text-slate-700">{booking.date}</span>
              </div>
            </div>
          </div>

          {/* Payment Method */}
          <div className="bg-white/70 backdrop-blur-md border border-white/60 p-6 rounded-3xl shadow-xl shadow-emerald-950/[0.02]">
            <div className="flex items-center gap-2 mb-5">
              <div className="w-8 h-8 bg-emerald-50 rounded-lg flex items-center justify-center">
                <CreditCard className="text-emerald-600" size={18} />
              </div>
              <h2 className="text-lg font-bold font-headings text-slate-800">Payment Method</h2>
            </div>

            <div className="space-y-3">
              {PAYMENT_METHODS.map((method) => {
                const isSelected = selectedPayment === method.name;
                return (
                  <div key={method.id}>
                    <button
                      onClick={() => { setSelectedPayment(method.name); setPaystackError(''); }}
                      className={`w-full flex items-center gap-4 p-4 rounded-2xl border-2 transition-all duration-300 text-left cursor-pointer ${
                        isSelected
                          ? method.id === 'paystack'
                            ? 'border-[#09a5db] bg-sky-50/40 animate-payment-heartbeat shadow-lg shadow-sky-900/10'
                            : 'border-emerald-500 bg-emerald-50/40 animate-payment-heartbeat shadow-lg shadow-emerald-500/10'
                          : method.id === 'paystack'
                          ? 'border-sky-200/80 hover:border-[#09a5db] hover:animate-payment-heartbeat bg-white/40 hover:bg-sky-50/20'
                          : 'border-slate-200 hover:border-emerald-400 hover:animate-payment-heartbeat bg-white/40 hover:bg-white/80'
                      }`}
                    >
                      <div className={`p-3 rounded-xl transition-all duration-300 ${
                        isSelected
                          ? method.id === 'paystack'
                            ? 'bg-[#011b33] text-[#00c3f7] animate-pulse'
                            : 'bg-emerald-600 text-white animate-pulse'
                          : method.id === 'paystack'
                          ? 'bg-sky-50 text-[#011b33]'
                          : 'bg-slate-50 text-slate-400'
                      }`}>
                        <method.icon size={20} />
                      </div>
                      <div className="flex-grow">
                        <div className="flex items-center gap-2">
                          <p className={`font-bold font-headings text-sm ${
                            isSelected
                              ? method.id === 'paystack'
                                ? 'text-[#011b33]'
                                : 'text-emerald-800'
                              : 'text-slate-800'
                          }`}>
                            {method.name}
                          </p>
                          {isSelected && (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-black font-headings uppercase tracking-widest animate-pulse ${
                              method.id === 'paystack'
                                ? 'bg-sky-100 text-[#011b33] border border-sky-300/60'
                                : 'bg-emerald-100 text-emerald-800 border border-emerald-300/60'
                            }`}>
                              Active Method
                            </span>
                          )}
                          {method.id === 'paystack' && !isSelected && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold bg-sky-50 text-[#011b33] border border-sky-200">
                              Instant Online
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">{method.desc}</p>
                      </div>
                      {isSelected ? (
                        <div className={`text-white p-1 rounded-full relative flex items-center justify-center ${
                          method.id === 'paystack' ? 'bg-[#09a5db]' : 'bg-emerald-500'
                        }`}>
                          <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                            method.id === 'paystack' ? 'bg-sky-400' : 'bg-emerald-400'
                          }`}></span>
                          <Check size={12} strokeWidth={3} className="relative z-10" />
                        </div>
                      ) : (
                        <ChevronRight size={14} className="text-slate-300" />
                      )}
                    </button>

                    {/* Paystack Expanded Panel */}
                    {method.id === 'paystack' && isSelected && (
                      <div className="mt-3 rounded-2xl border border-sky-200/90 bg-gradient-to-br from-sky-50/50 via-cyan-50/20 to-slate-50 p-4 space-y-4 shadow-inner text-left animate-fade-in">
                        <div>
                          <div className="flex items-center justify-between mb-3">
                            <p className="text-[10px] font-bold text-[#011b33] uppercase tracking-widest font-headings flex items-center gap-1.5">
                              <Zap size={12} className="text-[#09a5db] fill-[#09a5db]" />
                              Paystack Instant Payment Channels
                            </p>
                            <span className="bg-sky-100 text-[#011b33] text-[9px] font-extrabold px-2 py-0.5 rounded-full font-mono">
                              Hosted Checkout
                            </span>
                          </div>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            {PAYSTACK_METHODS.map((m) => (
                              <div
                                key={m.label}
                                className="flex flex-col items-center gap-1.5 bg-white/90 backdrop-blur-md border border-sky-100/80 rounded-xl p-2.5 shadow-xs"
                              >
                                <div
                                  className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-[10px] font-black shadow-xs"
                                  style={{ backgroundColor: m.color }}
                                >
                                  {m.abbr}
                                </div>
                                <span className="text-[10px] font-semibold text-slate-700 text-center leading-tight">
                                  {m.label}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Paystack Trust Seal */}
                        <div className="flex items-center gap-2.5 bg-white/90 border border-sky-100 rounded-xl p-3 shadow-xs">
                          <div className="w-8 h-8 rounded-lg bg-[#011b33] text-[#00c3f7] flex items-center justify-center font-black text-sm shrink-0 shadow-xs">
                            <ShieldCheck size={16} />
                          </div>
                          <div className="flex-grow min-w-0">
                            <p className="text-xs font-bold text-slate-800">Paystack Hosted Checkout</p>
                            <p className="text-[10px] text-slate-400 leading-tight">Virtual NUBAN Accounts · Verve / Mastercard · USSD (*737#) · OPay</p>
                          </div>
                          <div className="bg-[#09a5db] text-white text-[9px] font-black px-2 py-0.5 rounded tracking-wider">
                            SECURE
                          </div>
                        </div>

                        {/* Amount Preview */}
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#011b33] to-[#0b3b66] text-white rounded-xl px-4 py-3 shadow-md shadow-sky-950/20">
                          <div className="flex items-center gap-2">
                            <Zap size={14} className="text-[#00c3f7] fill-[#00c3f7]" />
                            <span className="text-xs font-bold font-headings">Total Payable via Paystack</span>
                          </div>
                          <span className="text-lg font-black font-sans">₦{booking.totalAmount.toFixed(2)}</span>
                        </div>

                        {paystackError && (
                          <div className="flex items-start gap-2 bg-rose-50 border border-rose-200 rounded-xl p-3">
                            <AlertTriangle size={14} className="text-rose-500 flex-shrink-0 mt-0.5" />
                            <p className="text-xs text-rose-600 font-medium leading-relaxed">{paystackError}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Confirm Button */}
            <button
              onClick={handleConfirm}
              disabled={!canConfirm}
              className={`w-full py-4 px-4 rounded-2xl font-bold transition-all duration-300 mt-6 active:scale-[0.98] shadow-lg flex items-center justify-center gap-2 cursor-pointer ${canConfirm
                  ? isPaystack
                    ? 'bg-gradient-to-r from-[#011b33] to-[#09a5db] hover:from-[#011326] hover:to-[#078fc0] text-white shadow-sky-900/20 hover:shadow-sky-900/30'
                    : 'bg-gradient-to-r from-emerald-700 to-emerald-800 hover:from-emerald-800 hover:to-emerald-900 text-white shadow-emerald-950/10 hover:shadow-emerald-950/20'
                  : 'bg-slate-100 text-slate-400 cursor-not-allowed border border-slate-200/50 shadow-none'
                }`}
            >
              {isProcessing || paystackLoading ? (
                <>
                  <Loader size={18} className="animate-spin" />
                  {paystackLoading ? 'Redirecting to Paystack Checkout…' : 'Confirming booking…'}
                </>
              ) : isPaystack ? (
                <>
                  <CreditCard size={16} className="text-[#00c3f7]" />
                  Pay ₦{booking.totalAmount.toFixed(2)} with Paystack
                </>
              ) : (
                <>
                  <CheckCircle size={16} />
                  Confirm Booking (Pay at Farm)
                </>
              )}
            </button>

            {isPaystack && (
              <p className="text-center text-[10px] text-slate-400 mt-3 flex items-center justify-center gap-1">
                <ShieldCheck size={12} className="text-[#09a5db]" />
                Secured by Paystack PCI-DSS encryption. Supports Cards, Bank Transfer & USSD.
              </p>
            )}

          </div>
        </div>
      </div>
    </div>
  );
}
