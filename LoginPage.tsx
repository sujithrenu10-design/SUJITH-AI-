import React, { useState } from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { loginWithGoogle } from '../lib/firebaseAuth';

interface LoginPageProps {
  onLoginSuccess: (user: { id: string; email: string; name: string }) => void;
  onNotify: (title: string, detail: string, kind?: 'info' | 'success' | 'error') => void;
}

const SUJITH_LOGO_SRC = '/assets/aistudio/file_000000002f6c8211924f07cfc82d79ec_784e0da1.png';

export function LoginPage({ onLoginSuccess, onNotify }: LoginPageProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('sujimass162@gmail.com');
  const [password, setPassword] = useState('sujith2026');
  const [name, setName] = useState('Sujith Workspace');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const cleanPassword = password.trim();

    if (!cleanEmail || !cleanPassword) {
      setErrorMsg('Please enter your email and password.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);

    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const payload: Record<string, string> = { email: cleanEmail, password: cleanPassword };
      if (mode === 'signup' && name.trim()) {
        payload.name = name.trim();
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload),
      });

      const data = (await resp.json()) as {
        ok?: boolean;
        user?: { id: string; email: string; name: string };
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.user) {
        const err =
          data.error ||
          (mode === 'signup' ? 'Registration failed.' : 'Invalid email or password.');
        setErrorMsg(err);
        onNotify('Authentication Error', err, 'error');
        setBusy(false);
        return;
      }

      onNotify('Welcome Back', `Logged in as ${data.user.email}`, 'success');
      onLoginSuccess(data.user);
    } catch {
      const err = 'Network error during authentication. Check server connection.';
      setErrorMsg(err);
      onNotify('Connection Error', err, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleLogin = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const { user: gUser, accessToken } = await loginWithGoogle();

      const resp = await fetch('/api/auth/google', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({
          email: gUser.email,
          name: gUser.name,
          googleUid: gUser.id,
        }),
      });

      const data = (await resp.json()) as {
        ok?: boolean;
        user?: { id: string; email: string; name: string };
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.user) {
        throw new Error(data.error || 'Failed to authenticate with Google account.');
      }

      onNotify('Google Sign-In Successful', `Logged in as ${data.user.email}`, 'success');
      onLoginSuccess(data.user);
    } catch (err: unknown) {
      const errCode = (err as { code?: string })?.code;
      if (errCode === 'auth/popup-closed-by-user') {
        setErrorMsg('Google Sign-In popup was closed before selecting an account.');
        return;
      }
      if (errCode === 'auth/popup-blocked') {
        const msg = 'Google Sign-In popup was blocked by your browser. Please allow popups for this site.';
        setErrorMsg(msg);
        onNotify('Popup Blocked', msg, 'error');
        return;
      }
      const errTxt = err instanceof Error ? err.message : 'Google authentication failed.';
      setErrorMsg(errTxt);
      onNotify('Google Sign-In Error', errTxt, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFillDemo = () => {
    setEmail('sujimass162@gmail.com');
    setPassword('sujith2026');
    setName('Sujith Workspace');
    setMode('signin');
    setErrorMsg(null);
  };

  return (
    <div className="relative flex min-h-[100dvh] w-full flex-col items-center justify-between overflow-x-hidden overflow-y-auto bg-white px-4 py-6 sm:py-10 text-slate-900">
      {/* Subtle Light-Theme Lavender, Purple & Blue Corner Waves / Gradients */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-gradient-to-br from-purple-400/25 via-indigo-300/20 to-transparent blur-3xl sm:h-[420px] sm:w-[420px]" />
        <div className="absolute -right-24 top-16 h-72 w-72 rounded-full bg-gradient-to-bl from-fuchsia-400/20 via-purple-300/15 to-transparent blur-3xl sm:h-96 sm:w-96" />
        <div className="absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-gradient-to-tr from-purple-400/25 via-blue-300/20 to-transparent blur-3xl sm:h-[400px] sm:w-[400px]" />
        <div className="absolute -bottom-24 -right-20 h-80 w-80 rounded-full bg-gradient-to-tl from-cyan-300/25 via-blue-300/20 to-transparent blur-3xl sm:h-[400px] sm:w-[400px]" />
      </div>

      <div className="relative z-10 my-auto flex w-full max-w-[440px] flex-col items-center">
        {/* Brand Header with Exact Uploaded Red-to-Purple Logo */}
        <div className="mb-5 flex w-full flex-col items-center text-center">
          <div className="relative mb-2 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute h-28 w-28 rounded-full bg-gradient-to-tr from-rose-200/50 via-purple-200/45 to-sky-200/50 blur-xl"
            />
            <svg
              aria-hidden="true"
              viewBox="0 0 220 120"
              className="pointer-events-none absolute h-28 w-52 text-indigo-400/50 sm:h-32 sm:w-56"
              fill="none"
            >
              <defs>
                <linearGradient id="sujithOrbitGrad" x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#D946EF" stopOpacity="0.6" />
                  <stop offset="50%" stopColor="#818CF8" stopOpacity="0.25" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.65" />
                </linearGradient>
              </defs>
              <ellipse
                cx="110"
                cy="62"
                rx="92"
                ry="26"
                transform="rotate(-14 110 62)"
                stroke="url(#sujithOrbitGrad)"
                strokeWidth="2.2"
              />
              <path
                d="M174 12l2.2 5.8 5.8 2.2-5.8 2.2-2.2 5.8-2.2-5.8-5.8-2.2 5.8-2.2z"
                fill="#818CF8"
                opacity="0.7"
              />
              <path
                d="M36 42l1.6 4.2 4.2 1.6-4.2 1.6-1.6 4.2-1.6-4.2-4.2-1.6 4.2-1.6z"
                fill="#C084FC"
                opacity="0.65"
              />
            </svg>

            <img
              src={SUJITH_LOGO_SRC}
              alt="SUJITH AI Logo"
              className="relative z-10 h-24 w-24 rounded-full object-cover object-center mix-blend-multiply select-none sm:h-28 sm:w-28"
            />
          </div>

          <h1 className="text-[32px] font-black tracking-tight text-[#0F172A] sm:text-[36px]">
            SUJITH{' '}
            <span className="bg-gradient-to-r from-[#D946EF] via-[#7C3AED] to-[#2563EB] bg-clip-text text-transparent">
              AI
            </span>
          </h1>
          <p className="mt-1 px-2 text-xs font-medium text-slate-600 sm:text-[13.5px]">
            Secure Autonomous AI Engineering &amp; Multi-Model Platform
          </p>
          <div className="mx-auto mt-3.5 h-[3px] w-36 rounded-full bg-gradient-to-r from-[#E879F9] via-[#6366F1] to-[#38BDF8]" />
        </div>

        {/* Glassmorphism Mode Switcher Pill */}
        <div className="mb-4 flex w-full items-center rounded-full border border-indigo-100/90 bg-white/80 p-1.5 shadow-[0_8px_28px_rgba(99,102,241,0.10)] backdrop-blur-xl">
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrorMsg(null);
            }}
            className={`flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-xs font-bold transition-all sm:text-sm ${
              mode === 'signin'
                ? 'bg-gradient-to-r from-[#C026D3] via-[#6366F1] to-[#0EA5E9] text-white shadow-[0_6px_18px_rgba(99,102,241,0.35)]'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <LogIn className="h-4 w-4 shrink-0" />
            <span>Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('signup');
              setErrorMsg(null);
            }}
            className={`flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-xs font-bold transition-all sm:text-sm ${
              mode === 'signup'
                ? 'bg-gradient-to-r from-[#C026D3] via-[#6366F1] to-[#0EA5E9] text-white shadow-[0_6px_18px_rgba(99,102,241,0.35)]'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            <span>Create Account</span>
          </button>
        </div>

        {/* Main Glassmorphism Auth Card */}
        <div className="w-full rounded-[28px] border border-indigo-100/90 bg-white/85 p-5 shadow-[0_20px_50px_rgba(79,70,229,0.12),0_4px_16px_rgba(15,23,42,0.04)] backdrop-blur-2xl sm:p-7">
          {/* Continue with Google Button */}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleLogin()}
            className="flex min-h-[50px] w-full cursor-pointer items-center justify-between rounded-full border border-indigo-200/90 bg-white px-5 text-sm font-semibold text-[#0F172A] shadow-[0_2px_10px_rgba(59,130,246,0.08)] transition-all hover:border-indigo-400 hover:bg-slate-50/80 active:scale-[0.99] disabled:opacity-60"
          >
            <span className="w-5 shrink-0" aria-hidden="true" />
            <span className="flex items-center gap-2.5">
              <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{busy ? 'Connecting to Google...' : 'Continue with Google'}</span>
            </span>
            <ArrowRight className="h-4.5 w-4.5 shrink-0 text-blue-600" />
          </button>

          {/* OR Divider */}
          <div className="relative my-4 flex items-center justify-center">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200/90" />
            </div>
            <span className="relative bg-white/90 px-3 text-xs font-semibold tracking-wider text-slate-500">
              OR
            </span>
          </div>

          {/* Auth Form */}
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === 'signup' && (
              <div>
                <label htmlFor="signup-name" className="sr-only">
                  Full Name / Workspace Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-indigo-600" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name / Workspace Name"
                    className="h-[50px] w-full rounded-2xl border border-slate-200/90 bg-[#F4F6FC]/90 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-purple-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/15"
                  />
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="sr-only">
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-purple-600" />
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email Address"
                  className="h-[50px] w-full rounded-2xl border border-slate-200/90 bg-[#F4F6FC]/90 pl-11 pr-4 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-purple-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/15"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="sr-only">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-indigo-600" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Password (min 6 chars)' : 'Password'}
                  className="h-[50px] w-full rounded-2xl border border-slate-200/90 bg-[#F4F6FC]/90 pl-11 pr-12 text-sm text-slate-900 placeholder:text-slate-500 transition-colors focus:border-purple-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-purple-500/15"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900"
                >
                  {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-1 inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-gradient-to-r from-[#D946EF] via-[#4F46E5] to-[#06B6D4] px-5 text-sm font-bold text-white shadow-[0_10px_25px_rgba(79,70,229,0.35)] transition-all hover:opacity-95 active:scale-[0.99] disabled:opacity-60"
            >
              {busy ? (
                'Processing...'
              ) : mode === 'signin' ? (
                <>
                  <span>Sign In to SUJITH AI</span>
                  <ArrowRight className="h-4.5 w-4.5" />
                </>
              ) : (
                <>
                  <span>Create Account &amp; Enter</span>
                  <ArrowRight className="h-4.5 w-4.5" />
                </>
              )}
            </button>
          </form>

          {/* Quick Fill Default Admin Credentials */}
          {mode === 'signin' && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={handleFillDemo}
                className="inline-flex cursor-pointer items-center gap-2 py-1 text-xs font-semibold text-blue-600 transition-colors hover:text-blue-700"
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-bold text-white shadow-xs">
                  ✓
                </span>
                <span>
                  Quick fill{' '}
                  <span className="underline decoration-blue-400 underline-offset-2">
                    default admin credentials
                  </span>
                </span>
              </button>
            </div>
          )}

          {/* Encrypted Session Storage Information */}
          <div className="mt-4 flex items-center gap-3 pt-1">
            <div className="h-px flex-1 bg-slate-200/90" />
            <div className="flex items-center gap-2.5 text-left">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-purple-100 to-blue-100 text-purple-700">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-[12px] font-bold leading-tight text-slate-900">
                  Encrypted Session Storage
                </p>
                <p className="text-[11px] leading-tight text-slate-500">
                  AES-256-GCM Backend Protection
                </p>
              </div>
            </div>
            <div className="h-px flex-1 bg-slate-200/90" />
          </div>
        </div>

        {/* Footer */}
        <div className="mt-5 flex items-center justify-center gap-3 text-xs font-semibold text-purple-600">
          <span>Innovate</span>
          <span>•</span>
          <span>Build</span>
          <span>•</span>
          <span>Grow</span>
        </div>
      </div>
    </div>
  );
}
