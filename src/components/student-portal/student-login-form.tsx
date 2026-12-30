"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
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
  Building2,
  IdCard,
  Lock,
  Calendar,
  KeyRound,
  CheckCircle2,
  Sun,
  Moon,
} from 'lucide-react';

function CompactAcademicIllustration({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 90"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Exam Sheet */}
      <rect
        x="18"
        y="22"
        width="56"
        height="60"
        rx="9"
        fill="#FFFFFF"
        fillOpacity="0.95"
        stroke="#BFDBFE"
        strokeWidth="1.5"
      />
      <rect x="34" y="17" width="24" height="9" rx="4" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1" />
      <rect x="28" y="34" width="26" height="4" rx="2" fill="#CBD5E1" />
      <rect x="28" y="43" width="36" height="3.5" rx="1.75" fill="#E2E8F0" />
      <rect x="27" y="53" width="38" height="17" rx="5" fill="#EFF6FF" stroke="#60A5FA" strokeWidth="1" />
      <circle cx="36" cy="61.5" r="4.5" fill="#2563EB" />
      <path d="M33.8 61.6L35.4 63.2L38.3 60" stroke="#FFFFFF" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="44" y="58.5" width="16" height="3" rx="1.5" fill="#1E40AF" />
      <rect x="44" y="63.5" width="11" height="2.5" rx="1.25" fill="#60A5FA" />

      {/* Graduation Cap */}
      <g transform="translate(52, 2) rotate(12)">
        <polygon points="28,2 56,14 28,26 0,14" fill="#1E3A8A" stroke="#93C5FD" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M12,19V28C12,32 19,35 28,35C37,35 44,32 44,28V19L28,26L12,19Z" fill="#1E40AF" stroke="#BFDBFE" strokeWidth="1" />
        <path d="M48,14V26" stroke="#FCD34D" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="48" cy="27.5" r="2.5" fill="#FBBF24" />
      </g>

      {/* Sparkle */}
      <path d="M10 18L11.5 22L15.5 23.5L11.5 25L10 29L8.5 25L4.5 23.5L8.5 22L10 18Z" fill="#FDE68A" opacity="0.9" />
    </svg>
  );
}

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
    'h-11 py-3 pl-10 rounded-xl bg-[#F1F5FF] dark:bg-[#1E293B] border border-blue-100 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-[#1E293B] focus-visible:border-2 focus-visible:border-blue-600 focus-visible:ring-4 focus-visible:ring-blue-500/15 focus-visible:ring-offset-0 transition-all';

  return (
    <div className="w-full max-w-[390px] min-h-[100dvh] sm:min-h-0 mx-auto flex flex-col overflow-x-hidden bg-white dark:bg-[#0F172A] sm:rounded-3xl sm:overflow-hidden sm:shadow-[0_20px_55px_-12px_rgba(30,58,138,0.28)] sm:dark:shadow-[0_20px_55px_-12px_rgba(0,0,0,0.82)] sm:border sm:border-blue-100/80 sm:dark:border-slate-800/80 animate-in fade-in slide-in-from-bottom-2 duration-400">
      {/* ================================================================= */}
      {/* 1. COMPACT ROYAL-BLUE CURVED WAVE HEADER                          */}
      {/* ================================================================= */}
      <div
        className="relative flex flex-col justify-between text-white overflow-hidden shrink-0"
        style={{
          background: 'linear-gradient(145deg, #1E3A8A 0%, #2563EB 54%, #4F46E5 100%)',
        }}
      >
        {/* Subtle Translucent Geometric Facets */}
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -top-12 -right-10 w-40 h-40 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute bottom-2 -left-10 w-36 h-36 rounded-full bg-indigo-300/15 blur-2xl" />
          <svg
            viewBox="0 0 400 220"
            className="absolute inset-0 w-full h-full opacity-[0.11]"
            preserveAspectRatio="xMidYMid slice"
          >
            <polygon points="0,0 220,0 110,120 0,90" fill="#FFFFFF" />
            <polygon points="260,10 400,0 400,150 210,100" fill="#DBEAFE" />
          </svg>
        </div>

        {/* Top Action Row (Circular Back Button + Theme Toggle) */}
        <div className="relative z-10 flex items-center justify-between px-4 pt-3.5">
          <Link
            href="/"
            aria-label="Back to DutyFlow Sign In"
            title="Back to DutyFlow"
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-sm transition-all hover:scale-105 active:scale-95"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>

          <button
            type="button"
            onClick={togglePortalTheme}
            aria-label={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/25 text-white flex items-center justify-center shadow-sm transition-all hover:scale-105 active:scale-95 cursor-pointer"
          >
            {portalTheme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-200" />
            ) : (
              <Moon className="w-4 h-4 text-blue-50" />
            )}
          </button>
        </div>

        {/* Compact Brand + Heading + Mini Inline Illustration */}
        <div className="relative z-10 px-5 pt-3 pb-1 flex items-center justify-between gap-2">
          <div className="min-w-0 flex flex-col items-start text-left">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-headline font-black text-[22px] tracking-tight text-white leading-none">
                DutyFlow
              </span>
              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider bg-white/18 text-blue-50 border border-white/30 backdrop-blur-sm">
                MY EXAM
              </span>
            </div>
            <span className="text-[10.5px] font-semibold tracking-wide text-blue-100/90 mt-0.5 leading-none">
              Your Smart Exam Partner
            </span>

            <h1 className="font-headline font-black text-2xl tracking-tight text-white mt-2.5 leading-tight">
              {viewMode === 'login'
                ? 'Student Portal'
                : viewMode === 'reset-verify'
                  ? 'Verify Identity'
                  : 'Set New PIN'}
            </h1>
            <p className="text-[11.5px] text-blue-100/90 font-medium leading-snug mt-0.5">
              {viewMode === 'login'
                ? 'Check your exam schedule & seating.'
                : viewMode === 'reset-verify'
                  ? 'Confirm your details & Date of Birth.'
                  : 'Choose a new 4-digit numeric PIN.'}
            </p>
          </div>

          <CompactAcademicIllustration className="w-[88px] h-auto shrink-0 drop-shadow-[0_8px_14px_rgba(15,23,42,0.3)] -mr-1" />
        </div>

        {/* Compact Multi-Layered Curved Wave Bottom Divider */}
        <div className="relative z-10 w-full -mb-px mt-1" aria-hidden="true">
          <svg
            viewBox="0 0 1440 110"
            className="w-full h-8 sm:h-9 block"
            preserveAspectRatio="none"
          >
            <path
              d="M0,56 C260,112 520,0 780,46 C1040,92 1260,18 1440,54 L1440,110 L0,110 Z"
              fill="#FFFFFF"
              fillOpacity="0.18"
            />
            <path
              d="M0,74 C320,22 640,112 960,58 C1180,22 1320,52 1440,70 L1440,110 L0,110 Z"
              fill="#FFFFFF"
              fillOpacity="0.34"
            />
            <path
              d="M0,88 C280,44 580,108 900,76 C1140,52 1310,68 1440,86 L1440,110 L0,110 Z"
              className="fill-white dark:fill-[#0F172A] transition-colors duration-200"
            />
          </svg>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. COMPACT FORM SURFACE                                           */}
      {/* ================================================================= */}
      <div className="flex-1 flex flex-col justify-between px-5 py-4 bg-white dark:bg-[#0F172A] transition-colors duration-200">
        <div className="w-full space-y-3.5">
          {viewMode === 'reset-verify' ? (
            <>
              <div className="space-y-0.5">
                <div className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-bold text-xs">
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span>Reset Your PIN</span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Verify your identity using your Date of Birth.
                </p>
              </div>

              {resetError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-[11.5px] flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div className="leading-snug font-semibold">{resetError}</div>
                </div>
              )}

              <form onSubmit={handleVerifyIdentity} className="space-y-3">
                <div className="space-y-1">
                  <Label
                    htmlFor="reset-inst-code"
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Institution Code <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="reset-inst-code"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. 001"
                      maxLength={3}
                      value={resetInstCode}
                      onChange={(e) => setResetInstCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                      className={`${inputBaseClass} text-sm font-mono font-bold tracking-widest`}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label
                    htmlFor="reset-reg-number"
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Register Number <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <IdCard className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="reset-reg-number"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. 1A95"
                      value={resetRegNo}
                      onChange={(e) => setResetRegNo(e.target.value.replace(/\s+/g, '').toUpperCase())}
                      className={`${inputBaseClass} text-sm font-semibold tracking-wider uppercase`}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label
                    htmlFor="reset-dob"
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Date of Birth <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="reset-dob"
                      type="date"
                      value={resetDob}
                      onChange={(e) => setResetDob(e.target.value)}
                      className={`${inputBaseClass} text-sm font-semibold`}
                      required
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={isResetSubmitting}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#4F46E5] hover:from-[#1D4ED8] hover:via-[#3B82F6] hover:to-[#6366F1] text-white font-bold text-sm shadow-lg shadow-blue-600/30 hover:-translate-y-0.5 active:scale-[0.98] transition-all gap-2 cursor-pointer"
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
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 py-1 transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Login</span>
                </button>
              </form>
            </>
          ) : viewMode === 'reset-pin' ? (
            <>
              <div className="space-y-0.5">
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
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-[11.5px] flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div className="leading-snug font-semibold">{resetError}</div>
                </div>
              )}

              <form onSubmit={handleSaveNewPin} className="space-y-3">
                <div className="space-y-1">
                  <Label
                    htmlFor="new-pin"
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    New 4-Digit PIN <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                  <Label
                    htmlFor="confirm-pin"
                    className="text-xs font-bold text-slate-700 dark:text-slate-200"
                  >
                    Confirm New PIN <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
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
                  className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/25 hover:-translate-y-0.5 active:scale-[0.98] transition-all gap-2 cursor-pointer"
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
                  className="w-full inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 py-1 transition-colors cursor-pointer"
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
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800/80 text-rose-700 dark:text-rose-200 text-[11.5px] flex items-start gap-2 animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
                  <div className="leading-snug font-semibold">{errorMessage}</div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3">
                {/* Institution Code Input */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="inst-code"
                      className="text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Institution Code <span className="text-rose-500">*</span>
                    </Label>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                      3-digit code
                    </span>
                  </div>

                  <div className="relative">
                    <Building2 className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="inst-code"
                      type="text"
                      autoComplete="off"
                      placeholder="e.g. 001"
                      maxLength={3}
                      value={institutionCode}
                      onChange={(e) => setInstitutionCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
                      className={`${inputBaseClass} text-sm font-mono font-bold tracking-widest uppercase`}
                      required
                    />
                  </div>
                </div>

                {/* Register Number Input */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="reg-number"
                      className="text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      Register Number <span className="text-rose-500">*</span>
                    </Label>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                      As in roster
                    </span>
                  </div>

                  <div className="relative">
                    <IdCard className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="reg-number"
                      type="text"
                      autoComplete="username"
                      placeholder="e.g. 1A95 or 20261A95"
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value.replace(/\s+/g, '').toUpperCase())}
                      className={`${inputBaseClass} text-sm font-semibold tracking-wider uppercase`}
                      required
                    />
                  </div>
                </div>

                {/* Password / PIN Input */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <Label
                      htmlFor="student-pin"
                      className="text-xs font-bold text-slate-700 dark:text-slate-200"
                    >
                      PIN / Password <span className="text-rose-500">*</span>
                    </Label>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium whitespace-nowrap">
                      Default: 1234
                    </span>
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-blue-600/80 dark:text-blue-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="student-pin"
                      type={showPin ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter PIN (default: 1234)"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      className={`${inputBaseClass} pr-10 text-sm font-semibold`}
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin(!showPin)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 focus:outline-hidden p-1.5 rounded-lg transition-colors cursor-pointer"
                      aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
                    >
                      {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={openForgotPin}
                      className="text-[11.5px] font-bold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline transition-colors cursor-pointer"
                    >
                      Forgot PIN?
                    </button>
                  </div>
                </div>

                {/* First Time Helper Box */}
                <div className="p-2.5 bg-blue-50/70 dark:bg-slate-800/70 border border-blue-100 dark:border-slate-700/80 rounded-xl space-y-0.5 text-left">
                  <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 font-bold text-[11px]">
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    <span>First Time Logging In?</span>
                  </div>
                  <p className="text-[10.5px] text-slate-600 dark:text-slate-300 leading-snug">
                    Use default PIN <strong className="text-slate-900 dark:text-white">1234</strong>. You can change it inside the portal.
                  </p>
                </div>

                {/* Submit Button */}
                <Button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11 rounded-xl bg-gradient-to-r from-[#1E3A8A] via-[#2563EB] to-[#4F46E5] hover:from-[#1D4ED8] hover:via-[#3B82F6] hover:to-[#6366F1] text-white font-bold text-sm shadow-lg shadow-blue-600/30 hover:shadow-xl hover:shadow-blue-600/35 hover:-translate-y-0.5 active:scale-[0.98] gap-2 transition-all duration-200 cursor-pointer"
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
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Strictly private to your Register Number</span>
              </div>
            </>
          )}
        </div>

        {/* Footer Copyright */}
        <footer className="text-center pt-3 text-[10.5px] font-medium text-slate-400 dark:text-slate-500">
          &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
        </footer>
      </div>
    </div>
  );
}
