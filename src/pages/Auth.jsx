import React, { useState, useEffect } from 'react';
import {
  User, ArrowRight, ArrowLeft, Lock, Mail, Phone, ShoppingBag, Store,
  Bike, Eye, EyeOff, Loader2, KeyRound, CheckCircle2, Sparkles
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNavigate, useSearchParams } from 'react-router-dom';

export default function Auth() {
  const {
    user,
    login,
    register,
    requestPasswordReset,
    confirmPasswordReset,
    sendVerificationCode,
    verifyContactCode,
    loading
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const redirect = redirectParam ? (redirectParam.startsWith('/') ? redirectParam : `/${redirectParam}`) : '/';
  const initialModeParam = searchParams.get('mode');

  // Modes: 'login' | 'register' | 'forgot' | 'reset' | 'verify'
  const [mode, setMode] = useState(
    ['login', 'register', 'forgot', 'reset', 'verify'].includes(initialModeParam)
      ? initialModeParam
      : 'login'
  );
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: user?.email || '',
    phone: user?.phone || '',
    password: '',
    role: 'customer',
  });

  // Password recovery state
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Email / Phone verification state
  const [verifyChannel, setVerifyChannel] = useState('email'); // 'email' | 'phone'
  const [verifyEmail, setVerifyEmail] = useState(user?.email || '');
  const [verifyPhone, setVerifyPhone] = useState(user?.phone || '');
  const [verifyOtp, setVerifyOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [verifiedEmailDone, setVerifiedEmailDone] = useState(Boolean(user?.emailVerified));
  const [verifiedPhoneDone, setVerifiedPhoneDone] = useState(Boolean(user?.phoneVerified));

  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [devOtpPreview, setDevOtpPreview] = useState('');

  useEffect(() => {
    if (user?.email && !verifyEmail) setVerifyEmail(user.email);
    if (user?.phone && !verifyPhone) setVerifyPhone(user.phone);
    if (user?.emailVerified) setVerifiedEmailDone(true);
    if (user?.phoneVerified) setVerifiedPhoneDone(true);
  }, [user]);

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setStatusMessage('');
    setDevOtpPreview('');
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError('');
  };

  const handleLoginOrRegister = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login(formData.email, formData.password);
        navigate(redirect);
      } else {
        const fullName = `${formData.firstName.trim()} ${formData.lastName.trim()}`.trim() || 'User';
        const createdUser = await register(
          formData.email,
          formData.password,
          fullName,
          formData.role,
          formData.phone.trim()
        );
        setVerifyEmail(formData.email.trim().toLowerCase());
        setVerifyPhone(formData.phone.trim());
        setVerifyChannel('email');
        setVerifyOtp('');
        setOtpSent(true);
        setVerifiedEmailDone(Boolean(createdUser?.emailVerified));
        setVerifiedPhoneDone(Boolean(createdUser?.phoneVerified));
        setDevOtpPreview(createdUser?.verification?.devOtp || '');
        setStatusMessage(
          `Account created! Enter the 6-digit verification code for ${formData.email.trim().toLowerCase()} below, or verify later in your profile.`
        );
        setMode('verify');
      }
    } catch (err) {
      console.error('Keycloak Auth submit error:', err);
      setError(err.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setDevOtpPreview('');
    setSubmitting(true);

    try {
      const targetEmail = (recoveryEmail || formData.email).trim().toLowerCase();
      const res = await requestPasswordReset(targetEmail);
      setRecoveryEmail(targetEmail);
      setResetOtp('');
      setNewPassword('');
      setConfirmNewPassword('');
      setDevOtpPreview(res?.devOtp || '');
      setStatusMessage(res?.message || `Reset code dispatched to ${targetEmail}.`);
      setMode('reset');
    } catch (err) {
      setError(err.message || 'Unable to send password reset code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');

    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const targetEmail = recoveryEmail.trim().toLowerCase();
      const res = await confirmPasswordReset({
        email: targetEmail,
        otp: resetOtp.trim(),
        newPassword
      });
      setFormData((prev) => ({ ...prev, email: targetEmail, password: '' }));
      setDevOtpPreview('');
      setResetOtp('');
      setNewPassword('');
      setConfirmNewPassword('');
      setStatusMessage(res?.message || 'Password updated! Sign in with your new password.');
      setMode('login');
    } catch (err) {
      setError(err.message || 'Failed to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendVerificationCode = async () => {
    setError('');
    setStatusMessage('');
    setDevOtpPreview('');
    setSubmitting(true);
    try {
      const target = verifyChannel === 'phone' ? verifyPhone.trim() : verifyEmail.trim().toLowerCase();
      if (!target) {
        setError(verifyChannel === 'phone' ? 'Please enter a valid phone number.' : 'Please enter your email address.');
        setSubmitting(false);
        return;
      }
      const res = await sendVerificationCode({
        channel: verifyChannel,
        email: verifyEmail.trim().toLowerCase(),
        phone: verifyPhone.trim()
      });
      setOtpSent(true);
      setVerifyOtp('');
      setDevOtpPreview(res?.devOtp || '');
      setStatusMessage(res?.message || `Verification code sent to ${target}.`);
    } catch (err) {
      setError(err.message || 'Could not send verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyContactSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    setSubmitting(true);

    try {
      const target = verifyChannel === 'phone' ? verifyPhone.trim() : verifyEmail.trim().toLowerCase();
      const res = await verifyContactCode({
        channel: verifyChannel,
        target,
        email: verifyEmail.trim().toLowerCase(),
        phone: verifyPhone.trim(),
        otp: verifyOtp.trim()
      });
      setDevOtpPreview('');
      setVerifyOtp('');
      setOtpSent(false);
      if (verifyChannel === 'phone') {
        setVerifiedPhoneDone(true);
      } else {
        setVerifiedEmailDone(true);
      }
      setStatusMessage(res?.message || `${verifyChannel === 'phone' ? 'Phone' : 'Email'} verified successfully!`);
    } catch (err) {
      setError(err.message || 'Invalid verification code.');
    } finally {
      setSubmitting(false);
    }
  };

  const headerCopy = {
    login: {
      title: 'Welcome Back',
      subtitle: 'Sign in to access your FarmForUs account'
    },
    register: {
      title: 'Create Account',
      subtitle: 'Join FarmForUs and start your direct harvest journey'
    },
    forgot: {
      title: 'Forgot Password?',
      subtitle: 'Enter your registered email to receive a 6-digit recovery code'
    },
    reset: {
      title: 'Reset Password',
      subtitle: 'Enter your 6-digit verification code and choose a new password'
    },
    verify: {
      title: 'Verify Contact Details',
      subtitle: 'Confirm ownership of your email address or phone number via OTP'
    }
  }[mode];

  const handleGoogleSignIn = () => {
    setError('');
    const kcUrl = (import.meta.env.VITE_KEYCLOAK_URL || 'http://localhost:8180').replace(/\/+$/, '');
    const kcRealm = import.meta.env.VITE_KEYCLOAK_REALM || 'fresveg';
    const kcClientId = import.meta.env.VITE_KEYCLOAK_CLIENT_ID || 'fresveg';
    const redirectUri = `${window.location.origin}/auth`;
    const params = new URLSearchParams({
      client_id: kcClientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid profile email',
      kc_idp_hint: 'google'
    });
    window.location.href = `${kcUrl}/realms/${kcRealm}/protocol/openid-connect/auth?${params.toString()}`;
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-md w-full bg-white/75 backdrop-blur-md rounded-3xl shadow-xl border border-white overflow-hidden">
        <div className="p-5 sm:p-8 md:p-10">
          <div className="text-center mb-6 sm:mb-7">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-gray-900 tracking-tight mb-2">
              {headerCopy.title}
            </h2>
            <p className="text-gray-400 text-sm">
              {headerCopy.subtitle}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 bg-red-50 border border-red-200/60 rounded-2xl text-red-600 font-semibold text-xs text-left">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200/70 rounded-2xl text-emerald-800 font-semibold text-xs text-left flex items-start gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
              <span>{statusMessage}</span>
            </div>
          )}

          {devOtpPreview && (
            <div className="mb-5 p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs text-left">
              <p className="font-extrabold uppercase tracking-wider text-[10px] text-amber-700 mb-1">
                Development Verification Code Preview
              </p>
              <p className="font-medium">
                Use 6-digit OTP: <strong className="font-mono text-sm tracking-widest text-amber-950">{devOtpPreview}</strong>
              </p>
            </div>
          )}

          {/* LOGIN / REGISTER FORMS */}
          {(mode === 'login' || mode === 'register') && (
            <form className="space-y-4 text-left" onSubmit={handleLoginOrRegister}>
              {mode === 'register' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">First Name</label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input type="text" name="firstName" value={formData.firstName} onChange={handleChange} required className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm" placeholder="First name" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Last Name</label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                      <input type="text" name="lastName" value={formData.lastName} onChange={handleChange} required className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm" placeholder="Last name" />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input type="email" name="email" value={formData.email} onChange={handleChange} required className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm" placeholder="you@example.com" />
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Phone Number (For Delivery & OTP)</label>
                  <div className="relative">
                    <Phone className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                    <input type="tel" name="phone" value={formData.phone} onChange={handleChange} className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm" placeholder="e.g. +234 800 000 0000" />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setRecoveryEmail(formData.email);
                        switchMode('forgot');
                      }}
                      className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={formData.password}
                    onChange={handleChange}
                    required
                    minLength={6}
                    className="w-full pl-11 pr-11 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-emerald-600 p-1 transition-colors focus:outline-none"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2 pl-1">Select Account Type</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'customer', label: 'Customer', icon: ShoppingBag },
                      { id: 'vendor', label: 'Vendor', icon: Store },
                      { id: 'delivery_person', label: 'Delivery', icon: Bike }
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = formData.role === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFormData({ ...formData, role: opt.id })}
                          className={`p-3 border-2 rounded-2xl flex flex-col items-center gap-1.5 transition-all duration-300 ${
                            active
                              ? 'border-brand bg-brand-light/35 scale-[1.02] shadow-md shadow-brand/5'
                              : 'border-gray-200/80 hover:border-brand/40 bg-white'
                          }`}
                        >
                          <Icon size={18} className={active ? 'text-brand' : 'text-gray-400'} />
                          <span className={`font-extrabold text-[9px] uppercase tracking-wider ${active ? 'text-brand-dark' : 'text-gray-500'}`}>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <button type="submit" disabled={loading || submitting} className="w-full bg-brand hover:bg-brand-dark disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition-all shadow-md shadow-brand/10 hover:shadow-lg hover:-translate-y-0.5 active:translate-y-0 flex items-center justify-center gap-2 text-sm tracking-wide mt-2 cursor-pointer">
                {submitting || loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Processing...</span>
                  </>
                ) : (
                  <>
                    <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>

              <div className="relative my-4 flex items-center">
                <div className="flex-grow border-t border-gray-200" />
                <span className="mx-3 flex-shrink text-[11px] font-semibold uppercase tracking-wider text-gray-400">
                  or
                </span>
                <div className="flex-grow border-t border-gray-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={loading || submitting}
                className="w-full bg-white hover:bg-gray-50 disabled:opacity-50 text-gray-700 font-semibold py-3 px-4 rounded-2xl border border-gray-200 shadow-xs hover:shadow-sm transition-all flex items-center justify-center gap-3 text-sm cursor-pointer"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
                </svg>
                <span>{mode === 'login' ? 'Continue with Google' : 'Sign up with Google'}</span>
              </button>
            </form>
          )}

          {/* FORGOT PASSWORD FORM */}
          {mode === 'forgot' && (
            <form className="space-y-4 text-left" onSubmit={handleForgotSubmit}>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Account Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="email"
                    value={recoveryEmail}
                    onChange={(e) => { setRecoveryEmail(e.target.value); setError(''); }}
                    required
                    className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 transition-all outline-none text-sm"
                    placeholder="you@example.com"
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting} className="w-full bg-brand hover:bg-brand-dark disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition-all shadow-md flex items-center justify-center gap-2 text-sm cursor-pointer">
                {submitting ? <Loader2 size={18} className="animate-spin" /> : <KeyRound size={16} />}
                <span>{submitting ? 'Sending Code...' : 'Send 6-Digit Recovery Code'}</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full py-2.5 text-xs font-bold text-gray-500 hover:text-gray-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
            </form>
          )}

          {/* RESET PASSWORD FORM */}
          {mode === 'reset' && (
            <form className="space-y-4 text-left" onSubmit={handleResetSubmit}>
              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Email Address</label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type="email"
                    value={recoveryEmail}
                    onChange={(e) => setRecoveryEmail(e.target.value)}
                    required
                    className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 bg-gray-50 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5 px-1">
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">6-Digit Reset Code</label>
                  <button
                    type="button"
                    onClick={handleForgotSubmit}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Resend Code
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={resetOtp}
                  onChange={(e) => setResetOtp(e.target.value.replace(/\D/g, ''))}
                  required
                  placeholder="Enter 6-digit OTP"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none text-sm font-mono tracking-widest text-center"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">New Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-11 pr-11 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-emerald-600 p-1"
                  >
                    {showNewPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Confirm New Password</label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
                  <input
                    type={showNewPassword ? 'text' : 'password'}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    required
                    minLength={6}
                    placeholder="Re-enter password"
                    className="w-full pl-11 pr-4 py-3 rounded-2xl border border-gray-200/80 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none text-sm"
                  />
                </div>
              </div>

              <button type="submit" disabled={submitting} className="w-full bg-brand hover:bg-brand-dark disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition-all shadow-md flex items-center justify-center gap-2 text-sm cursor-pointer">
                {submitting ? <Loader2 size={18} className="animate-spin" /> : <CheckCircle2 size={16} />}
                <span>{submitting ? 'Updating Password...' : 'Reset Password'}</span>
              </button>

              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full py-2 text-xs font-bold text-gray-500 hover:text-gray-800 flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft size={14} /> Back to Sign In
              </button>
            </form>
          )}

          {/* EMAIL & PHONE VERIFICATION FORM */}
          {mode === 'verify' && (
            <form className="space-y-4 text-left" onSubmit={handleVerifyContactSubmit}>
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => {
                    setVerifyChannel('email');
                    setVerifyOtp('');
                    setError('');
                    setDevOtpPreview('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    verifyChannel === 'email' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  <Mail size={14} /> Verify Email {verifiedEmailDone ? '✓' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setVerifyChannel('phone');
                    setVerifyOtp('');
                    setOtpSent(false);
                    setError('');
                    setDevOtpPreview('');
                  }}
                  className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    verifyChannel === 'phone' ? 'bg-white text-emerald-800 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  <Phone size={14} /> Verify Phone {verifiedPhoneDone ? '✓' : ''}
                </button>
              </div>

              {verifyChannel === 'email' ? (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Email Address</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="email"
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                      required
                      placeholder="you@example.com"
                      className="flex-1 px-4 py-2.5 rounded-2xl border border-gray-200 text-sm outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={handleSendVerificationCode}
                      disabled={submitting}
                      className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shrink-0 cursor-pointer"
                    >
                      {otpSent ? 'Resend' : 'Send OTP'}
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">Phone Number</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="tel"
                      value={verifyPhone}
                      onChange={(e) => setVerifyPhone(e.target.value)}
                      required
                      placeholder="+234..."
                      className="flex-1 px-4 py-2.5 rounded-2xl border border-gray-200 text-sm outline-none focus:border-brand"
                    />
                    <button
                      type="button"
                      onClick={handleSendVerificationCode}
                      disabled={submitting}
                      className="px-4 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shrink-0 cursor-pointer"
                    >
                      {otpSent ? 'Resend' : 'Send OTP'}
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1.5 pl-1">
                  Enter 6-Digit {verifyChannel === 'phone' ? 'SMS' : 'Email'} Code
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={verifyOtp}
                  onChange={(e) => setVerifyOtp(e.target.value.replace(/\D/g, ''))}
                  required
                  placeholder="6-digit OTP"
                  className="w-full px-4 py-3 rounded-2xl border border-gray-200 focus:border-brand focus:ring-4 focus:ring-brand/10 outline-none text-sm font-mono tracking-widest text-center"
                />
              </div>

              <button type="submit" disabled={submitting} className="w-full bg-brand hover:bg-brand-dark disabled:opacity-50 text-white font-bold py-3.5 rounded-2xl transition-all shadow-md flex items-center justify-center gap-2 text-sm cursor-pointer">
                {submitting ? <Loader2 size={18} className="animate-spin" /> : <Sparkles size={16} />}
                <span>Verify {verifyChannel === 'phone' ? 'Phone Number' : 'Email Address'}</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => navigate(redirect)}
                  className="w-full py-2.5 rounded-2xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>Continue to Dashboard</span>
                  <ArrowRight size={14} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 text-xs font-bold text-gray-500 hover:text-gray-800 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft size={14} /> Back to Sign In
                </button>
              )}
            </form>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div className="mt-7 text-center text-xs font-semibold text-gray-400">
              {mode === 'login' ? "Don't have an account? " : 'Already have an account? '}
              <button
                onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
                className="text-brand font-bold hover:underline cursor-pointer"
              >
                {mode === 'login' ? 'Register now' : 'Sign in'}
              </button>
            </div>
          )}

          {/* Keycloak Authentication Security Badge */}
          <div className="mt-6 pt-5 border-t border-gray-100 flex items-center justify-center gap-2 text-[11px] font-medium text-gray-400">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>Secured with <strong className="text-gray-700 font-semibold">Keycloak OIDC</strong> (OAuth 2.0)</span>
          </div>
        </div>
      </div>
    </div>
  );
}
