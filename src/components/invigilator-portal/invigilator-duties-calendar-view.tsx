"use client";

import React, { useState, useMemo, useRef } from 'react';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import {
  getCachedSavedAllotments,
  toISTDateString,
} from '@/lib/invigilator-portal-service';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Clock,
  Users,
  DoorOpen,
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

interface CalendarSessionDetail {
  id: string;
  allotmentName: string;
  dateISO: string;
  formattedDate: string;
  dayName: string;
  subject: string;
  timings: string;
  invigilatorRows: { name: string; roomNo: string }[];
  relieverRows: { name: string; assignedRooms: string }[];
}

function toISODate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function formatDDMMYYYY(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : iso;
}

function getWeekdayName(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  try {
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return dt.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  } catch {
    return '';
  }
}

export function InvigilatorDutiesCalendarView() {
  const { session, duties } = useInvigilatorPortal();

  const todayISO = useMemo(() => toISTDateString(new Date()), []);
  const [todayY, todayM] = useMemo(() => {
    const p = todayISO.split('-').map(Number);
    return [p[0] || new Date().getFullYear(), (p[1] || new Date().getMonth() + 1) - 1];
  }, [todayISO]);

  const [viewYear, setViewYear] = useState<number>(todayY);
  const [viewMonth, setViewMonth] = useState<number>(todayM);
  const [selectedDateISO, setSelectedDateISO] = useState<string | null>(null);
  const detailRef = useRef<HTMLDivElement | null>(null);

  // Build complete pure-IST date -> examination room allocation sessions list from live Supabase allotments
  const allSessions = useMemo<CalendarSessionDetail[]>(() => {
    const allotments = getCachedSavedAllotments(session?.institutionId);
    const list: CalendarSessionDetail[] = [];

    for (const allotment of allotments) {
      const exams = Array.isArray(allotment.examinations) ? allotment.examinations : [];
      const roomAllocs = allotment.roomAllocations || {};

      for (const ex of exams) {
        const dateISO = toISTDateString(ex.date);
        if (!dateISO) continue;
        const sess = roomAllocs[ex.id];
        const invRows: { name: string; roomNo: string }[] = [];
        const relRows: { name: string; assignedRooms: string }[] = [];

        if (sess) {
          for (const d of sess.invigilatorDuties || []) {
            invRows.push({
              name: d.invigilatorName || 'Invigilator',
              roomNo: String((d as any).roomNo ?? d.room ?? '—').trim(),
            });
          }
          // Natural sort by room number
          invRows.sort((a, b) =>
            a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true, sensitivity: 'base' })
          );

          for (const r of sess.relieverDuties || []) {
            const rooms = Array.isArray((r as any).rooms)
              ? (r as any).rooms.map((rm: any) => String(rm).trim()).filter(Boolean).join(', ')
              : String((r as any).assignedRooms || '—');
            relRows.push({
              name: (r as any).relieverName || (r as any).invigilatorName || 'Reliever',
              assignedRooms: rooms || '—',
            });
          }
        }

        const timings =
          ex.startTime && ex.endTime
            ? `${ex.startTime} – ${ex.endTime}`
            : ex.startTime || 'Timings TBA';

        list.push({
          id: `${allotment.id}-${ex.id}`,
          allotmentName: ex.examName || allotment.name || 'Examination',
          dateISO,
          formattedDate: formatDDMMYYYY(dateISO),
          dayName: getWeekdayName(dateISO),
          subject: ex.subject || 'Subject',
          timings,
          invigilatorRows: invRows,
          relieverRows: relRows,
        });
      }
    }

    list.sort((a, b) => {
      if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
      return a.timings.localeCompare(b.timings);
    });
    return list;
  }, [session?.institutionId, duties]);

  const monthTitle = `${MONTH_NAMES[viewMonth]} ${viewYear}`;
  const daysInMonth = useMemo(() => new Date(viewYear, viewMonth + 1, 0).getDate(), [viewYear, viewMonth]);
  const firstDayOfWeek = useMemo(() => new Date(viewYear, viewMonth, 1).getDay(), [viewYear, viewMonth]);
  const monthStartISO = toISODate(viewYear, viewMonth, 1);
  const monthEndISO = toISODate(viewYear, viewMonth, daysInMonth);
  const isCurrentMonth = viewYear === todayY && viewMonth === todayM;

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, CalendarSessionDetail[]>();
    for (const s of allSessions) {
      if (s.dateISO >= monthStartISO && s.dateISO <= monthEndISO) {
        const arr = map.get(s.dateISO) || [];
        arr.push(s);
        map.set(s.dateISO, arr);
      }
    }
    return map;
  }, [allSessions, monthStartISO, monthEndISO]);

  const activeSessions = useMemo(() => {
    if (selectedDateISO) return sessionsByDate.get(selectedDateISO) || [];
    return allSessions.filter((s) => s.dateISO >= monthStartISO && s.dateISO <= monthEndISO);
  }, [selectedDateISO, sessionsByDate, allSessions, monthStartISO, monthEndISO]);

  const calendarCells = useMemo(() => {
    const cells: Array<{ day: number | null; iso: string | null }> = [];
    for (let i = 0; i < firstDayOfWeek; i++) cells.push({ day: null, iso: null });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, iso: toISODate(viewYear, viewMonth, d) });
    return cells;
  }, [firstDayOfWeek, daysInMonth, viewYear, viewMonth]);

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

  const goToday = () => {
    setSelectedDateISO(null);
    setViewYear(todayY);
    setViewMonth(todayM);
  };

  const handleDayClick = (iso: string, hasExam: boolean) => {
    if (!hasExam) {
      setSelectedDateISO(null);
      return;
    }
    setSelectedDateISO((prev) => {
      const next = prev === iso ? null : iso;
      if (next && detailRef.current) {
        setTimeout(() => {
          detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 50);
      }
      return next;
    });
  };

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <h2 className="font-headline font-black text-base text-slate-900 dark:text-white tracking-tight flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Duties Calendar</span>
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Tap a highlighted date for room allocation
          </p>
        </div>
        {!isCurrentMonth && (
          <button
            type="button"
            onClick={goToday}
            className="text-[10.5px] font-bold px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#141414] text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
          >
            Today
          </button>
        )}
      </div>

      {/* Interactive Monthly Calendar Card */}
      <section className="rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 overflow-hidden shadow-2xs">
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#191919]">
          <button
            type="button"
            onClick={goPrevMonth}
            aria-label="Previous Month"
            className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141414] hover:bg-slate-100 dark:hover:bg-[#222] text-slate-800 dark:text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <h3 className="font-headline font-black text-sm text-slate-900 dark:text-white tracking-tight">
            {monthTitle}
          </h3>
          <button
            type="button"
            onClick={goNextMonth}
            aria-label="Next Month"
            className="w-8 h-8 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#141414] hover:bg-slate-100 dark:hover:bg-[#222] text-slate-800 dark:text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800 px-1 py-1.5 text-center">
          {WEEKDAYS.map((day, idx) => (
            <div
              key={day}
              className={cn(
                'text-[9.5px] font-bold uppercase tracking-wider',
                idx === 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
              )}
            >
              {day}
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7 gap-1 p-1.5">
          {calendarCells.map((cell, idx) => {
            if (!cell.day || !cell.iso) {
              return <div key={`e-${idx}`} className="h-9" aria-hidden="true" />;
            }
            const daySessions = sessionsByDate.get(cell.iso);
            const hasExam = Boolean(daySessions && daySessions.length > 0);
            const isToday = cell.iso === todayISO;
            const isSelected = cell.iso === selectedDateISO;
            const isSunday = idx % 7 === 0;

            return (
              <button
                key={cell.iso}
                type="button"
                onClick={() => handleDayClick(cell.iso!, hasExam)}
                className={cn(
                  'h-9 w-full rounded-md flex flex-col items-center justify-center text-xs font-semibold transition-all select-none',
                  hasExam
                    ? 'bg-indigo-50 text-indigo-900 border border-indigo-400/80 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-500/70 font-black cursor-pointer'
                    : isSunday
                      ? 'text-rose-600/85 dark:text-rose-400/85 border border-transparent cursor-default'
                      : 'text-slate-700 dark:text-slate-200 border border-transparent cursor-default',
                  isToday && !isSelected && 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 ring-offset-white dark:ring-offset-[#141414] font-black',
                  isSelected && 'ring-2 ring-pink-500 dark:ring-pink-400 ring-offset-1 ring-offset-white dark:ring-offset-[#141414] scale-[1.04]'
                )}
              >
                <span className="leading-none">{cell.day}</span>
                {hasExam && (
                  <span className="w-1.5 h-1.5 rounded-full bg-indigo-600 dark:bg-indigo-400 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>
      </section>

      {/* Date Room Allocation Details Below Calendar */}
      <div ref={detailRef} className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h4 className="font-headline text-[11px] font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
            {selectedDateISO
              ? `Room Allocation • ${formatDDMMYYYY(selectedDateISO)}`
              : `Allocations in ${monthTitle}`}
          </h4>
          {selectedDateISO && (
            <button
              type="button"
              onClick={() => setSelectedDateISO(null)}
              className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
            >
              Show Month
            </button>
          )}
        </div>

        {activeSessions.length === 0 ? (
          <div className="rounded-lg bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 p-5 text-center space-y-1">
            <Calendar className="w-5 h-5 text-slate-400 dark:text-slate-500 mx-auto" />
            <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
              No examination duties scheduled for {selectedDateISO ? formatDDMMYYYY(selectedDateISO) : monthTitle}.
            </p>
          </div>
        ) : (
          activeSessions.map((sess) => (
            <article
              key={sess.id}
              className="rounded-xl bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-700 overflow-hidden shadow-2xs"
            >
              {/* Header Summary */}
              <div className="bg-indigo-50/80 dark:bg-indigo-950/35 border-b border-indigo-200/80 dark:border-indigo-900/60 px-3 py-2.5 space-y-1">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[10.5px] font-black text-indigo-900 dark:text-indigo-200">
                    {sess.formattedDate} ({sess.dayName.slice(0, 3)})
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[9.5px] font-bold px-1.5 py-0 border-indigo-300 dark:border-indigo-700 text-indigo-800 dark:text-indigo-200 bg-white/80 dark:bg-[#141414]"
                  >
                    {sess.invigilatorRows.length} Rooms | {sess.relieverRows.length} Relievers
                  </Badge>
                </div>
                <div className="text-xs font-black text-slate-900 dark:text-white leading-snug">
                  {sess.subject}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>{sess.timings}</span>
                </div>
              </div>

              {/* Invigilator's Duty Table (Sl. No., Name, Room No. — NO Designation!) */}
              <div className="p-2.5 space-y-2.5">
                <div>
                  <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                    <DoorOpen className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                    <span>Invigilator&apos;s Duty</span>
                  </div>
                  {sess.invigilatorRows.length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 italic px-1">
                      Room allocation not published yet.
                    </p>
                  ) : (
                    <div className="border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden">
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold">
                          <tr>
                            <th className="py-1.5 px-2 w-10 text-center">Sl.</th>
                            <th className="py-1.5 px-2">Name</th>
                            <th className="py-1.5 px-2 w-20 text-center">Room No.</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {sess.invigilatorRows.map((row, rIdx) => (
                            <tr key={`${sess.id}-inv-${rIdx}`} className="bg-white dark:bg-[#141414]">
                              <td className="py-1.5 px-2 text-center font-semibold text-slate-500 dark:text-slate-400">
                                {rIdx + 1}
                              </td>
                              <td className="py-1.5 px-2 font-bold text-slate-900 dark:text-white break-words">
                                {row.name}
                              </td>
                              <td className="py-1.5 px-2 text-center font-black text-indigo-700 dark:text-indigo-300">
                                {row.roomNo}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Relievers Duty Table (Sl. No., Name, Assigned Rooms) */}
                {sess.relieverRows.length > 0 && (
                  <div>
                    <div className="text-[10px] font-black uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                      <Users className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Relievers Duty</span>
                    </div>
                    <div className="border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden">
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold">
                          <tr>
                            <th className="py-1.5 px-2 w-10 text-center">Sl.</th>
                            <th className="py-1.5 px-2">Name</th>
                            <th className="py-1.5 px-2 w-24 text-center">Assigned Rooms</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {sess.relieverRows.map((row, rIdx) => (
                            <tr key={`${sess.id}-rel-${rIdx}`} className="bg-white dark:bg-[#141414]">
                              <td className="py-1.5 px-2 text-center font-semibold text-slate-500 dark:text-slate-400">
                                {rIdx + 1}
                              </td>
                              <td className="py-1.5 px-2 font-bold text-slate-900 dark:text-white break-words">
                                {row.name}
                              </td>
                              <td className="py-1.5 px-2 text-center font-bold text-emerald-700 dark:text-emerald-300">
                                {row.assignedRooms}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
