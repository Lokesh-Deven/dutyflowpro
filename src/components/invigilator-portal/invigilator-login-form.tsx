"use client";

import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import {
  Loader2,
  Eye,
  EyeOff,
  Building2,
  ArrowRight,
  Info,
  Sun,
  Moon,
} from 'lucide-react';
import Link from 'next/link';

export function InvigilatorLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const { login, portalTheme, togglePortalTheme } = useInvigilatorPortal();

  const [institutionCode, setInstitutionCode] = useState('001');
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Read code query param if passed e.g. /invigilator/login?code=001
  useEffect(() => {
    const codeParam = searchParams.get('code');
    if (codeParam) {
      setInstitutionCode(codeParam.replace(/\D/g, '').slice(0, 3));
    }
  }, [searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const cleanCode = institutionCode.trim();
    const cleanId = identifier.trim();
    const cleanPin = pin.trim();

    if (!cleanCode) {
      setErrorMessage('Please enter your 3-digit Institution Code.');
      return;
    }
    if (!cleanId) {
      setErrorMessage('Please enter your Email ID or Mobile Number.');
      return;
    }
    if (!cleanPin) {
      setErrorMessage('Please enter your Password or PIN.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(cleanCode, cleanId, cleanPin);
      if (res.success && res.session) {
        toast({
          title: 'Login Successful',
          description: `Welcome, ${res.session.name}! Connected to Institution ${res.session.institutionCode}.`,
        });
        router.push('/invigilator/dashboard');
      } else {
        setErrorMessage(res.error || 'Authentication failed. Please verify your credentials.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An unexpected error occurred during login.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-[390px] mx-auto flex-1 flex flex-col">
      {/* Top Row: DutyFlow Title + Tagline (Left) & Theme Toggle (Right) */}
      <header className="w-full flex items-center justify-between gap-3 pb-4 shrink-0">
        <div className="flex flex-col items-start text-left min-w-0">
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

      {/* Main Login Card */}
      <div className="my-auto w-full bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl shadow-xl shadow-slate-200/60 dark:shadow-black/40 px-5 py-6 space-y-4 transition-colors duration-200">
        {/* Heading (Decorative icon removed, bold title) */}
        <div className="text-center">
          <h1 className="font-headline font-black text-2xl tracking-tight text-slate-900 dark:text-white leading-tight">
            Invigilator Login
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
            Access your allotted duties &amp; room attendance
          </p>
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs leading-relaxed animate-in fade-in flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5">
          {/* Institution Code Field */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="inv-inst-code" className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                Institution Code
              </Label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">3 digits (e.g. 001)</span>
            </div>
            <Input
              id="inv-inst-code"
              type="text"
              maxLength={3}
              placeholder="e.g. 001"
              value={institutionCode}
              onChange={(e) => setInstitutionCode(e.target.value.replace(/\D/g, '').slice(0, 3))}
              className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm font-mono font-bold tracking-widest text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-indigo-600"
              required
            />
          </div>

          {/* Identifier Field */}
          <div className="space-y-1">
            <Label htmlFor="inv-identifier" className="text-xs font-bold text-slate-700 dark:text-slate-200">
              Email / Mobile Number
            </Label>
            <Input
              id="inv-identifier"
              type="text"
              placeholder="e.g. name@college.edu or 9876543210"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-indigo-600"
              required
            />
          </div>

          {/* PIN / Password Field */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <Label htmlFor="inv-pin" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Password / PIN
              </Label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">Default: 1234</span>
            </div>
            <div className="relative">
              <Input
                id="inv-pin"
                type={showPin ? 'text' : 'password'}
                placeholder="Enter PIN (default: 1234)"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-indigo-600 pr-10"
                required
              />
              <button
                type="button"
                onClick={() => setShowPin(!showPin)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 transition-colors cursor-pointer"
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* First-time login helpful tip */}
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-[11px] text-slate-600 dark:text-slate-300 leading-snug flex items-start gap-2">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-indigo-600 dark:text-indigo-400" />
            <div>
              <strong className="text-slate-800 dark:text-white">First-time login?</strong> Use PIN{' '}
              <code className="font-mono font-bold text-indigo-600 dark:text-indigo-400">1234</code> or the last 4 digits of your registered mobile number.
            </div>
          </div>

          {/* Submit Button */}
          <Button
            type="submit"
            disabled={isSubmitting}
            className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm shadow-sm active:scale-[0.99] transition-all cursor-pointer"
          >
            {isSubmitting ? (
              <span className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                VERIFYING...
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                Sign In
                <ArrowRight className="w-4 h-4" />
              </span>
            )}
          </Button>
        </form>

        {/* Bottom Switcher */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11.5px] text-slate-500 dark:text-slate-400">
          <Link href="/" className="hover:text-slate-800 dark:hover:text-slate-200 transition-colors">
            ← College Admin
          </Link>
          <Link href="/student/login" className="hover:text-indigo-600 dark:hover:text-indigo-400 font-semibold transition-colors">
            Student Portal →
          </Link>
        </div>
      </div>

      {/* Footer */}
      <footer className="text-center pt-4 text-[10.5px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
        &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
      </footer>
    </div>
  );
}
