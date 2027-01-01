"use client";

import React, { useState, useMemo } from 'react';
import { InvigilatorDuty } from '@/lib/invigilator-portal-types';
import { RoomAttendanceSheet } from './room-attendance-sheet';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Calendar,
  Clock,
  DoorOpen,
  Users,
  ClipboardList,
  ArrowRight,
  BookOpen,
  CheckCircle2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

interface DutiesHistoryViewProps {
  duties: InvigilatorDuty[];
}

function formatDDMMYYYY(dateStr?: string, fallback?: string): string {
  if (!dateStr) return fallback || 'Date TBA';
  const m = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return `${m[3]}.${m[2]}.${m[1]}`;
  }
  return fallback || dateStr;
}

export function DutiesHistoryView({ duties }: DutiesHistoryViewProps) {
  const [selectedDuty, setSelectedDuty] = useState<InvigilatorDuty | null>(null);
  const [segment, setSegment] = useState<'upcoming' | 'completed'>('upcoming');

  const { upcomingDuties, completedDuties } = useMemo(() => {
    const upcoming: InvigilatorDuty[] = [];
    const completed: InvigilatorDuty[] = [];

    for (const d of duties) {
      if (d.isPast || d.attendanceSubmitted) {
        completed.push(d);
      } else {
        upcoming.push(d);
      }
    }

    // Completed sorted most recent first for convenient historical review
    completed.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    return { upcomingDuties: upcoming, completedDuties: completed };
  }, [duties]);

  const displayedDuties = segment === 'upcoming' ? upcomingDuties : completedDuties;

  if (selectedDuty) {
    return (
      <RoomAttendanceSheet
        duty={selectedDuty}
        onBack={() => setSelectedDuty(null)}
      />
    );
  }

  return (
    <div className="space-y-3">
      {/* Section Title */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div>
          <h2 className="font-headline font-black text-base text-slate-900 dark:text-white tracking-tight">
            Allocated Duties
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Live examination schedule &amp; history
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-[10px] font-bold px-2 py-0.5 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-[#141414] shrink-0"
        >
          {duties.length} Total
        </Badge>
      </div>

      {/* Two Clear Segments: Upcoming | Completed */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-200/70 dark:bg-[#141414] p-1 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={() => setSegment('upcoming')}
          className={cn(
            'py-2 px-2 rounded-md text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
            segment === 'upcoming'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#1F1F1F]'
          )}
        >
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>Upcoming ({upcomingDuties.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setSegment('completed')}
          className={cn(
            'py-2 px-2 rounded-md text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 cursor-pointer',
            segment === 'completed'
              ? 'bg-emerald-600 text-white shadow-sm'
              : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-[#1F1F1F]'
          )}
        >
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Completed ({completedDuties.length})</span>
        </button>
      </div>

      {/* Cards List (Strictly One Examination = One Card, Single-Column Mobile) */}
      {displayedDuties.length === 0 ? (
        <div className="p-6 text-center bg-white dark:bg-[#141414] rounded-xl border border-slate-200 dark:border-slate-800 space-y-1.5">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            {segment === 'upcoming' ? (
              <Calendar className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <h3 className="font-headline font-bold text-sm text-slate-900 dark:text-white">
            {segment === 'upcoming'
              ? 'No Upcoming Duties'
              : 'No Completed Duties Yet'}
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {segment === 'upcoming'
              ? 'New examination duties allotted to you will appear here automatically.'
              : 'Completed duties and submitted sessions will remain saved here for reference.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedDuties.map((duty) => (
            <article
              key={duty.dutyId}
              className="bg-white dark:bg-[#141414] border-[1.5px] border-slate-200 dark:border-slate-700 rounded-xl p-3.5 shadow-2xs space-y-3"
            >
              {/* Meta Badges */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5">
                  {duty.sessionCode && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-extrabold px-1.5 py-0 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/50"
                    >
                      {duty.sessionCode}
                    </Badge>
                  )}
                  {duty.isToday ? (
                    <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold text-[10px] px-1.5 py-0">
                      Today
                    </Badge>
                  ) : segment === 'upcoming' ? (
                    <Badge
                      variant="outline"
                      className="bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-800 font-bold text-[10px] px-1.5 py-0"
                    >
                      Upcoming
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 font-bold text-[10px] px-1.5 py-0"
                    >
                      Completed
                    </Badge>
                  )}
                </div>

                {duty.attendanceSubmitted ? (
                  <Badge className="bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-600 dark:text-white dark:border-emerald-500 font-bold text-[10px] px-2 py-0.5">
                    Attendance Submitted
                  </Badge>
                ) : duty.attendanceStatus === 'Correction Requested' ? (
                  <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold text-[10px] px-2 py-0.5">
                    Edit Requested
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold text-[10px] px-2 py-0.5"
                  >
                    Attendance Pending
                  </Badge>
                )}
              </div>

              {/* Subject & Exam Name */}
              <div className="space-y-0.5">
                <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                  <BookOpen className="w-3 h-3 shrink-0" />
                  <span className="truncate">{duty.examName}</span>
                </div>
                <h3 className="font-headline font-black text-base text-slate-900 dark:text-white leading-snug break-words">
                  {duty.subjectName}
                </h3>
              </div>

              {/* Core Live Details Grid */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="space-y-0.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Date
                  </span>
                  <div className="flex items-center gap-1 font-bold text-slate-800 dark:text-slate-100">
                    <Calendar className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="truncate">
                      {formatDDMMYYYY(duty.date, duty.formattedDate)}
                    </span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Timings
                  </span>
                  <div className="flex items-center gap-1 font-bold text-slate-800 dark:text-slate-100">
                    <Clock className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="truncate">{duty.sessionTime}</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Room No.
                  </span>
                  <div className="flex items-center gap-1 font-black text-indigo-700 dark:text-indigo-300">
                    <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Room {duty.roomNo}</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[9.5px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Students
                  </span>
                  <div className="flex items-center gap-1 font-black text-slate-900 dark:text-white">
                    <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{duty.totalStudents}</span>
                  </div>
                </div>
              </div>

              {/* View Attendance CTA */}
              <Button
                type="button"
                onClick={() => setSelectedDuty(duty)}
                className="w-full h-9 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs gap-1.5 cursor-pointer"
              >
                <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                <span>View Attendance</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Button>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
