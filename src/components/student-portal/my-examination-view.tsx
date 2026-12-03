"use client";

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useStudentPortal } from '@/lib/student-portal-context';
import { StudentExaminationDetail } from '@/lib/student-portal-types';
import { generateFullPageIndividualHallTicketPdf, downloadIndividualFullPageHallTicketPdf } from '@/lib/hall-ticket-pdf-service';
import { getInvigilatorInitial, cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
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
  GraduationCap,
  Calendar,
  CalendarClock,
  CalendarRange,
  Clock,
  MapPin,
  Armchair,
  BookOpen,
  LogOut,
  RefreshCw,
  KeyRound,
  ShieldCheck,
  Building2,
  ChevronRight,
  Printer,
  Sparkles,
  Info,
  CheckCircle2,
  AlertCircle,
  Trophy,
  Ticket,
  Eye,
  Download,
  Loader2,
} from 'lucide-react';

function cleanBenchLabel(benchNumber?: string, benchSide?: string): string {
  if (!benchNumber) return 'Bench';
  const cleaned = benchNumber
    .replace(/\s*\(?\bRow\s*\d+\b\)?/gi, '')
    .trim();
  if (!cleaned) return 'Bench';
  if (/^\d+$/.test(cleaned) && benchSide) {
    const prefix = benchSide === 'LEFT' ? 'L' : benchSide === 'MIDDLE' ? 'M' : 'R';
    return `${prefix}${cleaned}`;
  }
  return cleaned;
}

export function MyExaminationView() {
  const router = useRouter();
  const { toast } = useToast();
  const {
    session,
    examinations,
    publishedHallTicket,
    isLoading,
    isSyncing,
    logout,
    changePin,
    refreshExaminations,
  } = useStudentPortal();

  const [isHallTicketViewerOpen, setIsHallTicketViewerOpen] = useState(false);
  const [hallTicketBlobUrl, setHallTicketBlobUrl] = useState<string | null>(null);
  const [isGeneratingHallTicket, setIsGeneratingHallTicket] = useState(false);

  // Change PIN modal state
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [isChangingPin, setIsChangingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);

  // Active selected exam tab (defaults to first/primary exam)
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);

  // Pull active exam (either selected or top upcoming)
  const activeExam: StudentExaminationDetail | undefined =
    examinations.find((e) => e.id === selectedExamId) || examinations[0];

  const handleManualRefresh = async () => {
    try {
      await refreshExaminations();
      toast({
        title: 'Data Synchronized',
        description: 'Latest examination schedules and seating allocations updated from cloud.',
      });
    } catch (_) {
      toast({
        title: 'Sync Notice',
        description: 'Showing latest available examination schedule.',
      });
    }
  };

  const handleLogout = () => {
    logout();
    toast({
      title: 'Logged Out',
      description: 'You have been safely signed out from Student Access.',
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
      setPinError('New PIN must be at least 4 digits/characters long.');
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
          title: 'PIN Updated Successfully',
          description: 'Your new secret PIN has been saved. Please use it for next login.',
        });
        setIsPinModalOpen(false);
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
      } else {
        setPinError(res.error || 'Failed to update PIN. Please verify your current PIN.');
      }
    } finally {
      setIsChangingPin(false);
    }
  };

  const handlePrintSlip = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  const handleViewHallTicket = async () => {
    if (!publishedHallTicket?.profile || !session) return;
    setIsHallTicketViewerOpen(true);
    setIsGeneratingHallTicket(true);
    try {
      const doc = await generateFullPageIndividualHallTicketPdf(
        {
          institutionName: session.institutionName || 'Examination Center',
          examName: publishedHallTicket.examName || 'Examination',
          timetable: publishedHallTicket.timetable || null,
          allocations: publishedHallTicket.allocations || [],
          signatory: publishedHallTicket.signatory || undefined,
        },
        publishedHallTicket.profile
      );
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      setHallTicketBlobUrl(url);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Preview Failed',
        description: err?.message || 'Could not render Hall Ticket PDF preview.',
      });
      setIsHallTicketViewerOpen(false);
    } finally {
      setIsGeneratingHallTicket(false);
    }
  };

  const handleCloseHallTicketViewer = () => {
    if (hallTicketBlobUrl) {
      URL.revokeObjectURL(hallTicketBlobUrl);
      setHallTicketBlobUrl(null);
    }
    setIsHallTicketViewerOpen(false);
  };

  const handleDownloadHallTicket = async () => {
    if (!publishedHallTicket?.profile || !session) return;
    setIsGeneratingHallTicket(true);
    try {
      await downloadIndividualFullPageHallTicketPdf(
        {
          institutionName: session.institutionName || 'Examination Center',
          examName: publishedHallTicket.examName || 'Examination',
          timetable: publishedHallTicket.timetable || null,
          allocations: publishedHallTicket.allocations || [],
          signatory: publishedHallTicket.signatory || undefined,
        },
        publishedHallTicket.profile
      );
      toast({
        title: 'Hall Ticket Downloaded',
        description: `Your official Hall Ticket (${session.registerNumber}) has been downloaded.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: err?.message || 'Could not download Hall Ticket PDF.',
      });
    } finally {
      setIsGeneratingHallTicket(false);
    }
  };

  if (isLoading && !session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <div className="w-10 h-10 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">
          Loading Examination Details...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="p-3 bg-rose-50 text-rose-600 rounded-2xl border border-rose-100">
          <AlertCircle className="w-8 h-8" />
        </div>
        <div>
          <h2 className="text-lg font-black text-slate-900">Session Required</h2>
          <p className="text-xs text-slate-500 mt-1 max-w-xs">
            Please log in with your Register Number to view your examination information.
          </p>
        </div>
        <Button
          onClick={() => router.push('/student/login')}
          className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-5 rounded-xl"
        >
          Go to Student Login
        </Button>
      </div>
    );
  }

  const studentInitial = getInvigilatorInitial(session.studentName);

  return (
    <div className="flex-1 max-w-4xl w-full mx-auto p-3.5 sm:p-6 lg:p-8 space-y-5 print:p-0 print:m-0 print:max-w-none">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER BAR: Institution & Portal Navigation */}
      {/* ========================================================================= */}
      <header className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-slate-800 print:hidden">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-headline font-black text-base sm:text-lg tracking-tight text-slate-900 dark:text-white">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </span>
            <Badge
              variant="outline"
              className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 text-[10px] font-bold py-0 h-4"
            >
              Student
            </Badge>
            {session.institutionCode && (
              <Badge
                variant="outline"
                className="bg-purple-50 dark:bg-purple-950/60 text-[#6342e8] dark:text-purple-300 border-purple-200 dark:border-purple-800 font-mono text-[10px] font-bold py-0 h-4"
              >
                Code: {session.institutionCode}
              </Badge>
            )}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate max-w-[220px] sm:max-w-xs">
            {session.institutionName || 'Examination Center'}
          </p>
        </div>

        {/* Action Controls & Navigation Switcher */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Navigation Switcher */}
          <div className="bg-slate-100 dark:bg-slate-800 p-1 rounded-xl flex items-center border border-slate-200/80 dark:border-slate-700">
            <div className="px-2.5 py-1 rounded-lg text-xs font-bold bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden xs:inline">My Slip</span>
            </div>
            <Link
              href="/student/examination-timetable"
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center gap-1.5"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Timetable</span>
            </Link>
            <Link
              href="/student/examination-calendar"
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors flex items-center gap-1.5"
            >
              <CalendarRange className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Calendar</span>
            </Link>
            <Link
              href="/student/results"
              className="px-2.5 py-1 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-400 transition-colors flex items-center gap-1.5"
            >
              <Trophy className="w-3.5 h-3.5 text-amber-500" />
              <span>Results</span>
            </Link>
          </div>

          <Button
            size="sm"
            variant="ghost"
            disabled={isSyncing}
            onClick={handleManualRefresh}
            title="Refresh examination schedule from cloud"
            className="h-8 px-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg flex items-center gap-1.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400", isSyncing && "animate-spin")} />
            <span className="hidden sm:inline">Refresh Data</span>
          </Button>

          <Button
            size="sm"
            variant="outline"
            onClick={handlePrintSlip}
            className="h-8 text-xs font-semibold px-2.5 gap-1.5 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg hidden sm:inline-flex"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Slip</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => setIsPinModalOpen(true)}
            title="Change PIN"
            className="h-8 text-xs font-semibold px-2 gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-lg hidden sm:inline-flex"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>PIN</span>
          </Button>

          <Button
            size="sm"
            variant="ghost"
            onClick={handleLogout}
            className="h-8 text-xs font-bold px-2.5 gap-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:text-rose-700 dark:hover:text-rose-300 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">Log Out</span>
          </Button>
        </div>
      </header>

      {/* ========================================================================= */}
      {/* 2. STUDENT IDENTITY CARD */}
      {/* ========================================================================= */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs relative overflow-hidden">
        {/* Decorative corner glow */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-50 dark:bg-indigo-950/40 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div className="flex items-center gap-3.5">
            {/* Monogram Avatar adhering strictly to Invigilator/Avatar Monogram Rule */}
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#1E2A5E] to-[#2D3E82] text-white flex items-center justify-center shrink-0 shadow-md shadow-indigo-950/15 border-2 border-white dark:border-slate-800">
              <span className="font-headline font-black text-2xl sm:text-3xl leading-none select-none">
                {studentInitial}
              </span>
            </div>

            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-headline text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-tight">
                  {session.studentName}
                </h1>
                <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-bold text-[10px] px-2 py-0 h-4">
                  Verified Candidate
                </Badge>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-medium flex-wrap pt-0.5">
                <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md border border-indigo-100 dark:border-indigo-800">
                  Reg No: {session.registerNumber}
                </span>
                {session.section && (
                  <span className="text-slate-500 dark:text-slate-400">
                    Section: <strong className="text-slate-800 dark:text-slate-200">{session.section}</strong>
                  </span>
                )}
                {session.courseStream && (
                  <span className="text-slate-500 dark:text-slate-400">
                    Course: <strong className="text-slate-800 dark:text-slate-200">{session.courseStream}</strong>
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:self-center border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-100 dark:border-slate-800">
            <button
              onClick={() => setIsPinModalOpen(true)}
              className="sm:hidden text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-700 dark:hover:text-indigo-400 inline-flex items-center gap-1 py-1"
            >
              <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Change PIN</span>
            </button>
          </div>
        </div>
      </section>

      {/* ========================================================================= */}
      {/* 2b. HALL TICKET SECTION (Published by Institution) */}
      {/* ========================================================================= */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs print:hidden">
        {publishedHallTicket?.profile ? (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
                <Ticket className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="font-headline font-bold text-sm sm:text-base text-slate-900 dark:text-white">
                    Hall Ticket
                  </h2>
                  <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[10px] font-bold py-0 h-4">
                    Published
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                  {publishedHallTicket.examName || 'Official Examination Admit Card'} &bull; Reg No: {session.registerNumber}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleViewHallTicket}
                disabled={isGeneratingHallTicket}
                className="h-9 px-3.5 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 gap-1.5"
              >
                {isGeneratingHallTicket ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />}
                <span>View Hall Ticket</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadHallTicket}
                disabled={isGeneratingHallTicket}
                className="h-9 px-3.5 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 shadow-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 flex items-center justify-center shrink-0">
                <Ticket className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-headline font-bold text-sm text-slate-800 dark:text-slate-200">
                  Hall Ticket
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your hall ticket will appear here for viewing and download once published by your institution.
                </p>
              </div>
            </div>
            <Badge variant="outline" className="text-[10px] font-bold text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700">
              Not Published Yet
            </Badge>
          </div>
        )}
      </section>

      {/* ========================================================================= */}
      {/* 3. EXAMINATION MULTI-PAPER SELECTOR (If student has multiple exams) */}
      {/* ========================================================================= */}
      {examinations.length > 1 && (
        <section className="space-y-1.5 print:hidden">
          <div className="flex items-center justify-between text-xs font-bold text-slate-500 dark:text-slate-400 px-1">
            <span>Your Scheduled Examinations ({examinations.length})</span>
            <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">Tap to view seat details</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {examinations.map((exam) => {
              const isSelected = activeExam?.id === exam.id;
              return (
                <button
                  key={exam.id}
                  type="button"
                  onClick={() => setSelectedExamId(exam.id)}
                  className={`text-left p-3 rounded-xl border transition-all text-xs flex items-center justify-between gap-2 ${isSelected
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 shadow-xs'
                    : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-200 dark:hover:border-indigo-700'
                    }`}
                >
                  <div className="space-y-0.5 truncate">
                    <div className="font-bold text-slate-900 dark:text-white truncate">
                      {exam.subjectName}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span>{exam.formattedDate || 'Date TBA'}</span>
                      {exam.timeSlot && <span>&bull; {exam.timeSlot}</span>}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="font-black text-indigo-700 dark:text-indigo-400 block">
                      Room {exam.roomNo}
                    </span>
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold block">
                      {cleanBenchLabel(exam.benchNumber, exam.benchSide)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 4. HERO SECTION: "MY EXAMINATION" DETAILS (MOBILE OPTIMIZED 4 BIG CARDS) */}
      {/* ========================================================================= */}
      {activeExam ? (
        <section className="space-y-3">
          {/* Section Title with Status */}
          <div className="flex items-center justify-between px-1">
            <div>
              <h2 className="font-headline text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                My Examination
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                {activeExam.examName || 'Examination Schedule'}
              </p>
            </div>

            <Badge
              variant="outline"
              className={
                activeExam.status === 'Confirmed'
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-xs font-bold py-1 px-3 gap-1 shadow-2xs'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-xs font-bold py-1 px-3 gap-1'
              }
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{activeExam.status === 'Confirmed' ? 'Seating Confirmed' : 'Seating In Progress'}</span>
            </Badge>
          </div>

          {/* 4 GRAND MOBILE INFORMATION CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            {/* 1. SUBJECT CARD */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-indigo-200 dark:hover:border-indigo-800 transition-all flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60 px-2 py-0.5 rounded-md border border-indigo-100 dark:border-indigo-800">
                  Subject
                </span>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 rounded-xl border border-slate-100 dark:border-slate-800">
                  <BookOpen className="w-5 h-5" />
                </div>
              </div>

              <div>
                <div className="font-headline font-black text-2xl sm:text-3xl text-slate-900 dark:text-white leading-tight">
                  {activeExam.subjectName}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                  {activeExam.courseStream || 'Standard Curriculum'}{' '}
                  {activeExam.subjectCode ? `(${activeExam.subjectCode})` : ''}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                Section: <strong className="text-slate-700 dark:text-slate-300">{activeExam.section || session.section || 'A'}</strong>
              </div>
            </div>

            {/* 2. DATE & TIME CARD */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-indigo-200 dark:hover:border-indigo-800 transition-all flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-md border border-amber-100 dark:border-amber-800">
                  Date & Time
                </span>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 text-amber-600 dark:text-amber-400 rounded-xl border border-slate-100 dark:border-slate-800">
                  <Calendar className="w-5 h-5" />
                </div>
              </div>

              <div className="space-y-1">
                <div className="font-headline font-black text-xl sm:text-2xl text-slate-900 dark:text-white leading-tight">
                  {activeExam.formattedDate}
                </div>
                {activeExam.dayOfWeek && (
                  <p className="text-xs font-bold text-indigo-700 dark:text-indigo-400 uppercase tracking-wide">
                    {activeExam.dayOfWeek}
                  </p>
                )}
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-300 pt-1">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>{activeExam.timeSlot}</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                Please report 15 minutes before the session starts
              </div>
            </div>

            {/* 3. EXAMINATION ROOM CARD */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-indigo-200 dark:hover:border-indigo-800 transition-all flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-md border border-rose-100 dark:border-rose-800">
                  Examination Room
                </span>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 text-rose-600 dark:text-rose-400 rounded-xl border border-slate-100 dark:border-slate-800">
                  <MapPin className="w-5 h-5" />
                </div>
              </div>

              <div>
                <div className="font-headline font-black text-3xl sm:text-4xl text-slate-900 dark:text-white leading-tight">
                  {activeExam.roomNo}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                  Hall / Classroom No. {activeExam.roomNo}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between">
                <span>Check room notice board at entrance</span>
                <span className="font-bold text-indigo-700 dark:text-indigo-400 text-xs">Hall {activeExam.roomNo}</span>
              </div>
            </div>

            {/* 4. SEATING / BENCH CARD */}
            <div className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs hover:border-indigo-200 dark:hover:border-indigo-800 transition-all flex flex-col justify-between space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-100 dark:border-emerald-800">
                  Seating / Bench
                </span>
                <div className="p-2 bg-slate-50 dark:bg-slate-800 text-emerald-600 dark:text-emerald-400 rounded-xl border border-slate-100 dark:border-slate-800">
                  <Armchair className="w-5 h-5" />
                </div>
              </div>

              <div>
                <div className="flex items-baseline gap-2">
                  <span className="font-headline font-black text-3xl sm:text-4xl text-slate-900 dark:text-white">
                    {cleanBenchLabel(activeExam.benchNumber, activeExam.benchSide)}
                  </span>
                  {activeExam.position && activeExam.position !== 'Unassigned' && (
                    <Badge className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 font-bold text-xs px-2.5 py-0.5">
                      {activeExam.position} Position
                    </Badge>
                  )}
                </div>

                <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold mt-1">
                  {activeExam.benchSide ? `${activeExam.benchSide} Side Column` : 'Allocated Bench'}
                </div>
              </div>

              {/* Visual Seat Indicator (Left - Center - Right) */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="bg-slate-50 dark:bg-slate-800/60 p-2 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-around gap-1 text-center">
                  <div
                    className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all ${activeExam.position === 'Side A' || activeExam.position === 'Left'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                    Side A
                  </div>
                  <div
                    className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all ${activeExam.position === 'Center'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                    Center
                  </div>
                  <div
                    className={`flex-1 py-1 px-1.5 rounded-lg text-[10px] font-bold transition-all ${activeExam.position === 'Side B' || activeExam.position === 'Right'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-white dark:bg-slate-850 border border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
                      }`}
                  >
                    Side B
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-headline font-bold text-base text-slate-900 dark:text-white">
              No examinations have been published yet.
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 max-w-sm mx-auto mt-1">
              Your examination schedule, room allotment, and bench seating will appear here once published by your institution.
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={refreshExaminations}
            className="text-xs h-8 font-semibold gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Again
          </Button>
        </section>
      )}

      {/* ========================================================================= */}
      {/* 5. IMPORTANT EXAM INSTRUCTIONS FOR CANDIDATES */}
      {/* ========================================================================= */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-2.5">
        <div className="flex items-center gap-2 text-slate-900 dark:text-white font-headline font-bold text-sm">
          <Info className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          <span>Candidate Examination Guidelines</span>
        </div>

        <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-1.5 font-medium pl-6 list-disc">
          <li>
            Carry your official <strong>College ID Card</strong> and <strong>Hall Ticket</strong> to the examination hall.
          </li>
          <li>
            Locate your allotted room and bench (<strong>{activeExam?.roomNo || 'Notice'} / {activeExam?.benchNumber ? cleanBenchLabel(activeExam.benchNumber, activeExam.benchSide) : 'Bench'}</strong>) at least 15 minutes before exam commencement.
          </li>
          <li>
            Electronic devices, including smartwatches, mobile phones, and programmable calculators, are strictly prohibited.
          </li>
          <li>
            Occupying an unauthorized bench or seat will be considered a breach of exam regulations.
          </li>
        </ul>
      </section>

      {/* ========================================================================= */}
      {/* 6. CHANGE PIN MODAL */}
      {/* ========================================================================= */}
      <Dialog open={isPinModalOpen} onOpenChange={setIsPinModalOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <DialogHeader>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-lg">
                <KeyRound className="w-5 h-5" />
              </div>
              <DialogTitle className="font-headline text-lg font-bold text-slate-900 dark:text-white">
                Change Secret PIN
              </DialogTitle>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Update your personal PIN for Register Number <strong className="text-slate-800 dark:text-slate-200">{session.registerNumber}</strong>.
            </p>
          </DialogHeader>

          {pinError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium">
              {pinError}
            </div>
          )}

          <form onSubmit={handlePinSubmit} className="space-y-3.5 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="curr-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Current PIN / Password
              </Label>
              <Input
                id="curr-pin"
                type="password"
                placeholder="Enter current PIN"
                value={currentPin}
                onChange={(e) => setCurrentPin(e.target.value)}
                className="text-xs font-semibold h-9 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                New PIN (minimum 4 digits)
              </Label>
              <Input
                id="new-pin"
                type="password"
                placeholder="e.g. 5678"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value)}
                className="text-xs font-semibold h-9 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-pin" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Confirm New PIN
              </Label>
              <Input
                id="confirm-pin"
                type="password"
                placeholder="Re-enter new PIN"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value)}
                className="text-xs font-semibold h-9 bg-slate-50/50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                required
              />
            </div>

            <DialogFooter className="pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsPinModalOpen(false)}
                className="text-xs h-9 border-slate-200 dark:border-slate-700"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isChangingPin}
                className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-5"
              >
                {isChangingPin ? 'Updating...' : 'Update PIN'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 7. HALL TICKET PDF VIEWER MODAL */}
      {/* ========================================================================= */}
      <Dialog open={isHallTicketViewerOpen} onOpenChange={(open) => !open && handleCloseHallTicketViewer()}>
        <DialogContent className="max-w-4xl w-full sm:w-[92vw] h-[88vh] max-h-[88vh] bg-slate-900 p-0 border border-slate-700 overflow-hidden shadow-2xl flex flex-col rounded-2xl">
          <DialogHeader className="p-3.5 sm:p-4 bg-slate-950 border-b border-slate-800 flex flex-row items-center justify-between gap-3 shrink-0">
            <DialogTitle className="font-headline text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <Ticket className="w-4 h-4 text-indigo-400" />
              <span>Official Hall Ticket &mdash; {session.registerNumber}</span>
            </DialogTitle>
            <Button
              type="button"
              size="sm"
              onClick={handleDownloadHallTicket}
              disabled={isGeneratingHallTicket}
              className="h-8 px-3 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </Button>
          </DialogHeader>
          <div className="flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
            {isGeneratingHallTicket || !hallTicketBlobUrl ? (
              <div className="text-center space-y-2 text-slate-400">
                <Loader2 className="w-7 h-7 animate-spin mx-auto text-indigo-400" />
                <p className="text-xs font-medium">Rendering Hall Ticket PDF...</p>
              </div>
            ) : (
              <iframe
                src={hallTicketBlobUrl}
                title="Student Hall Ticket PDF"
                className="w-full h-full border-0 bg-white"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
