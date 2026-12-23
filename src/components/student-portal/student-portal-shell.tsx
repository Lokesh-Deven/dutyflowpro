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
} from 'lucide-react';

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
  } = useStudentPortal();

  const [photoError, setPhotoError] = useState(false);
  const [triedPublicFallback, setTriedPublicFallback] = useState(false);

  // PIN modal state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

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
        toast({
          title: 'PIN Updated',
          description: 'Your new secret PIN has been saved securely.',
        });
        setIsPinModalOpen(false);
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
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
    'flex items-center justify-center gap-1 rounded-full py-2 px-1 text-[10px] font-extrabold tracking-tight uppercase whitespace-nowrap transition-all select-none border';
  const pillActive =
    'bg-indigo-600 text-white border-indigo-500 shadow-sm shadow-indigo-950/40';
  const pillInactive =
    'bg-slate-800/80 text-slate-300 border-slate-700/80 hover:bg-slate-800 hover:text-white';

  return (
    <div
      className="flex-1 w-full flex flex-col bg-[#0b0f19] text-slate-100 overflow-x-hidden print:bg-white print:text-slate-900"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      {/* ===================================================================== */}
      {/* 1. EXACT TOP HEADER BAR (DutyFlow | Refresh Data / College Name)      */}
      {/* ===================================================================== */}
      <header className="px-3.5 pt-3.5 pb-2.5 bg-[#0b0f19] border-b border-slate-800/80 print:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="font-headline font-black text-xl tracking-tight text-white leading-none">
            Duty<span className="text-indigo-400">Flow</span>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            disabled={busyRefreshing}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-100 transition-colors disabled:opacity-60 shrink-0 cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 text-indigo-400', busyRefreshing && 'animate-spin')} />
            <span>Refresh Data</span>
          </button>
        </div>

        <p className="mt-1.5 text-[11.5px] font-semibold text-slate-400 leading-snug line-clamp-1">
          {session?.institutionName || 'Seshadripuram Independent Pre-University College'}
        </p>
      </header>

      {/* ===================================================================== */}
      {/* 2. FIXED / STICKY 2-ROW PILL NAVIGATION CARD                          */}
      {/* ===================================================================== */}
      <nav
        aria-label="Student Portal Navigation"
        className="sticky top-0 z-30 px-3 py-2 bg-[#0b0f19]/95 backdrop-blur-md border-b border-slate-800/70 print:hidden"
      >
        <div className="rounded-2xl bg-slate-900/95 border border-slate-700/80 p-1.5 shadow-lg shadow-black/25 space-y-1.5">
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
          <div className="flex items-center justify-between gap-2.5 rounded-2xl bg-slate-900/90 border border-slate-800 px-3 py-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-12 rounded-full overflow-hidden shrink-0 border-2 border-indigo-400/60 bg-gradient-to-br from-[#1E2A5E] to-[#2D3E82] flex items-center justify-center shadow-sm">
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
                <p className="font-headline font-black text-[13.5px] tracking-wide text-white uppercase leading-tight truncate">
                  {(session.studentName || '').toUpperCase()}
                </p>
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="font-mono text-[10.5px] font-bold text-indigo-300 bg-indigo-950/70 border border-indigo-800/80 px-1.5 py-0.5 rounded">
                    {session.registerNumber}
                  </span>
                  {session.section && (
                    <span className="text-[10.5px] font-semibold text-slate-400 truncate">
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
              className="w-8 h-8 rounded-full bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/60 text-rose-300 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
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
        <DialogContent className="w-[calc(100vw-24px)] max-w-[400px] bg-slate-900 border border-slate-700 text-white rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-indigo-950/80 text-indigo-300 rounded-lg border border-indigo-800/80">
                <KeyRound className="w-4 h-4" />
              </div>
              <DialogTitle className="font-headline text-base font-bold text-white">
                Manage Student PIN
              </DialogTitle>
            </div>
            <p className="text-xs text-slate-400">
              Update your secret PIN for <strong className="text-slate-200">{session?.registerNumber}</strong>.
            </p>
          </DialogHeader>

          {pinError && (
            <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-800 text-rose-300 text-xs font-medium">
              {pinError}
            </div>
          )}

          <form onSubmit={handlePinSubmit} className="space-y-3 py-1">
            <div className="space-y-1">
              <Label htmlFor="shell-curr-pin" className="text-xs font-bold text-slate-300">
                Current PIN
              </Label>
              <Input
                id="shell-curr-pin"
                type="password"
                placeholder="Enter current PIN"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-800/70 border-slate-700 text-white"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="shell-new-pin" className="text-xs font-bold text-slate-300">
                New PIN (min 4 characters)
              </Label>
              <Input
                id="shell-new-pin"
                type="password"
                placeholder="e.g. 5678"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-800/70 border-slate-700 text-white"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="shell-confirm-pin" className="text-xs font-bold text-slate-300">
                Confirm New PIN
              </Label>
              <Input
                id="shell-confirm-pin"
                type="password"
                placeholder="Re-enter new PIN"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className="text-xs font-semibold h-10 bg-slate-800/70 border-slate-700 text-white"
                required
              />
            </div>

            <DialogFooter className="pt-2 flex flex-row justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPinModalOpen(false)}
                className="text-xs h-9 border-slate-700 text-slate-200 hover:bg-slate-800"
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
    </div>
  );
}
