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
  CheckCircle2,
  Eye,
  History,
  ArrowRight,
} from 'lucide-react';

interface DutiesHistoryViewProps {
  duties: InvigilatorDuty[];
}

export function DutiesHistoryView({ duties }: DutiesHistoryViewProps) {
  const [selectedDuty, setSelectedDuty] = useState<InvigilatorDuty | null>(null);

  if (selectedDuty) {
    return (
      <RoomAttendanceSheet
        duty={selectedDuty}
        onBack={() => setSelectedDuty(null)}
        isViewOnly={true}
      />
    );
  }

  if (duties.length === 0) {
    return (
      <div className="p-8 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs">
        <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-3">
          <History className="w-6 h-6" />
        </div>
        <h3 className="font-headline font-bold text-base text-slate-800 dark:text-white">
          No Past Duties Found
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
          Completed and submitted duties will appear here for review and historical records.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-headline font-black text-xl text-slate-900 dark:text-white tracking-tight">
          Duties History
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Review previous examination sessions and submitted room attendance
        </p>
      </div>

      {/* Desktop / Tablet Table (Requirement 12) */}
      <div className="hidden sm:block overflow-hidden bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase tracking-wider">
            <tr>
              <th className="py-3 px-4">Date &amp; Session</th>
              <th className="py-3 px-4">Subject &amp; External Details</th>
              <th className="py-3 px-4">Room</th>
              <th className="py-3 px-4 text-center">Students Assigned</th>
              <th className="py-3 px-4 text-center">Schedule</th>
              <th className="py-3 px-4 text-center">Attendance</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
            {duties.map((duty) => (
              <tr
                key={duty.dutyId}
                onClick={() => setSelectedDuty(duty)}
                className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40 cursor-pointer transition-colors align-top"
              >
                <td className="py-3.5 px-4 font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                  <div className="flex items-center gap-1.5">
                    {duty.sessionCode && (
                      <Badge variant="outline" className="text-[10px] font-extrabold px-1.5 py-0 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/70 dark:bg-indigo-950/50">
                        {duty.sessionCode}
                      </Badge>
                    )}
                    <span>{duty.formattedDate}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-normal mt-0.5">
                    {duty.sessionTime}
                  </div>
                </td>
                <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-white max-w-xs">
                  <div>{duty.subjectName}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                    {duty.examName}
                  </div>
                  {(duty.combination || duty.dutyRole || duty.relieverName || duty.notes || duty.instructions || duty.externalDetails) && (
                    <div className="mt-1.5 space-y-0.5 text-[10px] font-normal text-slate-600 dark:text-slate-300">
                      {duty.combination && (
                        <div><span className="font-semibold">Combination:</span> {duty.combination}</div>
                      )}
                      {duty.dutyRole && (
                        <div><span className="font-semibold">Role:</span> {duty.dutyRole}</div>
                      )}
                      {duty.relieverName && (
                        <div><span className="font-semibold">Reliever:</span> {duty.relieverName}</div>
                      )}
                      {duty.notes && (
                        <div><span className="font-semibold">Notes:</span> {duty.notes}</div>
                      )}
                      {duty.instructions && (
                        <div><span className="font-semibold">Instructions:</span> {duty.instructions}</div>
                      )}
                      {duty.externalDetails &&
                        Object.entries(duty.externalDetails)
                          .filter(([k]) => k !== 'Subjects / Batches' && k !== 'Reliever' && k !== 'Role')
                          .map(([k, v]) => (
                            <div key={k}><span className="font-semibold">{k}:</span> {v}</div>
                          ))}
                    </div>
                  )}
                </td>
                <td className="py-3.5 px-4 font-bold text-indigo-700 dark:text-indigo-400 whitespace-nowrap">
                  Room {duty.roomNo}
                </td>
                <td className="py-3.5 px-4 text-center font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap">
                  {duty.totalStudents}
                </td>
                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                  {duty.isToday ? (
                    <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-300 dark:border-indigo-800 font-bold text-[10px]">
                      Today / Active
                    </Badge>
                  ) : duty.isUpcoming ? (
                    <Badge variant="outline" className="bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-800 font-bold text-[10px]">
                      Upcoming
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 font-bold text-[10px]">
                      Past
                    </Badge>
                  )}
                </td>
                <td className="py-3.5 px-4 text-center whitespace-nowrap">
                  {duty.attendanceSubmitted ? (
                    <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px]">
                      Submitted ✓
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold text-[10px]">
                      Pending
                    </Badge>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedDuty(duty);
                    }}
                    className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-slate-800 h-8 font-bold text-xs gap-1"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View</span>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Card List (Requirement 19) */}
      <div className="block sm:hidden space-y-3">
        {duties.map((duty) => (
          <div
            key={duty.dutyId}
            onClick={() => setSelectedDuty(duty)}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-2xs hover:border-indigo-300 dark:hover:border-indigo-700 transition-all cursor-pointer"
          >
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-bold text-indigo-700 dark:text-indigo-400">
                  Room {duty.roomNo}
                </span>
                {duty.sessionCode && (
                  <Badge variant="outline" className="text-[10px] font-extrabold px-1.5 py-0 border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300">
                    {duty.sessionCode}
                  </Badge>
                )}
              </div>
              {duty.attendanceSubmitted ? (
                <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px]">
                  Submitted ✓
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold text-[10px]">
                  Pending
                </Badge>
              )}
            </div>

            <h3 className="font-bold text-slate-900 dark:text-white text-sm mb-1">
              {duty.subjectName}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-2">
              {duty.examName}
            </p>

            {(duty.combination || duty.notes || duty.instructions || duty.relieverName) && (
              <div className="mb-2 space-y-0.5 text-[10px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg p-2">
                {duty.combination && <div><strong>Subjects / Batches:</strong> {duty.combination}</div>}
                {duty.relieverName && <div><strong>Reliever:</strong> {duty.relieverName}</div>}
                {duty.notes && <div><strong>Notes:</strong> {duty.notes}</div>}
                {duty.instructions && <div><strong>Instructions:</strong> {duty.instructions}</div>}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-slate-400" />
                <span>{duty.formattedDate}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-slate-400" />
                <span>{duty.sessionTime}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-slate-400" />
                <span>{duty.totalStudents} Students</span>
              </div>
              <div className="flex items-center justify-end text-indigo-600 dark:text-indigo-400 font-bold text-xs gap-1">
                <span>View Attendance</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
