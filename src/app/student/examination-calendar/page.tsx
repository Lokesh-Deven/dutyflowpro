'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import { ExaminationScheduleItem } from '@/lib/examination-calendar-types';
import {
  fetchExaminationCalendarApi,
  getLocalExaminationCalendar,
} from '@/lib/examination-calendar-service';
import { supabase } from '@/lib/supabase';
import { StudentPortalShell } from '@/components/student-portal/student-portal-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  CalendarRange,
  Calendar,
  Clock,
  CheckCircle2,
  Award,
  Loader2,
} from 'lucide-react';

function formatDDMMYYYY(iso?: string): string {
  if (!iso) return 'TBA';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function formatDateRangeDDMMYYYY(start?: string, end?: string): string {
  if (!start) return 'Schedule TBA';
  const s = formatDDMMYYYY(start);
  if (!end || end === start) return s;
  return `${s} – ${formatDDMMYYYY(end)}`;
}

function getDaysCount(start?: string, end?: string): string | null {
  if (!start || !end) return null;
  const s = new Date(start).getTime();
  const e = new Date(end).getTime();
  if (isNaN(s) || isNaN(e) || e < s) return null;
  const days = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function CalendarContent() {
  const router = useRouter();
  const { session, isAuthenticated, isLoading: authLoading } = useStudentPortal();

  const [schedules, setSchedules] = useState<ExaminationScheduleItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/student/login');
    }
  }, [authLoading, isAuthenticated, router]);

  const loadCalendarData = useCallback(async () => {
    if (!session) return;
    setIsLoading(true);
    try {
      const data = await fetchExaminationCalendarApi(
        session.institutionId,
        session.institutionCode,
        'student'
      );
      const publishedOnly = (data || []).filter(
        (s) =>
          s.publication_status === 'tentative_published' ||
          s.publication_status === 'final_published'
      );
      setSchedules(publishedOnly);
    } catch (_) {
      const cached = getLocalExaminationCalendar(session.institutionId, session.institutionCode);
      setSchedules(
        (cached || []).filter(
          (s) =>
            s.publication_status === 'tentative_published' ||
            s.publication_status === 'final_published'
        )
      );
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    loadCalendarData();

    const channel = supabase
      .channel(`student_exam_cal_${session.institutionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'examination_calendar' },
        () => loadCalendarData()
      )
      .subscribe();

    const handleRefresh = () => loadCalendarData();
    window.addEventListener('dutyflow:student-portal-refreshed', handleRefresh);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('dutyflow:student-portal-refreshed', handleRefresh);
    };
  }, [session, loadCalendarData]);

  if (authLoading || (!session && isAuthenticated)) {
    return (
      <div className="flex-1 bg-[#0b0f19] flex flex-col items-center justify-center p-6">
        <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mb-2" />
        <p className="text-xs font-medium text-slate-400">Loading Exam Calendar...</p>
      </div>
    );
  }

  if (!isAuthenticated || !session) return null;

  const upcomingExaminations = schedules.filter((item) => Boolean(item.start_date));

  return (
    <StudentPortalShell
      onRefresh={async () => {
        setIsRefreshing(true);
        await loadCalendarData();
      }}
      isExternalRefreshing={isRefreshing}
    >
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="font-headline text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Exam Calendar</span>
          </h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Academic year schedule from Supabase</p>
        </div>
        <Badge
          variant="outline"
          className="text-[10px] font-bold text-indigo-300 bg-indigo-950/60 border-indigo-800 shrink-0"
        >
          {upcomingExaminations.length} Exams
        </Badge>
      </div>

      {/* Compact Legend */}
      <div className="rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] px-3 py-2 flex items-center justify-between text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-500 inline-block" />
          Tentative Dates
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" />
          Confirmed Dates
        </span>
      </div>

      {isLoading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin mx-auto" />
          <p className="text-xs text-slate-400">Loading academic calendar...</p>
        </div>
      ) : upcomingExaminations.length === 0 ? (
        <Card className="bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-2">
          <div className="w-11 h-11 rounded-2xl bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
            <CalendarRange className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-white">No Examinations Published Yet</h3>
          <p className="text-xs text-slate-400">
            Published examination dates will appear here automatically.
          </p>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {upcomingExaminations.map((exam) => {
            const isFinal = exam.publication_status === 'final_published';
            const duration = getDaysCount(exam.start_date, exam.end_date);

            return (
              <Card
                key={`upcoming-${exam.slot_number}`}
                className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-[#262626] rounded-2xl overflow-hidden"
              >
                <div className={`h-1 w-full ${isFinal ? 'bg-emerald-500' : 'bg-blue-500'}`} />
                <CardContent className="p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-mono font-bold text-slate-400">
                          #{exam.slot_number}
                        </span>
                        {isFinal ? (
                          <Badge className="bg-emerald-950/80 text-emerald-300 border-emerald-700/80 font-bold text-[9.5px] px-1.5 py-0 h-4 gap-1">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            Confirmed
                          </Badge>
                        ) : (
                          <Badge className="bg-blue-950/80 text-blue-300 border-blue-700/80 font-bold text-[9.5px] px-1.5 py-0 h-4 gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            Tentative
                          </Badge>
                        )}
                      </div>
                      <h3 className="font-headline text-sm font-black text-white leading-snug break-words">
                        {exam.exam_name}
                      </h3>
                    </div>

                    <div className="text-right shrink-0 bg-slate-800/80 border border-slate-700/80 px-2 py-1 rounded-lg">
                      <span className="text-[9px] font-bold text-slate-400 uppercase block leading-none">
                        Marks
                      </span>
                      <span className="font-mono text-sm font-black text-white flex items-center gap-0.5 justify-end mt-0.5">
                        <Award className="w-3 h-3 text-amber-400" />
                        {exam.total_marks}
                      </span>
                    </div>
                  </div>

                  <div className="bg-slate-800/60 border border-slate-700/70 rounded-xl p-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-400 flex items-center gap-1 shrink-0">
                        <Calendar className="w-3.5 h-3.5 text-indigo-400" />
                        Dates
                      </span>
                      <span className="font-bold text-white text-right">
                        {formatDateRangeDDMMYYYY(exam.start_date, exam.end_date)}
                      </span>
                    </div>
                    {duration && (
                      <div className="flex items-center justify-between text-[10.5px] text-slate-400 pt-1 border-t border-slate-700/60">
                        <span>Duration</span>
                        <span className="font-semibold text-slate-200">{duration}</span>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </StudentPortalShell>
  );
}

export default function StudentExaminationCalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 bg-[#0b0f19] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-indigo-400 animate-spin" />
        </div>
      }
    >
      <CalendarContent />
    </Suspense>
  );
}
