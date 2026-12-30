'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import { StudentExaminationDetail } from '@/lib/student-portal-types';
import {
  generateFullPageIndividualHallTicketPdf,
  downloadIndividualFullPageHallTicketPdf,
} from '@/lib/hall-ticket-pdf-service';
import {
  isValidStudentPhotoUrl,
  normalizeStudentPhotoUrl,
  withCacheBuster,
} from '@/lib/student-master-service';
import {
  filterAndSortUpcomingExams,
  getCurrentIST,
} from '@/lib/student-exam-filter';
import { StudentPortalShell } from './student-portal-shell';
import { SeatingPositionMapModal } from './seating-position-map-modal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  Calendar,
  Clock,
  MapPin,
  Armchair,
  BookOpen,
  RefreshCw,
  Info,
  CheckCircle2,
  AlertCircle,
  Ticket,
  Eye,
  Download,
  Loader2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

function cleanBenchLabel(benchNumber?: string, benchSide?: string): string {
  if (!benchNumber || benchNumber === '—') return '—';
  const cleaned = benchNumber.replace(/\s*\(?\bRow\s*\d+\b\)?/gi, '').trim();
  if (!cleaned) return '—';
  if (/^\d+$/.test(cleaned) && benchSide) {
    const prefix = benchSide === 'LEFT' ? 'L' : benchSide === 'MIDDLE' ? 'M' : 'R';
    return `${prefix}${cleaned}`;
  }
  return cleaned;
}

function formatDateDDMMYYYY(isoOrText?: string, fallback?: string): string {
  if (!isoOrText) return fallback || 'Date TBA';
  const iso = isoOrText.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[3]}.${iso[2]}.${iso[1]}`;
  }
  const dmy = isoOrText.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
  if (dmy) {
    return `${dmy[1]}.${dmy[2]}.${dmy[3]}`;
  }
  return fallback || isoOrText;
}

export function MyExaminationView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const {
    session,
    examinations,
    publishedHallTicket,
    seatingRooms,
    isLoading,
    refreshExaminations,
  } = useStudentPortal();

  const isHallTicketView = searchParams?.get('view') === 'hall-ticket';

  const [isHallTicketViewerOpen, setIsHallTicketViewerOpen] = useState(false);
  const [hallTicketBlobUrl, setHallTicketBlobUrl] = useState<string | null>(null);
  const [isGeneratingHallTicket, setIsGeneratingHallTicket] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [seatingMapExam, setSeatingMapExam] = useState<StudentExaminationDetail | null>(null);
  const [istTick, setIstTick] = useState<number>(() => Date.now());

  // Re-evaluate upcoming exams every 60s so completed same-day sessions disappear automatically
  useEffect(() => {
    const id = setInterval(() => setIstTick(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const upcomingExaminations = useMemo(() => {
    const nowIST = getCurrentIST(new Date(istTick));
    return filterAndSortUpcomingExams(examinations, nowIST);
  }, [examinations, istTick]);

  const activeExam: StudentExaminationDetail | undefined =
    upcomingExaminations.find((e) => e.id === selectedExamId) || upcomingExaminations[0];

  const getRoomColumnCounts = (exam: StudentExaminationDetail | null) => {
    if (!exam) return {};
    const normRoom = (val?: string) => String(val || '').trim().replace(/^room\s+/i, '').toLowerCase();
    const targetRoom = normRoom(exam.roomNo);

    // 1. Primary source: live Examination Rooms configuration from Supabase (workspace.seatingRooms)
    const configuredRoom = seatingRooms.find((r) => normRoom(r.roomNo) === targetRoom);
    if (configuredRoom) {
      return {
        leftCount: configuredRoom.leftBenches,
        middleCount: configuredRoom.middleBenches,
        rightCount: configuredRoom.rightBenches,
      };
    }

    // 2. Fallback: bench counts from published roomPlan
    if (Array.isArray(publishedHallTicket?.allocations)) {
      for (const alloc of publishedHallTicket.allocations) {
        if (exam.examId && alloc.id && alloc.id !== exam.examId) continue;
        for (const rp of alloc.roomPlans || []) {
          if (normRoom(rp.roomNo) === targetRoom) {
            let leftCount = typeof rp.leftBenches === 'number' ? rp.leftBenches : 0;
            let middleCount = typeof rp.middleBenches === 'number' ? rp.middleBenches : 0;
            let rightCount = typeof rp.rightBenches === 'number' ? rp.rightBenches : 0;
            for (const b of rp.benches || []) {
              if (b.side === 'LEFT') leftCount = Math.max(leftCount, Number(b.benchNumber) || 0);
              else if (b.side === 'MIDDLE') middleCount = Math.max(middleCount, Number(b.benchNumber) || 0);
              else if (b.side === 'RIGHT') rightCount = Math.max(rightCount, Number(b.benchNumber) || 0);
            }
            return { leftCount, middleCount, rightCount };
          }
        }
      }
    }
    return {};
  };

  const getMergedHallTicketProfile = () => {
    if (!publishedHallTicket?.profile) return null;
    const rawPhoto =
      session?.photoUrl ||
      publishedHallTicket.profile.photoUrl ||
      publishedHallTicket.profile.photo_url ||
      '';
    const normalized = rawPhoto ? normalizeStudentPhotoUrl(rawPhoto) : '';
    const mergedPhoto =
      normalized && isValidStudentPhotoUrl(normalized)
        ? withCacheBuster(normalized, session?.photoUpdatedAt || publishedHallTicket.profile.photoUpdatedAt)
        : undefined;
    return {
      ...publishedHallTicket.profile,
      photoUrl: mergedPhoto || publishedHallTicket.profile.photoUrl,
    };
  };

  const handleViewHallTicket = async () => {
    const mergedProfile = getMergedHallTicketProfile();
    if (!mergedProfile || !session) return;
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
        mergedProfile
      );
      const blob = doc.output('blob');
      const url = URL.createObjectURL(blob);
      setHallTicketBlobUrl(url);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Preview Failed',
        description: err?.message || 'Could not render Admission Ticket PDF preview.',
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
    const mergedProfile = getMergedHallTicketProfile();
    if (!mergedProfile || !session) return;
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
        mergedProfile
      );
      toast({
        title: 'Admission Ticket Downloaded',
        description: `Official PDF saved for ${session.registerNumber}.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download Failed',
        description: err?.message || 'Could not download Admission Ticket PDF.',
      });
    } finally {
      setIsGeneratingHallTicket(false);
    }
  };

  if (isLoading && !session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
        <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
        <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Loading Examination Details...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-4">
        <div className="p-3 bg-rose-950/60 text-rose-400 rounded-2xl border border-rose-800/70">
          <AlertCircle className="w-7 h-7" />
        </div>
        <div>
          <h2 className="text-base font-black text-white">Session Required</h2>
          <p className="text-xs text-slate-400 mt-1">
            Please log in with your Register Number to view your examinations.
          </p>
        </div>
        <Button
          onClick={() => router.push('/student/login')}
          className="bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs h-9 px-5 rounded-xl"
        >
          Go to Student Login
        </Button>
      </div>
    );
  }

  return (
    <StudentPortalShell>
      {/* ================================================================= */}
      {/* HALL TICKET CARD (Prominent on HALL TICKET tab, compact on home)  */}
      {/* ================================================================= */}
      {(isHallTicketView || publishedHallTicket?.profile) && (
        <section
          className={cn(
            'rounded-2xl border p-3.5 space-y-3',
            isHallTicketView
              ? 'bg-white dark:bg-[#141414] border-indigo-400/70 dark:border-indigo-500/60 shadow-md shadow-indigo-950/15 dark:shadow-indigo-950/30'
              : 'bg-white dark:bg-[#141414] border-slate-200 dark:border-[#262626]'
          )}
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-indigo-950/80 text-indigo-300 border border-indigo-800/80 flex items-center justify-center shrink-0">
                <Ticket className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="font-headline font-black text-sm text-white uppercase tracking-tight">
                    Admission Ticket
                  </h2>
                  {publishedHallTicket?.profile ? (
                    <Badge className="bg-emerald-950/80 text-emerald-300 border-emerald-700/80 text-[9.5px] font-bold px-1.5 py-0 h-4">
                      Published
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-[9.5px] font-bold text-slate-400 border-slate-700 px-1.5 py-0 h-4"
                    >
                      Pending
                    </Badge>
                  )}
                </div>
                <p className="text-[11px] text-slate-400 font-medium mt-0.5 leading-snug">
                  {publishedHallTicket?.profile
                    ? `${publishedHallTicket.examName || 'Examination'} • ${session.registerNumber}`
                    : 'Your Admission Ticket will appear here once published by your institution.'}
                </p>
              </div>
            </div>
          </div>

          {publishedHallTicket?.profile && (
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleViewHallTicket}
                disabled={isGeneratingHallTicket}
                className="h-9 rounded-xl text-xs font-bold border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800 gap-1.5"
              >
                {isGeneratingHallTicket ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Eye className="w-3.5 h-3.5 text-indigo-400" />
                )}
                <span>Preview</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDownloadHallTicket}
                disabled={isGeneratingHallTicket}
                className="h-9 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-500 text-white gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </Button>
            </div>
          )}

          {isHallTicketView && publishedHallTicket?.profile && (
            <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2 text-[11px]">
              <div className="bg-slate-800/50 rounded-xl p-2 border border-slate-700/70">
                <span className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold block">
                  Register No
                </span>
                <span className="font-mono font-bold text-white">{session.registerNumber}</span>
              </div>
              <div className="bg-slate-800/50 rounded-xl p-2 border border-slate-700/70">
                <span className="text-[9.5px] uppercase tracking-wider text-slate-400 font-bold block">
                  Class / Comb
                </span>
                <span className="font-bold text-white truncate block">
                  {session.section || '—'}{session.combination ? ` • ${session.combination}` : ''}
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {/* ================================================================= */}
      {/* MY EXAMS & LIVE SEATING ALLOCATIONS                               */}
      {/* ================================================================= */}
      {!isHallTicketView && (
        <>
          {upcomingExaminations.length > 0 ? (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <h1 className="font-headline text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide">
                    Upcoming Examinations
                  </h1>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {activeExam?.examName || 'Live Seating Allocations'}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    'text-[10px] font-bold py-0.5 px-2 shrink-0 gap-1',
                    activeExam?.status === 'Confirmed'
                      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/80'
                      : 'bg-amber-950/70 text-amber-300 border-amber-700/80'
                  )}
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{activeExam?.status === 'Confirmed' ? 'Confirmed' : 'Pending'}</span>
                </Badge>
              </div>

              {/* Active Exam Hero Cards (Mobile-stacked, zero horizontal overflow) */}
              {activeExam && (
                <div className="space-y-2.5">
                  {/* Subject & Date/Time Card (Thin Indigo Border) */}
                  <div className="rounded-2xl bg-gradient-to-br from-indigo-50/60 via-white to-white dark:from-indigo-950/30 dark:via-[#141414] dark:to-[#141414] border-[1.5px] border-indigo-400/75 dark:border-indigo-500/60 p-3.5 space-y-2.5 shadow-2xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-[10px] font-black uppercase tracking-wider text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/80 border border-indigo-200 dark:border-indigo-800/80 px-2 py-0.5 rounded-md inline-block">
                          Subject
                        </span>
                        <h2 className="font-headline font-black text-lg text-slate-900 dark:text-white mt-1.5 leading-tight break-words">
                          {activeExam.subjectName}
                        </h2>
                        {activeExam.subjectCode && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold mt-0.5">
                            {activeExam.courseStream || session.section} ({activeExam.subjectCode})
                          </p>
                        )}
                      </div>
                      <div className="p-2 rounded-xl bg-slate-100 dark:bg-[#1E1E1E] border border-slate-200 dark:border-[#2C2C2C] text-indigo-600 dark:text-indigo-400 shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-200 dark:border-[#262626] flex items-center justify-between gap-2 flex-wrap text-xs">
                      <div className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-bold">
                        <Calendar className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                        <span>{formatDateDDMMYYYY(activeExam.date, activeExam.formattedDate)}</span>
                        {activeExam.dayOfWeek && (
                          <span className="text-[10.5px] font-semibold text-indigo-600 dark:text-indigo-300">
                            ({activeExam.dayOfWeek.slice(0, 3)})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                        <Clock className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0" />
                        <span>{activeExam.timeSlot}</span>
                      </div>
                    </div>
                  </div>

                  {/* Room No. & Bench / Seat Grid (Thin Colorful Borders) */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="rounded-2xl bg-gradient-to-br from-rose-50/60 via-white to-white dark:from-rose-950/30 dark:via-[#141414] dark:to-[#141414] border-[1.5px] border-rose-400/75 dark:border-rose-500/60 p-3.5 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-300">
                          Room No.
                        </span>
                        <MapPin className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                      </div>
                      <div className="font-headline font-black text-2xl text-slate-900 dark:text-white leading-none">
                        {activeExam.roomNo}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                        Hall / Classroom
                      </p>
                    </div>

                    <div className="rounded-2xl bg-gradient-to-br from-emerald-50/60 via-white to-white dark:from-emerald-950/30 dark:via-[#141414] dark:to-[#141414] border-[1.5px] border-emerald-400/75 dark:border-emerald-500/60 p-3.5 space-y-1.5 shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          Bench / Seat
                        </span>
                        <Armchair className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      </div>
                      <div className="font-headline font-black text-2xl text-slate-900 dark:text-white leading-none">
                        {cleanBenchLabel(activeExam.benchNumber, activeExam.benchSide)}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 font-medium truncate">
                        {activeExam.position && activeExam.position !== 'Unassigned'
                          ? activeExam.position
                          : 'Unassigned'}
                        {activeExam.benchSide ? ` • ${activeExam.benchSide}` : ''}
                      </p>
                    </div>
                  </div>

                  {/* Visual Seat Position Strip + Interactive 3D Map Trigger (Thin Cyan Border) */}
                  <div className="rounded-2xl bg-white dark:bg-[#141414] border-[1.5px] border-cyan-400/65 dark:border-cyan-500/50 p-2.5 space-y-2.5 shadow-2xs">
                    <div className="grid grid-cols-3 gap-1.5 text-center">
                      {(['Side A', 'Center', 'Side B'] as const).map((slot) => {
                        const active =
                          (slot === 'Side A' &&
                            (activeExam.position === 'Side A' || activeExam.position === 'Left')) ||
                          (slot === 'Center' && activeExam.position === 'Center') ||
                          (slot === 'Side B' &&
                            (activeExam.position === 'Side B' || activeExam.position === 'Right'));
                        return (
                          <div
                            key={slot}
                            className={cn(
                              'py-1.5 rounded-xl text-[10.5px] font-extrabold border transition-all',
                              active
                                ? 'bg-emerald-600 text-white border-emerald-500'
                                : 'bg-slate-800/70 text-slate-400 border-slate-700/70'
                            )}
                          >
                            {slot}
                          </div>
                        );
                      })}
                    </div>

                    {activeExam.roomNo &&
                      activeExam.roomNo !== '—' &&
                      activeExam.benchNumber &&
                      activeExam.benchNumber !== '—' && (
                        <Button
                          type="button"
                          onClick={() => setSeatingMapExam(activeExam)}
                          className="w-full min-h-[54px] py-3.5 px-5 rounded-2xl bg-gradient-to-r from-indigo-500 via-violet-500 to-cyan-500 hover:from-indigo-400 hover:via-violet-400 hover:to-cyan-400 text-white text-[13.5px] font-black tracking-wide gap-2.5 border border-white/25 shadow-[0_8px_26px_rgba(99,102,241,0.55)] hover:shadow-[0_10px_30px_rgba(6,182,212,0.55)] hover:scale-[1.015] active:scale-[0.98] transition-all duration-200 cursor-pointer"
                        >
                          <MapPin className="w-4 h-4 text-white drop-shadow-sm shrink-0 animate-pulse" />
                          <span>Click to view your seating position</span>
                        </Button>
                      )}
                  </div>
                </div>
              )}

              {/* Scheduled Papers List */}
              {upcomingExaminations.length > 1 && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between px-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                    <span>All Scheduled Papers ({upcomingExaminations.length})</span>
                    <span className="text-[10px] text-indigo-600 dark:text-indigo-400">Tap to inspect</span>
                  </div>
                  <div className="space-y-1.5">
                    {upcomingExaminations.map((exam, idx) => {
                      const isSelected = activeExam?.id === exam.id;
                      const cardPalette = [
                        {
                          base: 'bg-sky-50/70 border-sky-300/80 border-l-sky-500 dark:bg-sky-950/25 dark:border-sky-500/40 dark:border-l-sky-400',
                          selected: 'bg-sky-100/90 border-sky-500 border-l-sky-600 dark:bg-sky-950/60 dark:border-sky-400 dark:border-l-sky-300 ring-1 ring-sky-400/40',
                          roomText: 'text-sky-700 dark:text-sky-300',
                        },
                        {
                          base: 'bg-emerald-50/70 border-emerald-300/80 border-l-emerald-500 dark:bg-emerald-950/25 dark:border-emerald-500/40 dark:border-l-emerald-400',
                          selected: 'bg-emerald-100/90 border-emerald-500 border-l-emerald-600 dark:bg-emerald-950/60 dark:border-emerald-400 dark:border-l-emerald-300 ring-1 ring-emerald-400/40',
                          roomText: 'text-emerald-700 dark:text-emerald-300',
                        },
                        {
                          base: 'bg-amber-50/70 border-amber-300/80 border-l-amber-500 dark:bg-amber-950/25 dark:border-amber-500/40 dark:border-l-amber-400',
                          selected: 'bg-amber-100/90 border-amber-500 border-l-amber-600 dark:bg-amber-950/60 dark:border-amber-400 dark:border-l-amber-300 ring-1 ring-amber-400/40',
                          roomText: 'text-amber-700 dark:text-amber-300',
                        },
                        {
                          base: 'bg-violet-50/70 border-violet-300/80 border-l-violet-500 dark:bg-violet-950/25 dark:border-violet-500/40 dark:border-l-violet-400',
                          selected: 'bg-violet-100/90 border-violet-500 border-l-violet-600 dark:bg-violet-950/60 dark:border-violet-400 dark:border-l-violet-300 ring-1 ring-violet-400/40',
                          roomText: 'text-violet-700 dark:text-violet-300',
                        },
                        {
                          base: 'bg-rose-50/70 border-rose-300/80 border-l-rose-500 dark:bg-rose-950/25 dark:border-rose-500/40 dark:border-l-rose-400',
                          selected: 'bg-rose-100/90 border-rose-500 border-l-rose-600 dark:bg-rose-950/60 dark:border-rose-400 dark:border-l-rose-300 ring-1 ring-rose-400/40',
                          roomText: 'text-rose-700 dark:text-rose-300',
                        },
                        {
                          base: 'bg-cyan-50/70 border-cyan-300/80 border-l-cyan-500 dark:bg-cyan-950/25 dark:border-cyan-500/40 dark:border-l-cyan-400',
                          selected: 'bg-cyan-100/90 border-cyan-500 border-l-cyan-600 dark:bg-cyan-950/60 dark:border-cyan-400 dark:border-l-cyan-300 ring-1 ring-cyan-400/40',
                          roomText: 'text-cyan-700 dark:text-cyan-300',
                        },
                      ];
                      const theme = cardPalette[idx % cardPalette.length];

                      return (
                        <button
                          key={exam.id}
                          type="button"
                          onClick={() => setSelectedExamId(exam.id)}
                          className={cn(
                            'w-full text-left p-3 rounded-xl border border-l-4 transition-all flex items-center justify-between gap-2 cursor-pointer',
                            isSelected ? theme.selected : theme.base
                          )}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {exam.subjectName}
                            </div>
                            <div className="text-[10.5px] text-slate-600 dark:text-slate-300 truncate">
                              {formatDateDDMMYYYY(exam.date, exam.formattedDate)} • {exam.timeSlot}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className={cn('text-xs font-black block', theme.roomText)}>
                              Rm {exam.roomNo}
                            </span>
                            <span className="text-[10px] font-semibold text-slate-600 dark:text-slate-300 block">
                              {cleanBenchLabel(exam.benchNumber, exam.benchSide)}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          ) : (
            <section className="p-6 bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] rounded-2xl text-center space-y-3 shadow-2xs">
              <div className="w-11 h-11 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 flex items-center justify-center mx-auto">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-headline font-bold text-sm text-slate-900 dark:text-white">
                  No upcoming examinations scheduled right now.
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Completed examinations are automatically hidden here. Upcoming papers and seating details will appear as soon as scheduled.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => refreshExaminations()}
                className="text-xs h-8 font-bold border-slate-200 dark:border-[#2C2C2C] bg-slate-100 dark:bg-[#1C1C1C] text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[#262626] gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Check Again
              </Button>
            </section>
          )}

          {/* Candidate Guidelines */}
          <section className="rounded-2xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] p-3.5 space-y-2 shadow-2xs">
            <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-headline font-bold text-xs">
              <Info className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Candidate Guidelines</span>
            </div>
            <ul className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1 pl-4 list-disc leading-relaxed">
              <li>Carry your official College ID Card and Admission Ticket.</li>
              <li>Report to your allotted room at least 15 minutes early.</li>
              <li>Mobile phones, smartwatches, and electronics are prohibited.</li>
            </ul>
          </section>
        </>
      )}

      {/* 3D Isometric Classroom Seating Position Popup */}
      {seatingMapExam && (
        <SeatingPositionMapModal
          open={Boolean(seatingMapExam)}
          onOpenChange={(open) => {
            if (!open) setSeatingMapExam(null);
          }}
          roomNo={seatingMapExam.roomNo}
          benchNumber={cleanBenchLabel(seatingMapExam.benchNumber, seatingMapExam.benchSide)}
          benchSide={seatingMapExam.benchSide}
          position={seatingMapExam.position}
          subjectName={seatingMapExam.subjectName}
          {...getRoomColumnCounts(seatingMapExam)}
        />
      )}

      {/* Hall Ticket PDF Viewer Modal */}
      <Dialog
        open={isHallTicketViewerOpen}
        onOpenChange={(open) => !open && handleCloseHallTicketViewer()}
      >
        <DialogContent className="w-[calc(100vw-16px)] max-w-[420px] h-[85dvh] bg-slate-900 p-0 border border-slate-700 overflow-hidden shadow-2xl flex flex-col rounded-2xl">
          <DialogHeader className="p-3 bg-slate-950 border-b border-slate-800 flex flex-row items-center justify-between gap-2 shrink-0">
            <DialogTitle className="font-headline text-xs font-bold text-white flex items-center gap-1.5 truncate">
              <Ticket className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">Admission Ticket &mdash; {session.registerNumber}</span>
            </DialogTitle>
            <Button
              type="button"
              size="sm"
              onClick={handleDownloadHallTicket}
              disabled={isGeneratingHallTicket}
              className="h-7 px-2.5 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white gap-1 shrink-0 mr-6"
            >
              <Download className="w-3 h-3" />
              <span>PDF</span>
            </Button>
          </DialogHeader>
          <div className="flex-1 bg-slate-950 flex items-center justify-center overflow-hidden">
            {isGeneratingHallTicket || !hallTicketBlobUrl ? (
              <div className="text-center space-y-2 text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto text-indigo-400" />
                <p className="text-xs font-medium">Rendering PDF...</p>
              </div>
            ) : (
              <iframe
                src={hallTicketBlobUrl}
                title="Admission Ticket PDF"
                className="w-full h-full border-0 bg-white"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </StudentPortalShell>
  );
}
