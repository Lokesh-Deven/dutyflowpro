'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import {
  isValidStudentPhotoUrl,
  normalizeStudentPhotoUrl,
  withCacheBuster,
} from '@/lib/student-master-service';
import { getInvigilatorInitial, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  RefreshCw,
  LogOut,
  KeyRound,
  BookOpen,
  CalendarClock,
  CalendarRange,
  Ticket,
  Trophy,
  Sun,
  Moon,
} from 'lucide-react';

function formatStudentNameTitleCase(name?: string): string {
  if (!name) return '';
  return name
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((word) => {
      if (!word) return '';
      if (/^[a-z](?:\.[a-z])+\.?$/i.test(word)) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

interface StudentPortalShellProps {
  children: React.ReactNode;
  onRefresh?: () => Promise<void> | void;
  isExternalRefreshing?: boolean;
}

export function StudentPortalShell({
  children,
  onRefresh,
  isExternalRefreshing = false,
}: StudentPortalShellProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const {
    session,
    isSyncing,
    logout,
    changePin,
    refreshExaminations,
    isPinModalOpen,
    setIsPinModalOpen,
    portalTheme,
    togglePortalTheme,
  } = useStudentPortal();

  const [photoError, setPhotoError] = useState(false);
  const [triedPublicFallback, setTriedPublicFallback] = useState(false);

  // PIN modal state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [isPinSuccessOpen, setIsPinSuccessOpen] = useState(false);

  const busyRefreshing = isSyncing || isExternalRefreshing;

  const isHallTicketTab =
    pathname === '/student/my-examination' && searchParams?.get('view') === 'hall-ticket';
  const isMyExamsTab = pathname === '/student/my-examination' && !isHallTicketTab;
  const isTimetableTab = pathname === '/student/examination-timetable';
  const isCalendarTab = pathname === '/student/examination-calendar';
  const isResultsTab = pathname === '/student/results';

  const handleRefresh = async () => {
    try {
      await refreshExaminations();
      if (onRefresh) {
        await onRefresh();
      }
      toast({
        title: 'Data Refreshed',
        description: 'Latest records synchronized from Supabase.',
      });
    } catch (_) {
      toast({
        title: 'Sync Notice',
        description: 'Showing latest available student records.',
      });
    }
  };

  const handleLogout = () => {
    logout();
    toast({
      title: 'Logged Out',
      description: 'You have been signed out from Student Access.',
    });
    router.push('/student/login');
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!currentPin.trim()) {
      setPinError('Please enter your current PIN.');
      return;
    }
    if (newPin.trim().length < 4) {
      setPinError('New PIN must be at least 4 characters long.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('New PIN and Confirm PIN do not match.');
      return;
    }

    setIsChangingPin(true);
    try {
      const res = await changePin(currentPin, newPin);
      if (res.success) {
        setIsPinModalOpen(false);
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
        setIsPinSuccessOpen(true);
      } else {
        setPinError(res.error || 'Failed to update PIN.');
      }
    } finally {
      setIsChangingPin(false);
    }
  };

  const normalizedPhoto = session?.photoUrl ? normalizeStudentPhotoUrl(session.photoUrl) : '';
  const publicFallbackUrl =
    normalizedPhoto && normalizedPhoto.includes('/storage/v1/object/sign/')
      ? normalizedPhoto.replace('/storage/v1/object/sign/', '/storage/v1/object/public/').split('?')[0]
      : '';
  const activePhotoCandidate =
    triedPublicFallback && publicFallbackUrl ? publicFallbackUrl : normalizedPhoto;
  const validPhotoUrl =
    activePhotoCandidate && isValidStudentPhotoUrl(activePhotoCandidate) && !photoError
      ? withCacheBuster(activePhotoCandidate, session?.photoUpdatedAt)
      : '';
  const studentInitial = getInvigilatorInitial(session?.studentName || 'Student');

  // Reset image error flag whenever a new/updated photo URL arrives via Realtime or Refresh
  useEffect(() => {
    setPhotoError(false);
    setTriedPublicFallback(false);
  }, [session?.photoUrl, session?.photoUpdatedAt]);

  const pillBase =
    'flex items-center justify-center gap-1 rounded-md py-2 px-1 text-[10px] font-extrabold tracking-tight uppercase whitespace-nowrap transition-all select-none border';
  const pillActive =
    'bg-indigo-600 text-white border-indigo-500 shadow-sm shadow-indigo-950/30';
  const pillInactive =
    'bg-slate-100 dark:bg-[#1C1C1C] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#2C2C2C] hover:bg-slate-200 dark:hover:bg-[#262626]';

  return (
    <div
      className="flex-1 w-full flex flex-col bg-[#F8FAFC] dark:bg-[#000000] text-slate-900 dark:text-slate-100 overflow-x-hidden print:bg-white print:text-slate-900 transition-colors duration-200"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      {/* ===================================================================== */}
      {/* 1. EXACT TOP HEADER BAR (DutyFlow | Theme + Refresh / College Name)   */}
      {/* ===================================================================== */}
      <header className="px-3.5 pt-3.5 pb-2.5 bg-white dark:bg-[#0A0A0A] border-b border-slate-200 dark:border-[#1E1E1E] print:hidden transition-colors duration-200">
        <div className="flex items-start justify-between gap-2">
          <div className="inline-flex flex-col items-start shrink-0">
            <div className="font-headline font-black text-[24px] tracking-tight text-slate-900 dark:text-white leading-none whitespace-nowrap">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </div>
            <span className="w-full text-[8.2px] font-semibold tracking-[0.015em] text-slate-500 dark:text-slate-400 mt-0.5 leading-none whitespace-nowrap">
              Your Smart Exam Partner
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={togglePortalTheme}
              aria-label={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              title={portalTheme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1A1A] dark:hover:bg-[#262626] border border-slate-200 dark:border-[#2C2C2C] text-slate-700 dark:text-amber-300 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
            >
              {portalTheme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 transition-transform duration-200" />
              ) : (
                <Moon className="w-3.5 h-3.5 transition-transform duration-200" />
              )}
            </button>

            <button
              type="button"
              onClick={handleRefresh}
              disabled={busyRefreshing}
              className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-[#1A1A1A] dark:hover:bg-[#262626] border border-slate-200 dark:border-[#2C2C2C] text-[11px] font-bold text-slate-800 dark:text-slate-100 transition-colors disabled:opacity-60 shrink-0 cursor-pointer"
            >
              <RefreshCw className={cn('w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400', busyRefreshing && 'animate-spin')} />
              <span>Refresh Data</span>
            </button>
          </div>
        </div>

        {/* Prominent Borderless Sharp-Edged Institution Name Container */}
        <div className="mt-2.5 rounded-none border-0 bg-slate-100/80 dark:bg-[#141414] px-3 py-2 transition-colors duration-200">
          <p
            className="text-center font-headline font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap overflow-hidden text-ellipsis leading-tight"
            style={{ fontSize: 'clamp(9.5px, 2.95vw, 14px)' }}
            title={session?.institutionName || 'Seshadripuram Independent Pre-University College'}
          >
            {session?.institutionName || 'Seshadripuram Independent Pre-University College'}
          </p>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* 2. FIXED / STICKY 2-ROW PILL NAVIGATION CARD                          */}
      {/* ===================================================================== */}
      <nav
        aria-label="Student Portal Navigation"
        className="sticky top-0 z-30 px-3 py-2 bg-[#F8FAFC]/95 dark:bg-[#000000]/95 backdrop-blur-md border-b border-slate-200/80 dark:border-[#1E1E1E] print:hidden transition-colors duration-200"
      >
        <div className="rounded-2xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] p-1.5 shadow-sm dark:shadow-lg dark:shadow-black/50 space-y-1.5">
          {/* Row 1: MY EXAMS | TIMETABLE | EXAM CALENDAR */}
          <div className="grid grid-cols-3 gap-1.5">
            <Link
              href="/student/my-examination"
              className={cn(pillBase, isMyExamsTab ? pillActive : pillInactive)}
            >
              <BookOpen className="w-3 h-3 shrink-0" />
              <span>MY EXAMS</span>
            </Link>

            <Link
              href="/student/examination-timetable"
              className={cn(pillBase, isTimetableTab ? pillActive : pillInactive)}
            >
              <CalendarClock className="w-3 h-3 shrink-0" />
              <span>TIMETABLE</span>
            </Link>

            <Link
              href="/student/examination-calendar"
              className={cn(pillBase, isCalendarTab ? pillActive : pillInactive)}
            >
              <CalendarRange className="w-3 h-3 shrink-0" />
              <span>EXAM CALENDAR</span>
            </Link>
          </div>

          {/* Row 2: HALL TICKET | RESULTS | PIN */}
          <div className="grid grid-cols-3 gap-1.5">
            <Link
              href="/student/my-examination?view=hall-ticket"
              className={cn(pillBase, isHallTicketTab ? pillActive : pillInactive)}
            >
              <Ticket className="w-3 h-3 shrink-0" />
              <span>HALL TICKET</span>
            </Link>

            <Link
              href="/student/results"
              className={cn(pillBase, isResultsTab ? pillActive : pillInactive)}
            >
              <Trophy className="w-3 h-3 shrink-0" />
              <span>RESULTS</span>
            </Link>

            <button
              type="button"
              onClick={() => setIsPinModalOpen(true)}
              className={cn(pillBase, isPinModalOpen ? pillActive : pillInactive, 'cursor-pointer')}
            >
              <KeyRound className="w-3 h-3 shrink-0" />
              <span>PIN</span>
            </button>
          </div>
        </div>
      </nav>

      {/* ===================================================================== */}
      {/* 3. STUDENT PROFILE STRIP (Circular Photo + UPPERCASE NAME)            */}
      {/* ===================================================================== */}
      {session && (
        <div className="px-3 pt-2.5 pb-1 print:hidden">
          <div className="flex items-center justify-between gap-2.5 rounded-none border-0 bg-white dark:bg-[#141414] px-3 py-2.5 transition-colors duration-200">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border-2 border-indigo-500/60 bg-gradient-to-br from-[#1E2A5E] to-[#2D3E82] flex items-center justify-center shadow-sm">
                {validPhotoUrl ? (
                  <img
                    src={validPhotoUrl}
                    alt={session.studentName}
                    onError={() => {
                      if (!triedPublicFallback && publicFallbackUrl) {
                        setTriedPublicFallback(true);
                      } else {
                        setPhotoError(true);
                      }
                    }}
                    className="w-full h-full object-cover"
                    style={{ objectPosition: 'top center' }}
                  />
                ) : (
                  <span className="font-headline font-bold text-2xl leading-none text-white select-none">
                    {studentInitial}
                  </span>
                )}
              </div>

              <div className="min-w-0">
                <p className="font-headline font-black text-lg tracking-wide text-slate-900 dark:text-white leading-tight break-words">
                  {formatStudentNameTitleCase(session.studentName)}
                </p>
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <span className="font-mono text-[10.5px] font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/70 border border-indigo-200 dark:border-indigo-800/80 px-1.5 py-0.5 rounded">
                    {session.registerNumber}
                  </span>
                  {session.section && (
                    <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                      {session.section}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Log Out"
              aria-label="Log Out"
              className="group flex flex-col items-center justify-center shrink-0 cursor-pointer text-rose-600 dark:text-rose-300"
            >
              <span className="w-8 h-8 rounded-full bg-rose-50 group-hover:bg-rose-100 dark:bg-rose-950/50 dark:group-hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center transition-colors">
                <LogOut className="w-3.5 h-3.5" />
              </span>
              <span className="text-[9px] leading-none mt-0.5 font-medium whitespace-nowrap transition-colors">
                Log Out
              </span>
            </button>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 4. MAIN SCROLLABLE VERTICAL CONTENT (ZERO HORIZONTAL OVERFLOW)        */}
      {/* ===================================================================== */}
      <main
        className="flex-1 w-full min-w-0 overflow-x-hidden px-3 py-2.5 space-y-3"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        {children}
      </main>

      {/* ===================================================================== */}
      {/* 5. SECURE PIN MANAGEMENT MODAL (Supabase-backed)                      */}
      {/* ===================================================================== */}
      <Dialog open={isPinModalOpen} onOpenChange={setIsPinModalOpen}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-[400px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#2A2A2A] text-slate-900 dark:text-white rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/80 text-indigo-600 dark:text-indigo-300 rounded-lg border border-indigo-200 dark:border-indigo-800/80">
                <KeyRound className="w-4 h-4" />
              </div>
              <DialogTitle className="font-headline text-base font-bold text-slate-900 dark:text-white">
                Manage Student PIN
              </DialogTitle>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update your secret PIN for <strong className="text-slate-900 dark:text-slate-200">{session?.registerNumber}</strong>.
            </p>
          </DialogHeader>

          {pinError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {pinError}
            </div>
          )}

          <form onSubmit={handlePinSubmit} className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="shell-curr-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Current PIN
              </Label>
              <Input
                id="shell-curr-pin"
                type="password"
                placeholder="Enter current PIN"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-50 dark:bg-[#1E1E1E] border-slate-200 dark:border-[#2C2C2C] text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="shell-new-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                New PIN (min 4 characters)
              </Label>
              <Input
                id="shell-new-pin"
                type="password"
                placeholder="e.g. 5678"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-50 dark:bg-[#1E1E1E] border-slate-200 dark:border-[#2C2C2C] text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="shell-confirm-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Confirm New PIN
              </Label>
              <Input
                id="shell-confirm-pin"
                type="password"
                placeholder="Re-enter new PIN"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-50 dark:bg-[#1E1E1E] border-slate-200 dark:border-[#2C2C2C] text-slate-900 dark:text-white"
                required
              />
            </div>

            <DialogFooter className="pt-2 flex flex-row justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPinModalOpen(false)}
                className="text-xs h-9 border-slate-200 dark:border-[#2C2C2C] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#242424]"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isChangingPin}
                className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs h-9 px-5"
              >
                {isChangingPin ? 'Saving...' : 'Update PIN'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* "New PIN updated" Confirmation Pop-Up */}
      <Dialog open={isPinSuccessOpen} onOpenChange={setIsPinSuccessOpen}>
        <DialogContent className="w-[calc(100vw-32px)] max-w-[340px] bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#2A2A2A] text-slate-900 dark:text-white rounded-2xl p-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-300/70 dark:border-emerald-700/70">
            <KeyRound className="h-6 w-6 text-emerald-600 dark:text-emerald-400" />
          </div>
          <DialogHeader className="text-center sm:text-center space-y-1">
            <DialogTitle className="font-headline text-lg font-extrabold text-slate-900 dark:text-white text-center">
              New PIN updated
            </DialogTitle>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Your custom PIN is now active. Use it the next time you sign in.
            </p>
          </DialogHeader>
          <div className="mt-4">
            <Button
              type="button"
              onClick={() => setIsPinSuccessOpen(false)}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm"
            >
              OK
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
