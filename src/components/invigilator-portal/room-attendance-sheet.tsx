"use client";

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  InvigilatorDuty,
  StudentAttendanceRecord,
  AttendanceStatus,
  RoomAttendanceSubmission,
} from '@/lib/invigilator-portal-types';
import { useInvigilatorPortal } from '@/lib/invigilator-portal-context';
import {
  getRoomStudentsForDuty,
  saveAttendanceDraft,
  getAttendanceDraft,
  submitRoomAttendance,
  getAttendanceSubmission,
  requestAttendanceCorrection,
} from '@/lib/invigilator-portal-service';
import { isRoomPublished, fetchRoomPublishMapFromCloud } from '@/lib/room-attendance-publishing-service';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Lock,
  Clock,
  ArrowLeft,
  Users,
  DoorOpen,
  Calendar,
  Save,
  Check,
  RotateCcw,
  Sparkles,
  Info,
  HelpCircle,
  MessageSquare,
  FileCheck2,
} from 'lucide-react';

interface RoomAttendanceSheetProps {
  duty: InvigilatorDuty;
  onBack?: () => void;
  isViewOnly?: boolean;
}

export function RoomAttendanceSheet({
  duty,
  onBack,
  isViewOnly = false,
}: RoomAttendanceSheetProps) {
  const { session, refreshDuties } = useInvigilatorPortal();
  const { toast } = useToast();

  const [students, setStudents] = useState<StudentAttendanceRecord[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatus>>({});
  const [submission, setSubmission] = useState<RoomAttendanceSubmission | null>(null);
  const [publishVersion, setPublishVersion] = useState<number>(0);

  const isPublishedByAdmin = useMemo(
    () =>
      Boolean(submission) ||
      isRoomPublished(duty.roomNo, duty.examinationId, session?.institutionId),
    [submission, duty.roomNo, duty.examinationId, session?.institutionId, publishVersion]
  );

  // Instant real-time sync listener for admin Publish / Unpublish & tab focus
  useEffect(() => {
    const instId = session?.institutionId;
    if (!instId) return;

    const triggerLivePublishCheck = async () => {
      try {
        await fetchRoomPublishMapFromCloud(instId);
        setPublishVersion((v) => v + 1);
      } catch (_) {}
    };

    const handlePublishEvent = () => {
      setPublishVersion((v) => v + 1);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        triggerLivePublishCheck();
        refreshDuties();
      }
    };

    // Initial fresh cloud check on tab open
    triggerLivePublishCheck();

    window.addEventListener('dutyflow:room-publishing-changed', handlePublishEvent);
    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    const channel = supabase
      .channel(`room_att_live_${instId}_${duty.roomNo}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'saved_allotments',
          filter: `id=eq.dutyflow_attendance_${instId}`,
        },
        () => {
          triggerLivePublishCheck();
          refreshDuties();
        }
      )
      .subscribe();

    return () => {
      window.removeEventListener('dutyflow:room-publishing-changed', handlePublishEvent);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
      supabase.removeChannel(channel);
    };
  }, [session?.institutionId, duty.roomNo, refreshDuties]);

  // Modal states
  const [isConfirmSubmitOpen, setIsConfirmSubmitOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmittedPopupOpen, setIsSubmittedPopupOpen] = useState(false);
  const [isCorrectionModalOpen, setIsCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [hasDraftSaved, setHasDraftSaved] = useState(false);

  // Initialize room roster & saved submissions
  useEffect(() => {
    // 1. Check if already submitted
    const existingSub = getAttendanceSubmission(duty.dutyId);
    if (existingSub) {
      setSubmission(existingSub);
      setStudents(existingSub.records);
      const map: Record<string, AttendanceStatus> = {};
      existingSub.records.forEach((r: StudentAttendanceRecord) => {
        map[r.registerNumber] = r.status;
      });
      setAttendanceMap(map);
      return;
    }

    // 2. Load fresh students for this duty strictly scoped to this institution
    const rawStudents = getRoomStudentsForDuty(duty, session?.institutionId);
    setStudents(rawStudents);

    // 3. Load in-progress draft if available
    const draft = getAttendanceDraft(duty.dutyId);
    if (draft) {
      setAttendanceMap(draft);
      setHasDraftSaved(true);
    } else {
      // Default: Not Marked for all
      const initialMap: Record<string, AttendanceStatus> = {};
      rawStudents.forEach((s) => {
        initialMap[s.registerNumber] = 'Not Marked';
      });
      setAttendanceMap(initialMap);
    }
  }, [duty, session?.institutionId, publishVersion]);

  // Handle Mark Attendance
  const handleMarkStatus = useCallback(
    (registerNumber: string, status: AttendanceStatus) => {
      if (submission?.isLocked || isViewOnly) return;

      setAttendanceMap((prev) => {
        const next = { ...prev, [registerNumber]: status };
        saveAttendanceDraft(duty.dutyId, next);
        setHasDraftSaved(true);
        return next;
      });
    },
    [duty.dutyId, submission?.isLocked, isViewOnly]
  );

  // Fast Bulk mark (e.g. mark all un-marked as present)
  const handleQuickMarkAllRemainingPresent = () => {
    if (submission?.isLocked || isViewOnly) return;
    setAttendanceMap((prev) => {
      const next = { ...prev };
      students.forEach((s) => {
        if (!next[s.registerNumber] || next[s.registerNumber] === 'Not Marked') {
          next[s.registerNumber] = 'Present';
        }
      });
      saveAttendanceDraft(duty.dutyId, next);
      setHasDraftSaved(true);
      return next;
    });
    toast({
      title: 'Batch Action Applied',
      description: 'All unmarked candidates set to Present. You can still adjust individual students.',
    });
  };

  // Live Summary calculation
  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let notMarked = 0;

    students.forEach((s) => {
      const st = attendanceMap[s.registerNumber] || 'Not Marked';
      if (st === 'Present') present++;
      else if (st === 'Absent') absent++;
      else notMarked++;
    });

    return {
      total: students.length,
      present,
      absent,
      notMarked,
      isComplete: notMarked === 0 && students.length > 0,
    };
  }, [students, attendanceMap]);

  const absentStudentsList = useMemo(
    () =>
      students.filter(
        (s) => (attendanceMap[s.registerNumber] || 'Not Marked') === 'Absent'
      ),
    [students, attendanceMap]
  );

  // Full student list (search bar removed per requirement)
  const filteredStudents = students;

  // Handle Submit Attendance
  const handleConfirmSubmit = async () => {
    if (!session) return;
    setIsSubmitting(true);
    try {
      const res = await submitRoomAttendance(duty, session, attendanceMap, students);
      if (res.success && res.submission) {
        setSubmission(res.submission);
        setIsConfirmSubmitOpen(false);
        setIsSubmittedPopupOpen(true);
        refreshDuties();
      } else {
        toast({
          variant: 'destructive',
          title: 'Submission Blocked',
          description: res.error || 'Please ensure all students are marked before submitting.',
        });
      }
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error Submitting Attendance',
        description: err.message || 'Could not record attendance.',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Request Correction
  const handleRequestCorrection = () => {
    if (!correctionReason.trim()) {
      toast({
        variant: 'destructive',
        title: 'Reason Required',
        description: 'Please explain what needs correction for audit records.',
      });
      return;
    }
    const res = requestAttendanceCorrection(duty.dutyId, correctionReason.trim());
    if (res.success) {
      setIsCorrectionModalOpen(false);
      refreshDuties();
      toast({
        title: 'Correction Request Dispatched',
        description: 'The college examination cell administrator has been notified.',
      });
      if (submission) {
        setSubmission({
          ...submission,
          correctionRequested: true,
          correctionReason: correctionReason.trim(),
        });
      }
    }
  };

  const isLocked = Boolean(submission?.isLocked || isViewOnly);

  return (
    <div className="space-y-3 pb-20 w-full max-w-full overflow-x-hidden">
      {/* Navigation Back Button */}
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Allocated Duties
        </button>
      )}

      {/* Reorganized Compact Room Header Card (No Exam Title, Mobile-First) */}
      <div className="bg-gradient-to-br from-[#151241] via-[#1E2A5E] to-[#1E3A8A] text-white rounded-2xl p-4 shadow-md border border-white/10 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] bg-indigo-500/30 text-indigo-200 border border-indigo-400/30 font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">
            {duty.sessionPeriod} Session
          </span>
          <span className="text-[10.5px] bg-white/15 text-blue-50 border border-white/20 font-semibold px-2 py-0.5 rounded-full">
            {duty.formattedDate}
          </span>
        </div>

        <div className="space-y-0.5">
          <span className="text-[10px] uppercase tracking-wider text-indigo-200/80 font-bold block">
            Subject(s)
          </span>
          <h1 className="font-headline font-black text-lg text-white leading-snug break-words">
            {duty.subjectName}{duty.subjectCode ? ` (${duty.subjectCode})` : ''}
          </h1>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2.5 border-t border-white/15">
          <div className="bg-white/10 rounded-lg px-2 py-1.5">
            <span className="text-[9px] text-indigo-200/80 uppercase tracking-wider font-bold block">
              Room No.
            </span>
            <span className="font-black text-sm text-white flex items-center gap-1 mt-0.5">
              <DoorOpen className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
              {duty.roomNo}
            </span>
          </div>

          <div className="bg-white/10 rounded-lg px-2 py-1.5">
            <span className="text-[9px] text-indigo-200/80 uppercase tracking-wider font-bold block">
              Timing
            </span>
            <span className="font-bold text-[10.5px] text-white leading-tight block mt-0.5">
              {duty.sessionTime}
            </span>
          </div>

          <div className="bg-white/10 rounded-lg px-2 py-1.5">
            <span className="text-[9px] text-indigo-200/80 uppercase tracking-wider font-bold block">
              Strength
            </span>
            <span className="font-black text-sm text-emerald-300 block mt-0.5">
              {isPublishedByAdmin ? summary.total : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Live Admin Publish Status Gate */}
      {!isPublishedByAdmin ? (
        <div className="p-6 rounded-2xl bg-white dark:bg-[#141414] border-[1.5px] border-amber-300/80 dark:border-amber-600/60 text-center space-y-2.5 shadow-2xs">
          <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Lock className="w-5 h-5" />
          </div>
          <h2 className="font-headline font-black text-sm text-slate-900 dark:text-white">
            Room Attendance Not Published
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Attendance for this room has not been published by the admin yet. Once enabled, the room strength and student attendance list will appear here automatically.
          </p>
        </div>
      ) : (
        <>

      {/* Submission Status Lock Banner (Requirement 11) */}
      {isLocked && submission && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 shadow-xs animate-in fade-in">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <div className="font-headline font-black text-emerald-950 text-base flex items-center gap-2">
                  Attendance Submitted ✓
                  <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-400 font-bold text-[10px]">
                    Locked
                  </Badge>
                </div>
                <div className="text-xs text-emerald-800 mt-0.5 font-medium">
                  Submitted by: <strong>{submission.invigilatorName}</strong> • Submitted at: <strong>{submission.submittedAt}</strong>
                </div>
              </div>
            </div>

            <div>
              {submission.correctionRequested ? (
                <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-xs px-3 py-1 font-bold">
                  Correction Requested
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsCorrectionModalOpen(true)}
                  className="border-emerald-300 text-emerald-900 hover:bg-emerald-100 text-xs font-bold h-8"
                >
                  <MessageSquare className="w-3.5 h-3.5 mr-1" />
                  Request Correction
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sticky / Top Live Attendance Summary Bar (Requirement 9) */}
      <div className="sticky top-16 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-md transition-all">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span className="font-headline font-black text-sm text-slate-800 dark:text-white">
              Attendance Summary:
            </span>
          </div>

          {/* Metric Badges */}
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Total
              </div>
              <div className="text-base sm:text-lg font-black text-slate-800 dark:text-white">
                {summary.total}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60">
              <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">
                Present
              </div>
              <div className="text-base sm:text-lg font-black text-emerald-700 dark:text-emerald-300">
                {summary.present}
              </div>
            </div>
            <div className="p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60">
              <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">
                Absent
              </div>
              <div className="text-base sm:text-lg font-black text-rose-700 dark:text-rose-300">
                {summary.absent}
              </div>
            </div>
            <div
              className={`p-2 rounded-xl border ${
                summary.notMarked > 0
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500'
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider">
                Unmarked
              </div>
              <div className="text-base sm:text-lg font-black">
                {summary.notMarked}
              </div>
            </div>
          </div>
        </div>

        {/* Unmarked Warning Alert (Requirement 9) */}
        {!isLocked && summary.notMarked > 0 && (
          <div className="mt-3 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold flex items-center justify-between gap-2 animate-in fade-in">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                ⚠️ {summary.notMarked} student{summary.notMarked > 1 ? 's have' : ' has'} not been marked.
              </span>
            </div>
            <button
              type="button"
              onClick={handleQuickMarkAllRemainingPresent}
              className="text-[11px] font-bold text-indigo-700 dark:text-indigo-400 hover:text-indigo-900 dark:hover:text-indigo-300 underline whitespace-nowrap"
            >
              Mark Rest Present
            </button>
          </div>
        )}

        {/* Offline Local Draft Confirmation Note */}
        {!isLocked && hasDraftSaved && (
          <div className="mt-2 text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
            <Save className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
            <span>Selections auto-saved locally on device (offline safe).</span>
          </div>
        )}
      </div>

      {/* Student Attendance List (Strict Mobile Fit, Subject-wise then Roll No. Ascending) */}
      <div className="space-y-2 w-full max-w-full overflow-x-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-6 text-center bg-white dark:bg-[#141414] rounded-2xl border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
            <Users className="w-7 h-7 mx-auto text-slate-400 dark:text-slate-600 mb-2" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">No students allocated to this room yet.</p>
          </div>
        ) : (
          filteredStudents.map((student, idx) => {
            const currentStatus = attendanceMap[student.registerNumber] || 'Not Marked';
            const isPresent = currentStatus === 'Present';
            const isAbsent = currentStatus === 'Absent';
            const prevSubject = idx > 0 ? (filteredStudents[idx - 1].subject || '').trim() : null;
            const curSubject = (student.subject || duty.subjectName || '').trim();
            const showSubjectHeader = curSubject && (prevSubject === null || prevSubject.toLowerCase() !== curSubject.toLowerCase());

            return (
              <React.Fragment key={student.registerNumber}>
                {showSubjectHeader && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 break-words">
                    {curSubject}
                  </div>
                )}

                <div
                  className={`w-full max-w-full p-2.5 rounded-xl border transition-all overflow-hidden ${
                    isPresent
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                      : isAbsent
                      ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                      : 'bg-white dark:bg-[#141414] border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full min-w-0">
                    {/* Left: Register No + Name + Bench (wraps cleanly, zero overflow) */}
                    <div className="flex-1 min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        <span className="font-mono font-black text-[11px] text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 shrink-0">
                          {student.registerNumber}
                        </span>
                        {student.section && (
                          <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                            {student.section}
                          </span>
                        )}
                        {student.benchNumber && (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                            {student.benchNumber}
                          </span>
                        )}
                      </div>
                      <p className="font-headline font-bold text-[12.5px] text-slate-900 dark:text-slate-100 leading-snug break-words">
                        {student.studentName}
                      </p>
                    </div>

                    {/* Right: Compact Thumb-Friendly Present / Absent Toggles */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleMarkStatus(student.registerNumber, 'Present')}
                        aria-label={`Mark ${student.studentName} Present`}
                        className={`h-9 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                          isPresent
                            ? 'bg-emerald-600 text-white shadow-sm ring-1 ring-emerald-500'
                            : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-400'
                        } ${isLocked ? 'cursor-not-allowed opacity-90' : ''}`}
                      >
                        <Check className={`w-3.5 h-3.5 shrink-0 ${isPresent ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'}`} />
                        <span>P</span>
                      </button>

                      <button
                        type="button"
                        disabled={isLocked}
                        onClick={() => handleMarkStatus(student.registerNumber, 'Absent')}
                        aria-label={`Mark ${student.studentName} Absent`}
                        className={`h-9 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer ${
                          isAbsent
                            ? 'bg-rose-600 text-white shadow-sm ring-1 ring-rose-500'
                            : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-400'
                        } ${isLocked ? 'cursor-not-allowed opacity-90' : ''}`}
                      >
                        <XCircle className={`w-3.5 h-3.5 shrink-0 ${isAbsent ? 'text-white' : 'text-rose-600 dark:text-rose-400'}`} />
                        <span>A</span>
                      </button>
                    </div>
                  </div>
                </div>
              </React.Fragment>
            );
          })
        )}
      </div>

      {/* Submit Attendance Button Bar */}
      {!isLocked && (
        <div className="pt-3 w-full">
          <Button
            type="button"
            disabled={!summary.isComplete || isSubmitting}
            onClick={() => setIsConfirmSubmitOpen(true)}
            className={`w-full h-11 text-xs font-extrabold tracking-wide rounded-xl shadow-md transition-all cursor-pointer ${
              summary.isComplete
                ? 'bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
            }`}
          >
            <FileCheck2 className="w-4 h-4 mr-1.5 shrink-0" />
            <span className="truncate">
              {isSubmitting
                ? 'Submitting Attendance...'
                : summary.isComplete
                ? 'Submit Attendance'
                : `Mark All Candidates (${summary.notMarked} Remaining)`}
            </span>
          </Button>
        </div>
      )}
        </>
      )}

      {/* Success Confirmation Pop-up ("Your attendance is submitted. Thank you.") */}
      <Dialog open={isSubmittedPopupOpen} onOpenChange={setIsSubmittedPopupOpen}>
        <DialogContent className="w-[calc(100vw-32px)] max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl p-6 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <DialogHeader className="space-y-1.5 pt-2">
            <DialogTitle className="font-headline font-black text-base text-center text-slate-900 dark:text-white">
              Attendance Submitted
            </DialogTitle>
            <DialogDescription className="text-center text-sm font-medium text-slate-700 dark:text-slate-200">
              Your attendance is submitted. Thank you.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3">
            <Button
              type="button"
              onClick={() => setIsSubmittedPopupOpen(false)}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation & Absent Students Review Modal */}
      <Dialog open={isConfirmSubmitOpen} onOpenChange={setIsConfirmSubmitOpen}>
        <DialogContent className="w-[95vw] sm:max-w-lg max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <div className="w-11 h-11 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-400 flex items-center justify-center mx-auto mb-1">
              <DoorOpen className="w-5 h-5" />
            </div>
            <DialogTitle className="text-lg sm:text-xl font-headline font-bold text-center text-slate-800 dark:text-white">
              Review Absent Students &amp; Submit
            </DialogTitle>
            <DialogDescription className="text-center text-slate-500 dark:text-slate-400 text-xs">
              <strong>Room {duty.roomNo}</strong> ({duty.subjectName})
            </DialogDescription>
          </DialogHeader>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-center gap-4 text-xs font-semibold">
              <span className="text-slate-600 dark:text-slate-400">{summary.total} Total</span>
              <span>•</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-bold">{summary.present} Present</span>
              <span>•</span>
              <span className="text-rose-700 dark:text-rose-400 font-bold">{summary.absent} Absent</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[110px]">
            {absentStudentsList.length === 0 ? (
              <div className="py-6 px-4 text-center rounded-xl border border-dashed border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-1">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  No students marked absent
                </div>
                <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
                  All {summary.total} student(s) are marked Present. Press Submit to finalize.
                </p>
              </div>
            ) : (
              <>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  Absent Students ({absentStudentsList.length}) — Tap to mark Present
                </div>
                {absentStudentsList.map((st) => (
                  <div
                    key={st.registerNumber}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          {st.registerNumber}
                        </span>
                        <span className="font-bold text-xs text-slate-900 dark:text-white truncate">
                          {st.studentName}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        {st.section ? `Sec: ${st.section} • ` : ''}
                        Bench {st.benchNumber} ({st.position})
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleMarkStatus(st.registerNumber, 'Present')}
                      className="h-8 px-3 text-xs font-bold border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 gap-1.5 shrink-0 w-full sm:w-auto touch-manipulation cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Mark Present
                    </Button>
                  </div>
                ))}
              </>
            )}
          </div>

          <DialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setIsConfirmSubmitOpen(false)}
              className="flex-1 h-10 rounded-xl font-bold text-xs border-slate-200 dark:border-slate-700"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={handleConfirmSubmit}
              className="flex-1 h-10 rounded-xl bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white font-bold text-xs shadow-xs touch-manipulation"
            >
              {isSubmitting ? 'Submitting...' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Request Correction Modal (Requirement 11) */}
      <Dialog open={isCorrectionModalOpen} onOpenChange={setIsCorrectionModalOpen}>
        <DialogContent className="max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-headline font-bold text-slate-800 dark:text-white">
              Request Attendance Correction
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Provide details on what needs modification for Room {duty.roomNo}.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <textarea
              rows={4}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="e.g. Student 103 arrived late and should be marked Present instead of Absent..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-3 text-xs text-slate-800 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <DialogFooter className="flex sm:flex-row gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCorrectionModalOpen(false)}
              className="flex-1 font-bold text-xs h-9 rounded-xl border-slate-200 dark:border-slate-700"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleRequestCorrection}
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs h-9 rounded-xl"
            >
              Send Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
