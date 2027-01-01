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
  AlertCircle,
  Building2,
  IdCard,
  Lock,
  Calendar,
  KeyRound,
  CheckCircle2,
  Sun,
  Moon,
} from 'lucide-react';

export function StudentLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { login, portalTheme, togglePortalTheme } = useStudentPortal();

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

  const inputBaseClass =
    'h-11 py-2.5 pl-10 rounded-xl bg-slate-50/80 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus-visible:border-indigo-600 dark:focus-visible:border-indigo-400 focus-visible:ring-2 focus-visible:ring-indigo-500/20 focus-visible:ring-offset-0 transition-all';

  return (
    <div className="w-full max-w-[390px] mx-auto flex-1 flex flex-col">
      {/* Top Row: DutyFlow Title + Tagline (Left) & Theme Toggle (Right) */}
      <header className="w-full flex items-center justify-between gap-3 pb-4 shrink-0">
        <div className="inline-flex flex-col items-start text-left shrink-0">
          <div className="font-headline font-black text-[28px] tracking-tight text-slate-900 dark:text-white leading-none whitespace-nowrap">
            Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
          </div>
          <p className="w-full text-[9.6px] font-semibold tracking-[0.015em] text-slate-500 dark:text-slate-400 mt-1 leading-none whitespace-nowrap text-justify">
            Your Smart Exam Partner
          </p>
        </div>

        <button
          type="button"
          onClick={togglePortalTheme}
          aria-label={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-amber-300 flex items-center justify-center shadow-sm transition-colors shrink-0 cursor-pointer"
        >
          {portalTheme === 'dark' ? (
            <Sun className="w-4 h-4" />
          ) : (
            <Moon className="w-4 h-4" />
          )}
        </button>
      </header>

      <div className="my-auto w-full">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl shadow-[0_14px_38px_rgba(15,23,42,0.14)] dark:shadow-[0_16px_44px_rgba(0,0,0,0.65)] px-5 py-6 space-y-5 transition-colors duration-200">
          {/* Centered Prominent Heading */}
          <div className="text-center">
            <h1 className="font-headline font-black text-[25.5px] tracking-tight text-slate-900 dark:text-white leading-tight">
              {viewMode === 'login'
                ? 'Student Portal'
                : viewMode === 'reset-verify'
                  ? 'Verify Identity'
                  : 'Set New PIN'}
            </h1>
          </div>

        {/* Form Body */}
        {viewMode === 'reset-verify' ? (
          <div className="space-y-4">
            <div className="text-center space-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-bold text-xs">
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span>Reset Your PIN</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Verify your identity using your Date of Birth.
              </p>
            </div>

            {resetError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="leading-snug font-medium">{resetError}</div>
              </div>
            )}

            <form onSubmit={handleVerifyIdentity} className="space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="reset-inst-code" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Institution Code <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="reset-inst-code"
                    type="text"
                    autoComplete="off"
                    placeholder="e.g. 001"
                    maxLength={3}
                    value={resetInstCode}
                    onChange={(e) => setResetInstCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    className={`${inputBaseClass} text-base font-mono font-bold tracking-widest`}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="reset-reg-number" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Register Number <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <IdCard className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="reset-reg-number"
                    type="text"
                    autoComplete="off"
                    placeholder="e.g. 1A95"
                    value={resetRegNo}
                    onChange={(e) => setResetRegNo(e.target.value.replace(/\s+/g, '').toUpperCase())}
                    className={`${inputBaseClass} text-base font-semibold tracking-wider uppercase`}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="reset-dob" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Date of Birth <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="reset-dob"
                    type="date"
                    value={resetDob}
                    onChange={(e) => setResetDob(e.target.value)}
                    className={`${inputBaseClass} text-base font-semibold`}
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isResetSubmitting}
                className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm shadow-sm active:scale-[0.99] transition-all gap-2 cursor-pointer"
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
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white py-1 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
              </button>
            </form>
          </div>
        ) : viewMode === 'reset-pin' ? (
          <div className="space-y-4">
            <div className="text-center space-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold text-xs">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>Identity Verified</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Set a new 4-digit PIN for{' '}
                <strong className="text-slate-800 dark:text-slate-100">{verifiedStudentName}</strong>.
              </p>
            </div>

            {resetError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="leading-snug font-medium">{resetError}</div>
              </div>
            )}

            <form onSubmit={handleSaveNewPin} className="space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="new-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  New 4-Digit PIN <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="new-pin"
                    type={showNewPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Enter 4 digits"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={`${inputBaseClass} pr-10 text-base font-mono font-bold tracking-[0.35em]`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPin(!showNewPin)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 rounded-lg transition-colors cursor-pointer"
                    aria-label={showNewPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="confirm-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Confirm New PIN <span className="text-rose-500">*</span>
                </Label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="confirm-pin"
                    type={showNewPin ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="Re-enter 4 digits"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className={`${inputBaseClass} text-base font-mono font-bold tracking-[0.35em]`}
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={isResetSubmitting}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-sm active:scale-[0.99] transition-all gap-2 cursor-pointer"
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
                className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white py-1 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="space-y-4">
            {errorMessage && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                <div className="leading-snug font-medium">{errorMessage}</div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              {/* 1. Register Number */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="reg-number" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Register Number <span className="text-rose-500">*</span>
                  </Label>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                    As in roster
                  </span>
                </div>
                <div className="relative">
                  <IdCard className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="reg-number"
                    type="text"
                    autoComplete="username"
                    placeholder="e.g. 1A95 or 20261A95"
                    value={registerNumber}
                    onChange={(e) => setRegisterNumber(e.target.value.replace(/\s+/g, '').toUpperCase())}
                    className={`${inputBaseClass} font-sans text-[11px] font-normal tracking-normal placeholder:font-sans placeholder:text-[11px] placeholder:font-normal placeholder:tracking-normal uppercase`}
                    required
                  />
                </div>
              </div>

              {/* 2. Password / PIN */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="student-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    PIN / Password <span className="text-rose-500">*</span>
                  </Label>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                    Default: 1234
                  </span>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="student-pin"
                    type={showPin ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Enter PIN (default: 1234)"
                    value={pin}
                    onChange={(e) => setPin(e.target.value)}
                    className={`${inputBaseClass} pr-10 font-sans text-[11px] font-normal tracking-normal placeholder:font-sans placeholder:text-[11px] placeholder:font-normal placeholder:tracking-normal`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPin(!showPin)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 focus:outline-hidden p-1.5 rounded-lg transition-colors cursor-pointer"
                    aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                  >
                    {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={openForgotPin}
                    className="text-[11.5px] font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline transition-colors cursor-pointer"
                  >
                    Forgot PIN?
                  </button>
                </div>
              </div>

              {/* 3. Institution Code */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="inst-code" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Institution Code <span className="text-rose-500">*</span>
                  </Label>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                    3-digit code
                  </span>
                </div>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    id="inst-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="e.g. 001"
                    maxLength={3}
                    value={institutionCode}
                    onChange={(e) => setInstitutionCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                    className={`${inputBaseClass} font-sans text-[11px] font-normal tracking-normal placeholder:font-sans placeholder:text-[11px] placeholder:font-normal placeholder:tracking-normal`}
                    required
                  />
                </div>
              </div>

              {/* First Time Helper */}
              <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 rounded-xl space-y-0.5 text-left">
                <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-400 font-bold text-[11px]">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>First Time Logging In?</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                  Use default PIN <strong className="text-slate-900 dark:text-white">1234</strong>. You can change it inside the portal.
                </p>
              </div>

              {/* Primary Submit Button */}
              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm shadow-sm active:scale-[0.99] gap-2 transition-all cursor-pointer"
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    VERIFYING...
                  </span>
                ) : (
                  <>
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            </form>
          </div>
        )}
        </div>
      </div>

      {/* Subtle Footer */}
      <footer className="text-center pt-4 text-[11px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
        &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
      </footer>
    </div>
  );
}
