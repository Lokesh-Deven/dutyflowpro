"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import { supabase } from '@/lib/supabase';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowLeft,
  AlertCircle,
  Mail,
  Sun,
  Moon,
} from 'lucide-react';

export default function InvigilatorResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { portalTheme, togglePortalTheme } = useInvigilatorPortal();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [linkExpired, setLinkExpired] = useState(false);
  const [sessionEmail, setSessionEmail] = useState<string>('');

  // Resend form when link is expired
  const [resendEmail, setResendEmail] = useState('');
  const [isResending, setIsResending] = useState(false);
  const [resendSent, setResendSent] = useState(false);

  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY' || (event === 'SIGNED_IN' && session)) {
        setLinkExpired(false);
        if (session?.user?.email) setSessionEmail(session.user.email);
        setIsCheckingSession(false);
      }
    });

    const initRecovery = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const rawHash = window.location.hash.startsWith('#')
          ? window.location.hash.slice(1)
          : window.location.hash;
        const hashParams = new URLSearchParams(rawHash);

        // 1. Expired / denied link detection
        const urlError = searchParams.get('error') || hashParams.get('error');
        const urlErrorCode =
          searchParams.get('error_code') || hashParams.get('error_code');
        if (urlError === 'access_denied' || urlErrorCode === 'otp_expired' || Boolean(urlError)) {
          if (mounted) {
            setLinkExpired(true);
            setIsCheckingSession(false);
          }
          return;
        }

        // 2. PKCE code exchange (?code=...)
        const code = searchParams.get('code');
        if (code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            if (mounted) {
              setLinkExpired(true);
              setIsCheckingSession(false);
            }
            return;
          }
          if (mounted) {
            if (data.session?.user?.email) setSessionEmail(data.session.user.email);
            setIsCheckingSession(false);
          }
          return;
        }

        // 3. Token hash recovery (?token_hash=...&type=recovery)
        const tokenHash = searchParams.get('token_hash') || hashParams.get('token_hash');
        const type = searchParams.get('type') || hashParams.get('type');
        if (tokenHash && type === 'recovery') {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          if (error) {
            if (mounted) {
              setLinkExpired(true);
              setIsCheckingSession(false);
            }
            return;
          }
          if (mounted) {
            if (data.session?.user?.email) setSessionEmail(data.session.user.email);
            setIsCheckingSession(false);
          }
          return;
        }

        // 4. Implicit hash tokens (#access_token=...&refresh_token=...)
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error) {
            if (mounted) {
              setLinkExpired(true);
              setIsCheckingSession(false);
            }
            return;
          }
          if (mounted) {
            if (data.session?.user?.email) setSessionEmail(data.session.user.email);
            setIsCheckingSession(false);
          }
          return;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (mounted) {
          if (session?.user?.email) setSessionEmail(session.user.email);
          setIsCheckingSession(false);
        }
      } catch {
        if (mounted) setIsCheckingSession(false);
      }
    };

    initRecovery();
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanEmail = resendEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMessage('Please enter your registered email address.');
      return;
    }
    setIsResending(true);
    try {
      const res = await fetch('/api/invigilator-portal/reset-pin', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request-reset', email: cleanEmail }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setErrorMessage(json?.error || 'Could not send reset link. Please try again.');
      } else {
        setResendSent(true);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Network error while requesting reset link.');
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.trim().length < 4) {
      setErrorMessage('New PIN / password must be at least 4 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter.');
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Update Supabase Auth password
      const { data: userData, error } = await supabase.auth.updateUser({
        password: newPassword.trim(),
      });

      if (error) {
        setErrorMessage(
          error.message || 'Could not update your PIN / password. Your link may have expired.'
        );
        return;
      }

      // 2. Sync updated PIN/password into Supabase invigilator PIN store
      const emailToSync = userData?.user?.email || sessionEmail;
      if (emailToSync) {
        await fetch('/api/invigilator-portal/reset-pin', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'sync-pin',
            email: emailToSync,
            newPin: newPassword.trim(),
          }),
        }).catch(() => {});
      }

      setIsSuccess(true);
      toast({
        title: 'PIN / Password Updated',
        description: 'You can now log in to the Invigilator Portal with your new credentials.',
      });
      setTimeout(() => {
        router.push('/invigilator/login');
      }, 1800);
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="flex-1 w-full bg-slate-50 dark:bg-[#0B0F19] flex flex-col px-4 py-5 overflow-x-hidden transition-colors duration-200">
      <div className="w-full max-w-[390px] mx-auto flex-1 flex flex-col">
        {/* Top Row */}
        <header className="w-full flex items-center justify-between gap-3 pb-4 shrink-0">
          <div className="flex flex-col items-start text-left">
            <div className="font-headline font-black text-2xl tracking-tight text-slate-900 dark:text-white leading-none">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 mt-1 leading-none">
              Your Smart Exam Partner
            </p>
          </div>
          <button
            type="button"
            onClick={togglePortalTheme}
            aria-label={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-amber-300 flex items-center justify-center shadow-sm shrink-0 cursor-pointer"
          >
            {portalTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        {/* Card */}
        <div className="my-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl px-5 py-6 space-y-4">
          {isCheckingSession ? (
            <div className="py-10 text-center space-y-2.5">
              <Loader2 className="w-7 h-7 animate-spin text-indigo-600 dark:text-indigo-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Verifying reset link...
              </p>
            </div>
          ) : isSuccess ? (
            <div className="text-center space-y-3 py-3">
              <div className="w-12 h-12 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h1 className="font-headline font-black text-xl text-slate-900 dark:text-white">
                PIN / Password Updated!
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Redirecting you back to the Invigilator Login page...
              </p>
              <Button
                onClick={() => router.push('/invigilator/login')}
                className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer"
              >
                Go to Invigilator Login
              </Button>
            </div>
          ) : linkExpired ? (
            <div className="space-y-4">
              <div className="text-center space-y-1.5">
                <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <h1 className="font-headline font-black text-xl text-slate-900 dark:text-white">
                  Reset Link Expired
                </h1>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  This password reset link has expired or was already used. Please request a new reset link.
                </p>
              </div>

              {resendSent ? (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs text-center font-medium">
                  Password reset link sent to your registered email. Please check your inbox.
                </div>
              ) : (
                <form onSubmit={handleResend} className="space-y-3">
                  {errorMessage && (
                    <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                      {errorMessage}
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label htmlFor="inv-resend-email" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Registered Email
                    </Label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="inv-resend-email"
                        type="email"
                        placeholder="you@college.edu"
                        value={resendEmail}
                        onChange={(e) => setResendEmail(e.target.value)}
                        className="rounded-xl h-11 pl-9 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm"
                        required
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={isResending}
                    className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer"
                  >
                    {isResending ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        SENDING...
                      </span>
                    ) : (
                      'Send Password Reset Link'
                    )}
                  </Button>
                </form>
              )}

              <Link
                href="/invigilator/login"
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="text-center">
                <h1 className="font-headline font-black text-2xl text-slate-900 dark:text-white leading-tight">
                  Set New PIN
                </h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Enter a new PIN or password for your Invigilator account.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                  {errorMessage}
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="inv-new-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  New PIN / Password
                </Label>
                <div className="relative">
                  <Input
                    id="inv-new-pin"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Minimum 4 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="inv-confirm-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Confirm New PIN / Password
                </Label>
                <Input
                  id="inv-confirm-pin"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter new PIN / password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm"
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    UPDATING...
                  </span>
                ) : (
                  'Save New PIN / Password'
                )}
              </Button>

              <Link
                href="/invigilator/login"
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white pt-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Login
              </Link>
            </form>
          )}
        </div>

        <footer className="text-center pt-4 text-[10.5px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
          &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
        </footer>
      </div>
    </main>
  );
}
