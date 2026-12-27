"use client";

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useStudentPortal } from '@/lib/student-portal-context';
import {
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Info,
  ShieldCheck,
  AlertCircle,
  Hash,
  Calendar,
  KeyRound,
  CheckCircle2,
} from 'lucide-react';

export function StudentLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { login } = useStudentPortal();

  const [institutionCode, setInstitutionCode] = useState(
    () => (searchParams.get('inst') || searchParams.get('code') || '001').replace(/\D/g, '').slice(0, 3) || '001'
  );
  const [registerNumber, setRegisterNumber] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Two-step Self-Service "Forgot PIN?" Reset via DOB state
  const [viewMode, setViewMode] = useState<'login' | 'reset-verify' | 'reset-pin'>('login');
  const [resetInstCode, setResetInstCode] = useState('');
  const [resetRegNo, setResetRegNo] = useState('');
  const [resetDob, setResetDob] = useState('');
  const [verifiedStudentName, setVerifiedStudentName] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [isResetSubmitting, setIsResetSubmitting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const openForgotPin = () => {
    setResetError(null);
    setResetInstCode(institutionCode || '001');
    setResetRegNo(registerNumber || '');
    setResetDob('');
    setNewPin('');
    setConfirmPin('');
    setVerifiedStudentName('');
    setViewMode('reset-verify');
  };

  const backToLogin = () => {
    setResetError(null);
    setErrorMessage(null);
    setViewMode('login');
  };

  const handleVerifyIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    if (!resetInstCode.trim()) {
      setResetError('Please enter your 3-digit Institution Code.');
      return;
    }
    if (!resetRegNo.trim()) {
      setResetError('Please enter your Register Number.');
      return;
    }
    if (!resetDob.trim()) {
      setResetError('Please select your Date of Birth.');
      return;
    }

    setIsResetSubmitting(true);
    try {
      const res = await fetch('/api/student-portal/reset-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify',
          institutionCode: resetInstCode.trim(),
          registerNumber: resetRegNo.trim().toUpperCase(),
          dob: resetDob.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setResetError(json?.error || 'Could not verify your details. Please try again.');
        return;
      }
      setVerifiedStudentName(json.studentName || resetRegNo.trim().toUpperCase());
      setViewMode('reset-pin');
    } catch (err: any) {
      setResetError(err?.message || 'Network error while verifying identity.');
    } finally {
      setIsResetSubmitting(false);
    }
  };

  const handleSaveNewPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);

    if (!/^\d{4}$/.test(newPin)) {
      setResetError('Your new PIN must be exactly 4 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setResetError('New PIN and Confirm PIN do not match.');
      return;
    }

    setIsResetSubmitting(true);
    try {
      const res = await fetch('/api/student-portal/reset-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reset',
          institutionCode: resetInstCode.trim(),
          registerNumber: resetRegNo.trim().toUpperCase(),
          dob: resetDob.trim(),
          newPin,
          confirmPin,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.success) {
        setResetError(json?.error || 'Could not save your new PIN. Please try again.');
        return;
      }

      toast({
        title: 'PIN Reset Successful',
        description: json.message || 'Your new 4-digit PIN is ready to use.',
      });
      setInstitutionCode(resetInstCode.trim());
      setRegisterNumber(resetRegNo.trim().toUpperCase());
      setPin('');
      setNewPin('');
      setConfirmPin('');
      setResetDob('');
      setViewMode('login');
    } catch (err: any) {
      setResetError(err?.message || 'Network error while saving your new PIN.');
    } finally {
      setIsResetSubmitting(false);
    }
  };

  useEffect(() => {
    const codeParam = searchParams.get('inst') || searchParams.get('code');
    if (codeParam) {
      const cleaned = codeParam.replace(/\D/g, '').slice(0, 3);
      if (cleaned) setInstitutionCode(cleaned);
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanCode = institutionCode.trim();
    if (!cleanCode) {
      setErrorMessage('Please enter your 3-digit Institution Code.');
      return;
    }

    const cleanRegNo = registerNumber.trim();
    if (!cleanRegNo) {
      setErrorMessage('Please enter your Register Number.');
      return;
    }

    if (!pin.trim()) {
      setErrorMessage('Please enter your PIN or Password.');
      return;
    }

    setIsSubmitting(true);

    try {
      const res = await login(cleanCode, cleanRegNo, pin.trim());

      if (res.success && res.session) {
        toast({
          title: `Welcome, ${res.session.studentName}!`,
          description: 'Taking you to your examination schedule and seating details...',
        });
        router.push('/student/my-examination');
      } else {
        setErrorMessage(
          res.error || 'Login failed. Please check your Register Number and PIN.'
        );
        toast({
          variant: 'destructive',
          title: 'Authentication Failed',
          description: res.error || 'Invalid credentials.',
        });
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred during student login.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      {/* Main Heading */}
      <div className="text-center mb-5">
        <h1 className="font-headline text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
          Student Portal
        </h1>
      </div>

      {/* Main Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-200/40 dark:shadow-none p-6 sm:p-8 space-y-5">
        {viewMode === 'reset-verify' ? (
          <>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-indigo-700 dark:text-indigo-400 font-bold text-sm">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>Reset Your PIN</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verify your identity using your Date of Birth.
              </p>
            </div>

            {resetError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="leading-relaxed font-medium">{resetError}</div>
              </div>
            )}

            <form onSubmit={handleVerifyIdentity} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="reset-inst-code" className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Institution Code <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="reset-inst-code"
                  type="text"
                  autoComplete="off"
                  placeholder="e.g. 001"
                  maxLength={3}
                  value={resetInstCode}
                  onChange={(e) => setResetInstCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  className="h-11 rounded-xl text-base font-mono font-bold tracking-widest bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-reg-number" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Register Number <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="reset-reg-number"
                  type="text"
                  autoComplete="off"
                  placeholder="e.g. 1A95"
                  value={resetRegNo}
                  onChange={(e) => setResetRegNo(e.target.value.replace(/\s+/g, '').toUpperCase())}
                  className="h-11 rounded-xl text-sm font-semibold tracking-wider uppercase bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="reset-dob" className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Date of Birth <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="reset-dob"
                  type="date"
                  value={resetDob}
                  onChange={(e) => setResetDob(e.target.value)}
                  className="h-11 rounded-xl text-sm font-semibold bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={isResetSubmitting}
                className="w-full h-11 bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-sm rounded-xl gap-2"
              >
                {isResetSubmitting ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    VERIFYING...
                  </span>
                ) : (
                  <>
                    <span>Verify Identity</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>

              <button
                type="button"
                onClick={backToLogin}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white py-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
              </button>
            </form>
          </>
        ) : viewMode === 'reset-pin' ? (
          <>
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Identity Verified</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Set a new 4-digit numeric PIN for <strong className="text-slate-700 dark:text-slate-200">{verifiedStudentName}</strong>.
              </p>
            </div>

            {resetError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="leading-relaxed font-medium">{resetError}</div>
              </div>
            )}

            <form onSubmit={handleSaveNewPin} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="new-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  New 4-Digit PIN <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Input
                    id="new-pin"
                    type={showNewPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Enter 4 digits"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="h-11 rounded-xl text-base font-mono font-bold tracking-[0.35em] bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPin(!showNewPin)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1"
                    aria-label={showNewPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="confirm-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Confirm New PIN <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="confirm-pin"
                  type={showNewPin ? 'text' : 'password'}
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Re-enter 4 digits"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  className="h-11 rounded-xl text-base font-mono font-bold tracking-[0.35em] bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700"
                  required
                />
              </div>

              <Button
                type="submit"
                disabled={isResetSubmitting}
                className="w-full h-11 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm rounded-xl gap-2"
              >
                {isResetSubmitting ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    SAVING PIN...
                  </span>
                ) : (
                  <>
                    <span>Save New PIN</span>
                    <CheckCircle2 className="w-4 h-4" />
                  </>
                )}
              </Button>

              <button
                type="button"
                onClick={backToLogin}
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white py-1 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
              </button>
            </form>
          </>
        ) : (
        <>
        {/* Error Alert */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <div className="leading-relaxed font-medium">{errorMessage}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Institution Code Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="inst-code"
                className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
              >
                <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Institution Code <span className="text-rose-500">*</span>
              </Label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">3-digit college code</span>
            </div>

            <div className="relative">
              <Input
                id="inst-code"
                type="text"
                autoComplete="off"
                placeholder="e.g. 001"
                maxLength={3}
                value={institutionCode}
                onChange={(e) => setInstitutionCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                className="h-11 rounded-xl text-base font-mono font-bold tracking-widest text-slate-900 dark:text-white placeholder:text-slate-400 bg-slate-50/60 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:border-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-100 dark:focus-visible:ring-indigo-950 transition-all uppercase"
                required
              />
            </div>
          </div>

          {/* Register Number Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="reg-number"
                className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
              >
                Register Number / Roll No. <span className="text-rose-500">*</span>
              </Label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">As in college roster</span>
            </div>

            <div className="relative">
              <Input
                id="reg-number"
                type="text"
                autoComplete="username"
                placeholder="e.g. 1A95 or 20261A95"
                value={registerNumber}
                onChange={(e) => setRegisterNumber(e.target.value.replace(/\s+/g, '').toUpperCase())}
                className="h-11 rounded-xl text-sm font-semibold tracking-wider text-slate-900 dark:text-white placeholder:text-slate-400 bg-slate-50/60 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:border-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-100 dark:focus-visible:ring-indigo-950 transition-all uppercase"
                required
              />
            </div>
          </div>

          {/* Password / PIN Input */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="student-pin"
                className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
              >
                PIN / Password <span className="text-rose-500">*</span>
              </Label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Default: 1234</span>
            </div>

            <div className="relative">
              <Input
                id="student-pin"
                type={showPin ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter PIN (default: 1234)"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="h-11 rounded-xl text-sm font-semibold text-slate-900 dark:text-white placeholder:text-slate-400 bg-slate-50/60 dark:bg-slate-800/50 focus:bg-white dark:focus:bg-slate-800 border-slate-200 dark:border-slate-700 focus-visible:border-indigo-600 focus-visible:ring-2 focus-visible:ring-indigo-100 dark:focus-visible:ring-indigo-950 transition-all pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 focus:outline-hidden p-1 transition-colors"
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex justify-end pt-0.5">
              <button
                type="button"
                onClick={openForgotPin}
                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline transition-colors"
              >
                Forgot PIN?
              </button>
            </div>
          </div>

          {/* First Time Helper Box */}
          <div className="p-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 rounded-xl space-y-1 text-left">
            <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-bold text-[11px]">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>First Time Logging In?</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Use the default PIN <strong>1234</strong> as your initial PIN. You can change your PIN inside the portal.
            </p>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-11 bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-sm rounded-xl shadow-md shadow-indigo-900/10 gap-2 transition-all active:scale-[0.99]"
          >
            {isSubmitting ? (
              <span className="flex items-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                VERIFYING...
              </span>
            ) : (
              <>
                <span>Access My Examination</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </form>

        {/* Security Assurance */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Strictly private to your Register Number</span>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
