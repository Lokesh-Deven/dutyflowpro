"use client";

import React, { useState } from 'react';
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
} from 'lucide-react';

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

  if (selectedDuty) {
    return (
      <RoomAttendanceSheet
        duty={selectedDuty}
        onBack={() => setSelectedDuty(null)}
      />
    );
  }

  if (duties.length === 0) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs space-y-2">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-1">
          <ClipboardList className="w-6 h-6" />
        </div>
        <h3 className="font-headline font-bold text-base text-slate-900 dark:text-white">
          No Duties Allocated Yet
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto leading-relaxed">
          Your live examination duties will appear here automatically once allotted by your institution.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-headline font-black text-xl text-slate-900 dark:text-white tracking-tight">
            Allocated Duties
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {duties.length} live examination{duties.length === 1 ? '' : 's'} allotted to your account
          </p>
        </div>
        <Badge
          variant="outline"
          className="text-[11px] font-bold px-2.5 py-1 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 shrink-0"
        >
          {duties.length} {duties.length === 1 ? 'Exam' : 'Exams'}
        </Badge>
      </div>

      {/* One Examination = One Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
        {duties.map((duty) => (
          <article
            key={duty.dutyId}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 sm:p-5 shadow-2xs hover:border-indigo-400/80 dark:hover:border-indigo-500/70 transition-all flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              {/* Top Meta Badges */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {duty.sessionCode && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-extrabold px-2 py-0.5 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/50"
                    >
                      {duty.sessionCode}
                    </Badge>
                  )}
                  {duty.isToday ? (
                    <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold text-[10px] px-2 py-0.5">
                      Today
                    </Badge>
                  ) : duty.isUpcoming ? (
                    <Badge
                      variant="outline"
                      className="bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-800 font-bold text-[10px] px-2 py-0.5"
                    >
                      Upcoming
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 font-bold text-[10px] px-2 py-0.5"
                    >
                      Completed
                    </Badge>
                  )}
                </div>

                {duty.attendanceSubmitted ? (
                  <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px] px-2 py-0.5">
                    Submitted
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
                    Pending
                  </Badge>
                )}
              </div>

              {/* Subject & Exam Name */}
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                  <BookOpen className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{duty.examName}</span>
                </div>
                <h3 className="font-headline font-black text-lg text-slate-900 dark:text-white leading-snug break-words">
                  {duty.subjectName}
                </h3>
              </div>

              {/* Core Live Details Grid */}
              <div className="grid grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Date
                  </span>
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span>
                      {formatDDMMYYYY(duty.date, duty.formattedDate)}
                      {duty.dayOfWeek ? (
                        <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 ml-1">
                          ({duty.dayOfWeek.slice(0, 3)})
                        </span>
                      ) : null}
                    </span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Timings
                  </span>
                  <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                    <Clock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                    <span className="truncate">{duty.sessionTime}</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Allocated Room
                  </span>
                  <div className="flex items-center gap-1.5 font-black text-indigo-700 dark:text-indigo-300">
                    <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                    <span>Room {duty.roomNo}</span>
                  </div>
                </div>

                <div className="space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                    Students
                  </span>
                  <div className="flex items-center gap-1.5 font-black text-slate-900 dark:text-white">
                    <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>{duty.totalStudents}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Action Button */}
            <Button
              type="button"
              onClick={() => setSelectedDuty(duty)}
              className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs gap-2 transition-all active:scale-[0.99] cursor-pointer"
            >
              <ClipboardList className="w-4 h-4 shrink-0" />
              <span>View Attendance</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </Button>
          </article>
        ))}
      </div>
    </div>
  );
}
