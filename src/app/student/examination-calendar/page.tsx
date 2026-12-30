'use client';

import React, { useState, useEffect, useCallback, useMemo, useRef, Suspense } from 'react';
import { useRouter } from 'next/navigation';
import { useStudentPortal } from '@/lib/student-portal-context';
import { ExaminationScheduleItem } from '@/lib/examination-calendar-types';
import {
  fetchExaminationCalendarApi,
  getLocalExaminationCalendar,
} from '@/lib/examination-calendar-service';
import { fetchPublishedTimetables } from '@/lib/examination-timetable-service';
import { PublishedTimetableRecord } from '@/lib/examination-timetable-types';
import { supabase } from '@/lib/supabase';
import { StudentPortalShell } from '@/components/student-portal/student-portal-shell';
import { Badge } from '@/components/ui/badge';
import {
  CalendarRange,
  Calendar,
  Clock,
  CheckCircle2,
  Award,
  Loader2,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  MapPin,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

interface CalendarDaySession {
  id: string;
  dateISO: string;
  dayName: string;
  examName: string;
  subjectName: string;
  timeSlot: string;
  roomNo?: string;
  source: 'student' | 'timetable';
}

function toISODate(year: number, monthIndex: number, day: number): string {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

function parseISODate(iso?: string): string | null {
  if (!iso) return null;
  const trimmed = String(iso).trim();
  const ymd = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;
  const dmy = trimmed.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

function formatDDMMYYYY(iso?: string): string {
  if (!iso) return 'TBA';
  const normalized = parseISODate(iso);
  if (!normalized) return iso;
  const [y, m, d] = normalized.split('-');
  return `${d}.${m}.${y}`;
}

function formatDateRangeDDMMYYYY(start?: string, end?: string): string {
  if (!start) return 'Schedule TBA';
  const s = formatDDMMYYYY(start);
  if (!end || end === start) return s;
  return `${s} – ${formatDDMMYYYY(end)}`;
}

function getWeekdayShort(iso?: string): string {
  const normalized = parseISODate(iso);
  if (!normalized) return '';
  const [y, m, d] = normalized.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return '';
  return WEEKDAYS[dt.getDay()];
}

function getDaysCount(start?: string, end?: string): string | null {
  const sIso = parseISODate(start);
  const eIso = parseISODate(end) || sIso;
  if (!sIso || !eIso) return null;
  const [sy, sm, sd] = sIso.split('-').map(Number);
  const [ey, em, ed] = eIso.split('-').map(Number);
  const s = Date.UTC(sy, sm - 1, sd);
  const e = Date.UTC(ey, em - 1, ed);
  if (e < s) return null;
  const days = Math.round((e - s) / 86_400_000) + 1;
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

function isDateInRange(dateISO: string, startISO?: string, endISO?: string): boolean {
  const s = parseISODate(startISO);
  if (!s) return false;
  const e = parseISODate(endISO) || s;
  return dateISO >= s && dateISO <= e;
}

function isRangeOverlappingMonth(
  startISO: string | undefined,
  endISO: string | undefined,
  monthStartISO: string,
  monthEndISO: string
): boolean {
  const s = parseISODate(startISO);
  if (!s) return false;
  const e = parseISODate(endISO) || s;
  return s <= monthEndISO && e >= monthStartISO;
}

function CalendarContent() {
  const router = useRouter();
  const { session, examinations, isAuthenticated, isLoading: authLoading } = useStudentPortal();

  const [schedules, setSchedules] = useState<ExaminationScheduleItem[]>([]);
  const [timetables, setTimetables] = useState<PublishedTimetableRecord[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const now = useMemo(() => new Date(), []);
  const todayISO = useMemo(
    () => toISODate(now.getFullYear(), now.getMonth(), now.getDate()),
    [now]
  );

  const [viewYear, setViewYear] = useState<number>(() => now.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => now.getMonth());
  const [selectedDateISO, setSelectedDateISO] = useState<string | null>(null);
  const listSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      router.replace('/student/login');
    }
  }, [authLoading, isAuthenticated, router]);

  const loadCalendarData = useCallback(async () => {
    if (!session) return;
    setIsLoading(true);
    try {
      const [calendarRes, ttRes] = await Promise.allSettled([
        fetchExaminationCalendarApi(
          session.institutionId,
          session.institutionCode,
          'student'
        ),
        fetchPublishedTimetables(session.institutionId, session.institutionCode),
      ]);

      if (calendarRes.status === 'fulfilled') {
        const publishedOnly = (calendarRes.value || []).filter(
          (s) =>
            s.publication_status === 'tentative_published' ||
            s.publication_status === 'final_published'
        );
        setSchedules(publishedOnly);
      } else {
        const cached = getLocalExaminationCalendar(
          session.institutionId,
          session.institutionCode
        );
        setSchedules(
          (cached || []).filter(
            (s) =>
              s.publication_status === 'tentative_published' ||
              s.publication_status === 'final_published'
          )
        );
      }

      if (ttRes.status === 'fulfilled') {
        const allTt = ttRes.value || [];
        const activeTt = allTt.filter(
          (d) => d.isActive !== false && d.timetable?.isActive !== false
        );
        setTimetables(activeTt.length > 0 ? activeTt : allTt);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [session]);

  useEffect(() => {
    if (!session) return;
    loadCalendarData();

    const calChannel = supabase
      .channel(`student_exam_cal_${session.institutionId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'examination_calendar' },
        () => loadCalendarData()
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'published_timetables' },
        () => loadCalendarData()
      )
      .subscribe();

    const handleRefresh = () => loadCalendarData();
    window.addEventListener('dutyflow:student-portal-refreshed', handleRefresh);
    window.addEventListener('dutyflow:active-timetable-changed', handleRefresh);
    window.addEventListener('dutyflow:published-timetables-change', handleRefresh);
    window.addEventListener('dutyflow:examination-calendar-change', handleRefresh);

    return () => {
      supabase.removeChannel(calChannel);
      window.removeEventListener('dutyflow:student-portal-refreshed', handleRefresh);
      window.removeEventListener('dutyflow:active-timetable-changed', handleRefresh);
      window.removeEventListener('dutyflow:published-timetables-change', handleRefresh);
      window.removeEventListener('dutyflow:examination-calendar-change', handleRefresh);
    };
  }, [session, loadCalendarData]);

  // Combine student's own allocated papers & published timetable rows into date-indexed sessions
  const allSessions = useMemo<CalendarDaySession[]>(() => {
    const map = new Map<string, CalendarDaySession>();

    // 1. Personal allocated exam papers (most authoritative for this student)
    for (const ex of examinations || []) {
      const iso = parseISODate(ex.date);
      if (!iso) continue;
      const key = `${iso}|${(ex.subjectName || '').trim().toLowerCase()}|${(ex.timeSlot || '').trim().toLowerCase()}`;
      map.set(key, {
        id: ex.id || key,
        dateISO: iso,
        dayName: ex.dayOfWeek || getWeekdayShort(iso),
        examName: ex.examName || 'Examination',
        subjectName: ex.subjectName || 'Subject',
        timeSlot: ex.timeSlot || 'Timings TBA',
        roomNo: ex.roomNo && ex.roomNo !== '—' ? ex.roomNo : undefined,
        source: 'student',
      });
    }

    // 2. Published institution timetable rows (matched to student's class/section if available)
    const studentSec = (session?.section || '').trim().toLowerCase();
    for (const record of timetables || []) {
      const tt = record.timetable;
      if (!tt || !Array.isArray(tt.rows)) continue;

      const matchingClassIds = new Set<string>();
      if (Array.isArray(tt.classes) && tt.classes.length > 0 && studentSec) {
        for (const cls of tt.classes) {
          const clsLabel = String(cls.name || cls.id || '').trim().toLowerCase();
          if (
            clsLabel &&
            (clsLabel === studentSec ||
              studentSec.includes(clsLabel) ||
              clsLabel.includes(studentSec))
          ) {
            matchingClassIds.add(cls.id);
          }
        }
      }

      for (const row of tt.rows) {
        const iso = parseISODate(row.date);
        if (!iso) continue;

        const slotList = Array.isArray(row.slots) && row.slots.length > 0
          ? row.slots
          : [
              {
                id: `${row.id}-legacy`,
                course: row.course,
                subjects: Array.isArray(row.subjects) ? row.subjects : [],
                timings: row.timings || {},
              },
            ];

        for (const slot of slotList) {
          const subjects = (Array.isArray(slot.subjects) ? slot.subjects : [])
            .map((s) => String(s || '').trim())
            .filter((s) => s && s !== '-' && s !== '—');

          const timingEntries = slot.timings && typeof slot.timings === 'object'
            ? Object.entries(slot.timings)
            : [];
          const matchedTiming =
            timingEntries.find(([clsId]) => matchingClassIds.has(clsId))?.[1] ||
            timingEntries[0]?.[1];
          const timeLabel =
            matchedTiming && (matchedTiming.startTime || matchedTiming.endTime)
              ? [matchedTiming.startTime, matchedTiming.endTime].filter(Boolean).join(' – ')
              : 'Timings TBA';

          const subjectLabel =
            subjects.length > 0
              ? subjects.join(', ')
              : slot.course
                ? `${slot.course} Session`
                : 'Scheduled Session';

          const key = `${iso}|${subjectLabel.toLowerCase()}|${timeLabel.toLowerCase()}`;

          if (!map.has(key)) {
            map.set(key, {
              id: `${record.id}-${row.id || iso}-${slot.id || subjects.join('_')}`,
              dateISO: iso,
              dayName: row.day || getWeekdayShort(iso),
              examName: record.examinationName || tt.examinationName || 'Examination',
              subjectName: subjectLabel,
              timeSlot: timeLabel,
              source: 'timetable',
            });
          }
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => a.dateISO.localeCompare(b.dateISO));
  }, [examinations, timetables, session?.section]);

  // Month boundaries & grid cells
  const daysInMonth = useMemo(
    () => new Date(viewYear, viewMonth + 1, 0).getDate(),
    [viewYear, viewMonth]
  );
  const firstDayOfWeek = useMemo(
    () => new Date(viewYear, viewMonth, 1).getDay(),
    [viewYear, viewMonth]
  );
  const monthStartISO = useMemo(() => toISODate(viewYear, viewMonth, 1), [viewYear, viewMonth]);
  const monthEndISO = useMemo(
    () => toISODate(viewYear, viewMonth, daysInMonth),
    [viewYear, viewMonth, daysInMonth]
  );
  const monthTitle = `${MONTH_NAMES[viewMonth]} ${viewYear}`;
  const isViewingCurrentMonth =
    viewYear === now.getFullYear() && viewMonth === now.getMonth();

  // Dates highlighted in the currently viewed month
  const dayHighlights = useMemo(() => {
    const map = new Map<
      string,
      { hasFinal: boolean; hasTentative: boolean; sessionCount: number }
    >();

    for (const exam of schedules) {
      if (!isRangeOverlappingMonth(exam.start_date, exam.end_date, monthStartISO, monthEndISO)) {
        continue;
      }
      const isFinal = exam.publication_status === 'final_published';
      for (let d = 1; d <= daysInMonth; d++) {
        const iso = toISODate(viewYear, viewMonth, d);
        if (isDateInRange(iso, exam.start_date, exam.end_date)) {
          const prev = map.get(iso) || { hasFinal: false, hasTentative: false, sessionCount: 0 };
          map.set(iso, {
            hasFinal: prev.hasFinal || isFinal,
            hasTentative: prev.hasTentative || !isFinal,
            sessionCount: prev.sessionCount,
          });
        }
      }
    }

    for (const s of allSessions) {
      if (s.dateISO >= monthStartISO && s.dateISO <= monthEndISO) {
        const prev = map.get(s.dateISO) || {
          hasFinal: false,
          hasTentative: false,
          sessionCount: 0,
        };
        map.set(s.dateISO, {
          ...prev,
          sessionCount: prev.sessionCount + 1,
        });
      }
    }

    return map;
  }, [schedules, allSessions, monthStartISO, monthEndISO, viewYear, viewMonth, daysInMonth]);

  // Examination Calendar items overlapping currently viewed month
  const monthCalendarItems = useMemo(() => {
    return schedules
      .filter((exam) =>
        isRangeOverlappingMonth(exam.start_date, exam.end_date, monthStartISO, monthEndISO)
      )
      .sort((a, b) => (a.start_date || '').localeCompare(b.start_date || ''));
  }, [schedules, monthStartISO, monthEndISO]);

  // Subject/session entries in the currently viewed month
  const monthSessions = useMemo(() => {
    return allSessions.filter(
      (s) => s.dateISO >= monthStartISO && s.dateISO <= monthEndISO
    );
  }, [allSessions, monthStartISO, monthEndISO]);

  const hasAnyMonthItems = monthCalendarItems.length > 0 || monthSessions.length > 0;

  const goPrevMonth = () => {
    setSelectedDateISO(null);
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    setSelectedDateISO(null);
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    setSelectedDateISO(null);
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
  };

  const handleDayClick = (iso: string, isHighlighted: boolean) => {
    if (!isHighlighted) {
      setSelectedDateISO(null);
      return;
    }
    setSelectedDateISO((prev) => {
      const next = prev === iso ? null : iso;
      if (next && listSectionRef.current) {
        setTimeout(() => {
          listSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 50);
      }
      return next;
    });
  };

  // Leading empty slots before day 1
  const calendarCells = useMemo(() => {
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push({ day: null, iso: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, iso: toISODate(viewYear, viewMonth, d) });
    }
    return cells;
  }, [firstDayOfWeek, daysInMonth, viewYear, viewMonth]);

  if (authLoading || (!session && isAuthenticated)) {
    return (
      <div className="flex-1 bg-[#F8FAFC] dark:bg-[#000000] flex flex-col items-center justify-center p-6">
        <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mb-2" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Loading Exam Calendar...
        </p>
      </div>
    );
  }

  if (!isAuthenticated || !session) return null;

  return (
    <StudentPortalShell
      onRefresh={async () => {
        setIsRefreshing(true);
        await loadCalendarData();
      }}
      isExternalRefreshing={isRefreshing}
    >
      {/* Page Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h1 className="font-headline text-sm font-black text-slate-900 dark:text-white uppercase tracking-wide flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0" />
            <span>Exam Calendar</span>
          </h1>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Academic year schedule &bull; Live sync
          </p>
        </div>
        {!isViewingCurrentMonth && (
          <button
            type="button"
            onClick={goToToday}
            className="text-[10.5px] font-bold px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#1E1E1E] transition-colors shrink-0 cursor-pointer"
          >
            Today
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* 1. LIVE INTERACTIVE MONTHLY CALENDAR CARD                         */}
      {/* ================================================================= */}
      <section className="rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 overflow-hidden shadow-2xs transition-colors duration-200">
        {/* Month Navigation Header */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#191919]">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous Month"
            className="w-9 h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141414] hover:bg-slate-100 dark:hover:bg-[#222222] text-slate-800 dark:text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer active:scale-95"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <h2 className="font-headline font-black text-base text-slate-900 dark:text-white tracking-tight truncate">
              {monthTitle}
            </h2>
          </div>

          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next Month"
            className="w-9 h-9 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141414] hover:bg-slate-100 dark:hover:bg-[#222222] text-slate-800 dark:text-slate-100 flex items-center justify-center transition-colors shrink-0 cursor-pointer active:scale-95"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Weekday Row */}
        <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800/80 px-1.5 py-2 text-center">
          {WEEKDAYS.map((day, idx) => (
            <div
              key={day}
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider',
                idx === 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 dark:text-slate-400'
              )}
            >
              {day}
            </div>
          ))}
        </div>

        {/* Date Grid */}
        <div className="grid grid-cols-7 gap-1 p-2">
          {calendarCells.map((cell, idx) => {
            if (!cell.day || !cell.iso) {
              return <div key={`empty-${idx}`} className="h-10" aria-hidden="true" />;
            }

            const highlight = dayHighlights.get(cell.iso);
            const isHighlighted = Boolean(highlight);
            const isToday = cell.iso === todayISO;
            const isSelected = cell.iso === selectedDateISO;
            const isFinal = Boolean(highlight?.hasFinal);
            const isTentative = Boolean(highlight?.hasTentative);
            const hasSession = Boolean(highlight && highlight.sessionCount > 0);
            const isSunday = idx % 7 === 0;

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => handleDayClick(cell.iso!, isHighlighted)}
                aria-label={`${cell.day} ${monthTitle}${isHighlighted ? ' - Examination Scheduled' : ''}`}
                className={cn(
                  'relative h-10 w-full rounded-md flex flex-col items-center justify-center text-xs font-semibold transition-all select-none',
                  isHighlighted ? 'cursor-pointer' : 'cursor-default',
                  // Base surface & highlight states
                  isFinal
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-400/80 dark:bg-emerald-950/55 dark:text-emerald-200 dark:border-emerald-500/70 font-black'
                    : isTentative
                      ? 'bg-blue-50 text-blue-900 border border-blue-400/80 dark:bg-blue-950/55 dark:text-blue-200 dark:border-blue-500/70 font-black'
                      : hasSession
                        ? 'bg-indigo-50 text-indigo-900 border border-indigo-400/80 dark:bg-indigo-950/55 dark:text-indigo-200 dark:border-indigo-500/70 font-black'
                        : isSunday
                          ? 'text-rose-600/85 dark:text-rose-400/85 border border-transparent hover:bg-slate-50 dark:hover:bg-[#1C1C1C]'
                          : 'text-slate-700 dark:text-slate-200 border border-transparent hover:bg-slate-50 dark:hover:bg-[#1C1C1C]',
                  // Today ring
                  isToday && !isSelected && 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-[#141414] font-black',
                  // Selected date emphasis
                  isSelected && 'ring-2 ring-indigo-600 dark:ring-indigo-400 ring-offset-1 ring-offset-white dark:ring-offset-[#141414] scale-[1.03]'
                )}
              >
                <span className="leading-none">{cell.day}</span>
                {/* Indicator Dot Row */}
                {isHighlighted && (
                  <span className="flex items-center justify-center gap-0.5 mt-1">
                    {isFinal && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                    )}
                    {isTentative && !isFinal && (
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400" />
                    )}
                    {hasSession && (
                      <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400" />
                    )}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Minimal Calendar Legend */}
        <div className="px-3 py-2 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-[#171717] flex items-center justify-between gap-2 flex-wrap text-[10px] font-semibold text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
            Confirmed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
            Tentative
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-indigo-500 inline-block" />
            Subject Paper
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-sm ring-1.5 ring-slate-900 dark:ring-white inline-block" />
            Today
          </span>
        </div>
      </section>

      {/* ================================================================= */}
      {/* 2. EXAMINATION DETAILS LIST FOR CURRENTLY VIEWED MONTH            */}
      {/* ================================================================= */}
      <div ref={listSectionRef} className="space-y-2.5 pt-0.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="font-headline text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
            {selectedDateISO
              ? `Schedules on ${formatDDMMYYYY(selectedDateISO)}`
              : `Examinations in ${monthTitle}`}
          </h3>
          {selectedDateISO ? (
            <button
              type="button"
              onClick={() => setSelectedDateISO(null)}
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Show All
            </button>
          ) : (
            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400">
              {monthCalendarItems.length + monthSessions.length} entries
            </span>
          )}
        </div>

        {isLoading ? (
          <div className="rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 p-7 text-center space-y-2">
            <Loader2 className="w-5 h-5 text-slate-500 dark:text-slate-400 animate-spin mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Loading examination schedule...
            </p>
          </div>
        ) : !hasAnyMonthItems ? (
          <div className="rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 p-6 text-center space-y-1.5">
            <Calendar className="w-5 h-5 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              No examinations scheduled for {monthTitle}.
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Use the arrow buttons above to browse other months of the academic year.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {/* Academic Year Calendar Entries */}
            {monthCalendarItems
              .filter(
                (exam) =>
                  !selectedDateISO ||
                  isDateInRange(selectedDateISO, exam.start_date, exam.end_date)
              )
              .map((exam) => {
                const isFinal = exam.publication_status === 'final_published';
                const duration = getDaysCount(exam.start_date, exam.end_date);
                const startDay = getWeekdayShort(exam.start_date);
                const endDay = getWeekdayShort(exam.end_date);

                return (
                  <article
                    key={`cal-${exam.slot_number}-${exam.exam_name}`}
                    className={cn(
                      'rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 overflow-hidden transition-all',
                      selectedDateISO && 'ring-1 ring-indigo-500/40'
                    )}
                  >
                    <div
                      className={cn(
                        'h-1 w-full',
                        isFinal ? 'bg-emerald-500' : 'bg-blue-500'
                      )}
                    />
                    <div className="p-3.5 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {isFinal ? (
                              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-700/80 font-bold text-[9.5px] px-1.5 py-0 h-4 gap-1">
                                <CheckCircle2 className="w-2.5 h-2.5" />
                                Confirmed
                              </Badge>
                            ) : (
                              <Badge className="bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/70 dark:text-blue-300 dark:border-blue-700/80 font-bold text-[9.5px] px-1.5 py-0 h-4 gap-1">
                                <Clock className="w-2.5 h-2.5" />
                                Tentative
                              </Badge>
                            )}
                            {duration && (
                              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                {duration}
                              </span>
                            )}
                          </div>
                          <h4 className="font-headline text-sm font-black text-slate-900 dark:text-white leading-snug break-words">
                            {exam.exam_name}
                          </h4>
                        </div>

                        {exam.total_marks ? (
                          <div className="text-right shrink-0 bg-slate-50 dark:bg-[#1C1C1C] border border-slate-200 dark:border-slate-700 px-2 py-1 rounded-md">
                            <span className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase block leading-none">
                              Marks
                            </span>
                            <span className="font-mono text-xs font-black text-slate-900 dark:text-white flex items-center gap-0.5 justify-end mt-0.5">
                              <Award className="w-3 h-3 text-amber-500 dark:text-amber-400" />
                              {exam.total_marks}
                            </span>
                          </div>
                        ) : null}
                      </div>

                      <div className="bg-slate-50 dark:bg-[#1C1C1C] border border-slate-200 dark:border-slate-700/80 rounded-md px-2.5 py-2 text-xs flex items-center justify-between gap-2">
                        <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5 shrink-0 font-semibold">
                          <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          Dates
                        </span>
                        <span className="font-bold text-slate-900 dark:text-white text-right">
                          {formatDateRangeDDMMYYYY(exam.start_date, exam.end_date)}
                          {startDay && (
                            <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 ml-1">
                              ({endDay && exam.end_date && exam.end_date !== exam.start_date
                                ? `${startDay}–${endDay}`
                                : startDay})
                            </span>
                          )}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}

            {/* Specific Subject / Session Papers in This Month */}
            {monthSessions
              .filter((s) => !selectedDateISO || s.dateISO === selectedDateISO)
              .map((s) => (
                <article
                  key={`session-${s.id}`}
                  className={cn(
                    'rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 p-3.5 space-y-1.5 transition-all',
                    selectedDateISO === s.dateISO && 'ring-1 ring-indigo-500/40'
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-indigo-700 dark:text-indigo-300">
                        <BookOpen className="w-3 h-3 shrink-0" />
                        <span className="truncate">{s.examName}</span>
                      </span>
                      <h4 className="font-headline text-sm font-extrabold text-slate-900 dark:text-white leading-snug break-words">
                        {s.subjectName}
                      </h4>
                    </div>
                    {s.roomNo && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-black text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 py-0.5 rounded-md shrink-0">
                        <MapPin className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                        Rm {s.roomNo}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-semibold text-slate-600 dark:text-slate-300 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      {formatDDMMYYYY(s.dateISO)}
                      {s.dayName ? ` (${s.dayName.slice(0, 3)})` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      {s.timeSlot}
                    </span>
                  </div>
                </article>
              ))}
          </div>
        )}
      </div>
    </StudentPortalShell>
  );
}

export default function StudentExaminationCalendarPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 bg-[#F8FAFC] dark:bg-[#000000] flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-indigo-600 dark:text-indigo-400 animate-spin" />
        </div>
      }
    >
      <CalendarContent />
    </Suspense>
  );
}
