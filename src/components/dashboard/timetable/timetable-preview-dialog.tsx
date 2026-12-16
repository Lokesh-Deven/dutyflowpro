"use client";

import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ExaminationTimetable } from '@/lib/examination-timetable-types';
import { SignatoryInfo } from '@/lib/types';
import { generateExaminationTimetablePdf } from '@/lib/examination-timetable-pdf';
import { Download, FileText, CheckCircle2, Lock, Globe, Loader2 } from 'lucide-react';
import { formatDateToDDMMYYYY, normalizeTimetableRows } from '@/lib/examination-timetable-service';
import { formatSubjectWithCode } from '@/lib/student-seating-utils';
import { useAuth } from '@/lib/auth-context';
import { ApprovalRestrictionDialog } from '@/components/dashboard/approval-restriction-dialog';
import { cn } from '@/lib/utils';

interface TimetablePreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timetable: ExaminationTimetable | null;
  signatory?: SignatoryInfo;
  onPublish?: () => void;
  isPublishing?: boolean;
}

export function TimetablePreviewDialog({
  open,
  onOpenChange,
  timetable,
  signatory,
  onPublish,
  isPublishing,
}: TimetablePreviewDialogProps) {
  const { isApproved } = useAuth();
  const [isRestrictionDialogOpen, setIsRestrictionDialogOpen] = useState(false);

  if (!timetable) return null;

  const handleDownloadPdf = async () => {
    if (!isApproved) {
      setIsRestrictionDialogOpen(true);
      return;
    }
    await generateExaminationTimetablePdf({
      timetable,
      signatory,
    });
  };

  const classes = timetable.classes && timetable.classes.length > 0
    ? timetable.classes
    : [{ id: 'class-1', name: 'Class 1' }];

  const normalizedRows = normalizeTimetableRows(timetable.rows || []);

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl bg-slate-100 dark:bg-slate-950 p-0 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white overflow-hidden shadow-2xl">
        <DialogHeader className="p-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 rounded-lg">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="font-headline text-base font-bold text-slate-900 dark:text-white">
                Official Examination Timetable Preview
              </DialogTitle>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                A4 Landscape Print Layout • One-page auto-scaled preview
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 pr-6">
            {timetable.isPublished && (
              <span className="flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-1 rounded-md">
                <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Published
              </span>
            )}
            {timetable.isLocked && (
              <span className="flex items-center gap-1 text-xs font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-1 rounded-md">
                <Lock className="w-3.5 h-3.5" />
                Locked
              </span>
            )}
            {onPublish && (
              <Button
                onClick={onPublish}
                disabled={isPublishing}
                variant="outline"
                className="text-xs h-8 px-3.5 gap-1.5 font-bold border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
              >
                {isPublishing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                )}
                <span>{timetable.isPublished ? "Update on Student Portal" : "Publish on Student Portal"}</span>
              </Button>
            )}
            <Button
              onClick={handleDownloadPdf}
              className="bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white font-bold text-xs h-8 px-4 gap-1.5 shadow-sm"
            >
              <Download className="w-3.5 h-3.5" />
              Download PDF
            </Button>
          </div>
        </DialogHeader>

        {/* Realistic A4 Landscape Sheet Preview */}
        <div className="p-6 overflow-x-auto max-h-[78vh]">
          <div className="bg-white mx-auto shadow-lg border border-slate-300 rounded-sm p-10 min-w-[840px] text-slate-800 flex flex-col justify-between" style={{ minHeight: '520px' }}>
            {/* Header Block */}
            <div className="text-center space-y-2 pb-4 border-b-2 border-slate-800">
              <h1 className="font-headline text-2xl font-black uppercase tracking-wide text-[#1E2A5E]">
                {timetable.institutionName || 'NAME OF THE INSTITUTION'}
              </h1>
              <h2 className="font-bold text-base text-slate-700">
                {timetable.examinationName || 'NAME OF THE EXAMINATION'}
              </h2>
              <div className="inline-block mt-1">
                <span className="bg-slate-100 text-[#1E2A5E] border border-slate-300 font-black text-sm px-3.5 py-1 rounded tracking-wider uppercase font-headline">
                  TIMETABLE
                </span>
              </div>
            </div>

            {/* Timetable Column Header + Distinct Date-Grouped Rounded Boxes */}
            <div className="my-5 space-y-2.5">
              {/* Column Header Bar */}
              <div className="overflow-hidden rounded-lg border border-[#18234D] shadow-2xs">
                <table className="w-full table-fixed text-center text-xs border-collapse">
                  <colgroup>
                    <col className="w-12" />
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-24" />
                    {classes.map((c) => (
                      <React.Fragment key={`col-head-${c.id}`}>
                        <col className="w-24" />
                        <col className="w-24" />
                      </React.Fragment>
                    ))}
                    <col />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#1E2A5E] text-white font-bold uppercase text-xs">
                      <th rowSpan={2} className="border-r border-slate-400/40 p-2.5">Sl. No.</th>
                      <th rowSpan={2} className="border-r border-slate-400/40 p-2.5">Date</th>
                      <th rowSpan={2} className="border-r border-slate-400/40 p-2.5">Day</th>
                      <th rowSpan={2} className="border-r border-slate-400/40 p-2.5 text-center">Course</th>
                      {classes.map((c) => (
                        <th key={c.id} colSpan={2} className="border-r border-slate-400/40 p-2 text-center bg-[#18234D]">
                          {c.name}
                        </th>
                      ))}
                      <th rowSpan={2} className="p-2.5 text-left px-3.5">Subject</th>
                    </tr>
                    <tr className="bg-[#243370] text-slate-100 font-semibold text-[11px]">
                      {classes.map((c) => (
                        <React.Fragment key={`${c.id}-sub`}>
                          <th className="border-t border-r border-slate-400/30 p-2">Start Time</th>
                          <th className="border-t border-r border-slate-400/30 p-2">End Time</th>
                        </React.Fragment>
                      ))}
                    </tr>
                  </thead>
                </table>
              </div>

              {/* Each Exam Date Enclosed in Its Own Rounded Box */}
              {normalizedRows.length > 0 ? (
                normalizedRows.map((row, dateIdx) => {
                  const slots = row.slots && row.slots.length > 0
                    ? row.slots
                    : [{ id: `${row.id}-s1`, course: row.course, subjects: row.subjects || [], timings: row.timings || {} }];
                  const slotCount = slots.length;

                  return (
                    <div
                      key={row.id}
                      className="rounded-lg border-[1.5px] border-slate-400/80 bg-white overflow-hidden shadow-2xs break-inside-avoid"
                    >
                      <table className="w-full table-fixed text-center text-[13px] border-collapse">
                        <colgroup>
                          <col className="w-12" />
                          <col className="w-28" />
                          <col className="w-28" />
                          <col className="w-24" />
                          {classes.map((c) => (
                            <React.Fragment key={`col-body-${row.id}-${c.id}`}>
                              <col className="w-24" />
                              <col className="w-24" />
                            </React.Fragment>
                          ))}
                          <col />
                        </colgroup>
                        <tbody className="divide-y divide-slate-200 font-medium">
                          {slots.map((slot, sIdx) => {
                            const isFirstSlot = sIdx === 0;
                            const hasSubjects = Boolean(slot.subjects && slot.subjects.length > 0);

                            return (
                              <tr key={`${row.id}-${slot.id || sIdx}`} className="bg-white">
                                {isFirstSlot && (
                                  <>
                                    <td
                                      rowSpan={slotCount}
                                      className="border-r border-slate-200 p-2.5 text-slate-600 font-mono text-xs font-bold align-middle text-center"
                                    >
                                      {dateIdx + 1}
                                    </td>
                                    <td
                                      rowSpan={slotCount}
                                      className="border-r border-slate-200 p-2.5 font-extrabold text-slate-900 font-mono text-sm align-middle text-center"
                                    >
                                      {row.displayDate || formatDateToDDMMYYYY(row.date) || '—'}
                                    </td>
                                    <td
                                      rowSpan={slotCount}
                                      className="border-r border-slate-200 p-2.5 text-slate-800 font-semibold text-[13px] align-middle text-center"
                                    >
                                      {row.day || '—'}
                                    </td>
                                  </>
                                )}
                                <td className="border-r border-slate-200 p-2.5 text-center font-bold text-slate-900 text-[13px]">
                                  {slot.course || '—'}
                                </td>
                                {classes.map((c) => {
                                  const timing = slot.timings ? slot.timings[c.id] : undefined;
                                  const startVal = (!hasSubjects || !timing?.startTime || timing.startTime === '-' || timing.startTime === '—') ? '-' : timing.startTime;
                                  const endVal = (!hasSubjects || !timing?.endTime || timing.endTime === '-' || timing.endTime === '—') ? '-' : timing.endTime;
                                  return (
                                    <React.Fragment key={`${row.id}-${slot.id || sIdx}-${c.id}`}>
                                      <td className="border-r border-slate-200 p-2.5 font-mono text-[13px] font-semibold text-slate-800">
                                        {startVal}
                                      </td>
                                      <td className="border-r border-slate-200 p-2.5 font-mono text-[13px] font-semibold text-slate-800">
                                        {endVal}
                                      </td>
                                    </React.Fragment>
                                  );
                                })}
                                <td className="p-2.5 text-left font-bold text-slate-900 text-sm px-3.5 leading-snug">
                                  {slot.subjects && slot.subjects.length > 0 ? slot.subjects.map((s) => formatSubjectWithCode(s)).join(' / ') : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-lg border border-slate-300 bg-white p-6 text-center text-slate-400 italic text-sm">
                  No examination dates added yet. Click &ldquo;+ Add Examination&rdquo; to add rows.
                </div>
              )}
            </div>

            {/* Signatory Footer Section (Reserved Bottom Area) */}
            <div className="pt-8 flex justify-end items-end">
              <div className="text-right space-y-1">
                <div className="font-headline font-bold text-sm text-slate-900">
                  {signatory?.name && signatory.name.trim().length > 0
                    ? signatory.name.trim()
                    : 'Authorised Signatory'}
                </div>
                <div className="text-xs text-slate-700 font-semibold">
                  {signatory?.designation
                    ? `[${signatory.designation.trim()}]`
                    : '[Principal / Controller of Examinations]'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>

    <ApprovalRestrictionDialog
      open={isRestrictionDialogOpen}
      onOpenChange={setIsRestrictionDialogOpen}
      featureName="Timetable PDF Preview Download"
    />
    </>
  );
}
