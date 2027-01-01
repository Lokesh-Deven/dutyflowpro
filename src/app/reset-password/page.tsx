"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';
import {
  Loader2,
  Eye,
  EyeOff,
  CheckCircle2,
  ArrowLeft,
  ShieldCheck,
  AlertCircle,
  Mail,
} from 'lucide-react';

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { updatePassword, resetPassword } = useAuth();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  // Recovery link verification / expiry state
  const [isCheckingSession, setIsCheckingSession] = useState(true);
  const [linkExpired, setLinkExpired] = useState(false);
  const [hasValidRecoverySession, setHasValidRecoverySession] = useState(false);

  // Resend reset link state when link is expired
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
        setHasValidRecoverySession(true);
        setIsCheckingSession(false);
      }
    });

    const initializeRecovery = async () => {
      try {
        const searchParams = new URLSearchParams(window.location.search);
        const rawHash = window.location.hash.startsWith('#')
          ? window.location.hash.slice(1)
          : window.location.hash;
        const hashParams = new URLSearchParams(rawHash);

        // 1. Detect explicit expired/invalid OTP errors from hash OR query string
        const urlError = searchParams.get('error') || hashParams.get('error');
        const urlErrorCode =
          searchParams.get('error_code') || hashParams.get('error_code');

        if (
          urlError === 'access_denied' ||
          urlErrorCode === 'otp_expired' ||
          Boolean(urlError)
        ) {
          if (mounted) {
            setLinkExpired(true);
            setIsCheckingSession(false);
          }
          return;
        }

        // 2. PKCE code exchange (?code=...)
        const code = searchParams.get('code');
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error) {
            if (mounted) {
              setLinkExpired(true);
              setIsCheckingSession(false);
            }
            return;
          }
          if (mounted) {
            setHasValidRecoverySession(true);
            setIsCheckingSession(false);
          }
          return;
        }

        // 3. Token hash OTP verification (?token_hash=...&type=recovery)
        const tokenHash =
          searchParams.get('token_hash') || hashParams.get('token_hash');
        const type = searchParams.get('type') || hashParams.get('type');
        if (tokenHash && type === 'recovery') {
          const { error } = await supabase.auth.verifyOtp({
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
            setHasValidRecoverySession(true);
            setIsCheckingSession(false);
          }
          return;
        }

        // 4. Implicit hash tokens (#access_token=...&refresh_token=...)
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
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
            setHasValidRecoverySession(true);
            setIsCheckingSession(false);
          }
          return;
        }

        // 5. Existing active recovery session
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (mounted) {
          setHasValidRecoverySession(Boolean(session));
          setIsCheckingSession(false);
        }
      } catch {
        if (mounted) {
          setIsCheckingSession(false);
        }
      }
    };

    initializeRecovery();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const handleRequestFreshLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const cleanEmail = resendEmail.trim();
    if (!cleanEmail) {
      setErrorMessage('Please enter your registered email address.');
      return;
    }
    setIsResending(true);
    try {
      const { error } = await resetPassword(cleanEmail);
      if (error) {
        setErrorMessage(error.message || 'Could not send reset email. Please try again.');
      } else {
        setResendSent(true);
        toast({
          title: 'Reset Link Sent',
          description: `A fresh password reset link has been sent to ${cleanEmail}.`,
        });
      }
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (newPassword.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter.');
      return;
    }

    setIsSubmitting(true);

    try {
      const { error } = await updatePassword(newPassword);

      if (error) {
        setErrorMessage(
          error.message || 'Failed to update password. Your recovery link may have expired.'
        );
        toast({
          variant: 'destructive',
          title: 'Password Update Failed',
          description:
            error.message || 'Could not update your password. Please request a new link.',
        });
      } else {
        setIsSuccess(true);
        toast({
          title: 'Password Reset Successfully',
          description: 'Your new password has been set. Redirecting to Sign In...',
        });
        setTimeout(() => {
          router.push('/');
        }, 1800);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F4FF] dark:bg-[#0B0F19] text-slate-900 dark:text-slate-100 flex flex-col justify-between p-4 sm:p-6 lg:p-8 transition-colors duration-200">
      {/* Top Brand Header */}
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto py-2">
        <Link href="/" className="inline-flex flex-col">
          <h1 className="font-headline text-2xl font-black tracking-tight leading-none">
            <span className="text-[#1E2A5E] dark:text-white">Duty</span>
            <span className="bg-gradient-to-br from-[#1E40AF] via-[#3B82F6] to-[#60A5FA] bg-clip-text text-transparent">
              Flow
            </span>
          </h1>
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 tracking-wider mt-1">
            Your Smart Exam Partner
          </span>
        </Link>

        <Link
          href="/"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E2A5E] dark:text-indigo-300 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Sign In
        </Link>
      </div>

      {/* Main Centered Card */}
      <div className="flex-1 flex items-center justify-center py-8">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-7 sm:p-9 shadow-md">
          {isCheckingSession ? (
            <div className="py-10 text-center space-y-3">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600 dark:text-indigo-400 mx-auto" />
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Verifying password reset link...
              </p>
            </div>
          ) : isSuccess ? (
            <div className="text-center space-y-4 py-3">
              <div className="h-14 w-14 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-full flex items-center justify-center mx-auto ring-8 ring-emerald-50/50 dark:ring-emerald-950/30">
                <CheckCircle2 className="h-7 w-7" />
              </div>

              <div className="space-y-1.5">
                <h2 className="font-headline text-2xl font-bold text-slate-900 dark:text-white">
                  Password Updated!
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-sm mx-auto">
                  Your password has been changed successfully. Redirecting you to the DutyFlow Sign In page...
                </p>
              </div>

              <div className="pt-2">
                <Button
                  onClick={() => router.push('/')}
                  className="w-full bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs tracking-wider h-10 rounded-lg shadow-sm"
                >
                  GO TO SIGN IN
                </Button>
              </div>
            </div>
          ) : linkExpired ? (
            <div className="space-y-4">
              <div className="text-center space-y-2">
                <div className="h-12 w-12 bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 rounded-xl flex items-center justify-center mx-auto">
                  <AlertCircle className="h-6 w-6" />
                </div>
                <h2 className="font-headline text-xl font-bold text-slate-900 dark:text-white">
                  Reset Link Expired
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  This password reset link has expired or was already used. Please request a new reset link.
                </p>
              </div>

              {resendSent ? (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs text-center font-medium">
                  A fresh password reset link has been sent to <strong>{resendEmail}</strong>. Please check your inbox.
                </div>
              ) : (
                <form onSubmit={handleRequestFreshLink} className="space-y-3 pt-1">
                  {errorMessage && (
                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                      {errorMessage}
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="resend-email" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Registered Email Address
                    </Label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        id="resend-email"
                        type="email"
                        placeholder="you@college.edu"
                        value={resendEmail}
                        onChange={(e) => setResendEmail(e.target.value)}
                        className="rounded-lg h-10 pl-9 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-sm"
                        required
                      />
                    </div>
                  </div>
                  <Button
                    type="submit"
                    disabled={isResending}
                    className="w-full bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs tracking-wider h-10 rounded-lg"
                  >
                    {isResending ? (
                      <span className="flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        SENDING LINK...
                      </span>
                    ) : (
                      'REQUEST NEW RESET LINK'
                    )}
                  </Button>
                </form>
              )}

              <div className="text-center pt-1">
                <Link
                  href="/"
                  className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium hover:underline inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Back to Sign In
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="text-center mb-4">
                <div className="h-12 w-12 bg-indigo-50 dark:bg-indigo-950 text-[#4F46E5] dark:text-indigo-400 rounded-xl flex items-center justify-center mx-auto mb-3">
                  <ShieldCheck className="h-6 w-6" />
                </div>
                <h2 className="font-headline text-2xl font-bold text-slate-800 dark:text-white">
                  Set New Password
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Please choose a strong password with at least 6 characters.
                </p>
              </div>

              {!hasValidRecoverySession && (
                <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-xs leading-relaxed">
                  No active recovery session detected. If updating fails, please request a fresh password reset link from the Sign In page.
                </div>
              )}

              {errorMessage && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs leading-relaxed animate-in fade-in">
                  {errorMessage}
                </div>
              )}

              {/* New Password */}
              <div className="space-y-1.5">
                <Label htmlFor="new-password" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  New Password
                </Label>
                <div className="relative">
                  <Input
                    id="new-password"
                    type={showPassword ? 'text' : 'password'}
                    placeholder="Enter new password (min. 6 chars)"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="rounded-lg h-10 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white pr-10 focus-visible:border-[#1E2A5E] dark:focus-visible:border-indigo-400 focus-visible:ring-0"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    tabIndex={-1}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Confirm Password */}
              <div className="space-y-1.5">
                <Label htmlFor="confirm-password" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Confirm New Password
                </Label>
                <Input
                  id="confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="rounded-lg h-10 bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus-visible:border-[#1E2A5E] dark:focus-visible:border-indigo-400 focus-visible:ring-0"
                  required
                />
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-xs tracking-wider py-2.5 rounded-lg shadow-xs transition-colors mt-2 h-10"
              >
                {isSubmitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    UPDATING PASSWORD...
                  </span>
                ) : (
                  'UPDATE PASSWORD'
                )}
              </Button>

              <div className="text-center pt-2">
                <Link
                  href="/"
                  className="text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white font-medium hover:underline inline-flex items-center gap-1"
                >
                  <ArrowLeft className="w-3 h-3" />
                  Cancel and return to Sign In
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer copyright */}
      <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
        &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
      </div>
    </div>
  );
}
