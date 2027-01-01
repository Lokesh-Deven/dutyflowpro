"use client";

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import { useAllotment } from '@/lib/allotment-context';
import { isRoomPublished } from '@/lib/room-attendance-publishing-service';
import {
  saveAttendanceSubmission,
  getAllAttendanceSubmissions,
} from '@/lib/invigilator-portal-service';
import { RoomAttendanceSubmission, StudentAttendanceRecord } from '@/lib/invigilator-portal-types';
import {
  buildAttendanceExamGroups,
  pickDefaultActiveSession,
  buildSessionRoomRows,
  AttendanceExamGroup,
  AttendanceSessionItem,
} from '@/lib/room-attendance-sync';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Smartphone,
  DoorOpen,
  Lock,
  CheckCircle2,
  XCircle,
  Save,
  ArrowLeft,
  CheckCheck,
  Clock,
  Calendar,
  AlertTriangle,
  BookOpen,
  ArrowRight,
  UserX,
  UserCheck,
  RefreshCw,
} from 'lucide-react';

interface CandidateAttendance {
  rollNo: string;
  name: string;
  section: string;
  subject: string;
  benchLabel: string;
  benchSide: 'LEFT' | 'MIDDLE' | 'RIGHT';
  benchNumber: number;
  position: 'Side A' | 'Center' | 'Side B';
  status: 'Present' | 'Absent';
}

export default function AdminAttendancePage() {
  const { user, profile } = useAuth();
  const { allocations } = useStudentSeating();
  const { activeAllotment, savedAllotments, invigilators } = useAllotment();
  const { toast } = useToast();

  const [selectedExamName, setSelectedExamName] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [activeRoomNo, setActiveRoomNo] = useState<string | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<Record<string, CandidateAttendance>>({});
  const [publishVersion, setPublishVersion] = useState(0);

  // Replacement invigilator per room (keyed by `${sessionId}__${roomNo}`)
  const [replacedInvigilators, setReplacedInvigilators] = useState<
    Record<string, { id: string; name: string }>
  >({});
  const [replaceModalRoomNo, setReplaceModalRoomNo] = useState<string | null>(null);
  const [selectedReplacementId, setSelectedReplacementId] = useState<string>('');

  // Attendance submitted confirmation popup
  const [submitModal, setSubmitModal] = useState<{
    open: boolean;
    success: boolean;
    title: string;
    message: string;
  }>({ open: false, success: true, title: '', message: '' });

  // Deduplicated pool of available invigilators from active roster, saved allotments, and profile directory
  const availableInvigilators = useMemo(() => {
    const map = new Map<string, { id: string; name: string }>();
    const addInv = (id?: string, name?: string) => {
      const cleanName = String(name || '').trim();
      if (!cleanName) return;
      const key = cleanName.toLowerCase();
      if (!map.has(key)) {
        map.set(key, { id: String(id || cleanName), name: cleanName });
      }
    };

    for (const inv of invigilators || []) addInv(inv?.id, inv?.name);
    for (const inv of activeAllotment?.invigilators || []) addInv(inv?.id, inv?.name);
    for (const allot of savedAllotments || []) {
      for (const inv of allot?.invigilators || []) addInv(inv?.id, inv?.name);
    }
    const dir = (profile as any)?.invigilator_directory;
    if (Array.isArray(dir)) {
      for (const inv of dir) addInv(inv?.id, inv?.name);
    }

    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [invigilators, activeAllotment, savedAllotments, profile]);

  const getRoomReplaceKey = (roomNo: string) => `${selectedSession?.id || 'session'}__${roomNo}`;

  // Build exam groups & chronologically ordered sessions from Seating Allocations + Room Allocations
  const examGroups: AttendanceExamGroup[] = useMemo(() => {
    return buildAttendanceExamGroups(allocations, activeAllotment, savedAllotments);
  }, [allocations, activeAllotment, savedAllotments]);

  // Resolve currently selected examination group
  const selectedExamGroup: AttendanceExamGroup | null = useMemo(() => {
    if (examGroups.length === 0) return null;
    if (selectedExamName) {
      const found = examGroups.find((g) => g.examName === selectedExamName);
      if (found) return found;
    }
    return examGroups[0];
  }, [examGroups, selectedExamName]);

  // Sessions belonging to the selected examination (ordered chronologically by date, timings, session)
  const availableSessions: AttendanceSessionItem[] = useMemo(() => {
    return selectedExamGroup?.sessions || [];
  }, [selectedExamGroup]);

  // Annotate each chronological session with an overall serial number (1., 2., ...) and per-day S1/S2/S3 tag
  const annotatedSessions = useMemo(() => {
    const countsByDate: Record<string, number> = {};
    return availableSessions.map((sess, idx) => {
      const dateKey = (sess.date || sess.formattedDate || `date-${idx}`).trim().toLowerCase();
      const daySlotNum = (countsByDate[dateKey] || 0) + 1;
      countsByDate[dateKey] = daySlotNum;
      return {
        sess,
        serialNo: idx + 1,
        sessionTag: `S${daySlotNum}`,
      };
    });
  }, [availableSessions]);

  // Resolve currently selected session (defaults to active/today/upcoming session)
  const selectedSession: AttendanceSessionItem | null = useMemo(() => {
    if (availableSessions.length === 0) return null;
    if (selectedSessionId) {
      const found = availableSessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return pickDefaultActiveSession(availableSessions);
  }, [availableSessions, selectedSessionId]);

  // Keep dropdown state aligned
  useEffect(() => {
    if (selectedExamGroup && selectedExamName !== selectedExamGroup.examName) {
      setSelectedExamName(selectedExamGroup.examName);
    }
  }, [selectedExamGroup, selectedExamName]);

  useEffect(() => {
    if (selectedSession && selectedSessionId !== selectedSession.id) {
      setSelectedSessionId(selectedSession.id);
    }
  }, [selectedSession, selectedSessionId]);

  const handleExamChange = (examName: string) => {
    setSelectedExamName(examName);
    const group = examGroups.find((g) => g.examName === examName);
    setSelectedSessionId(group?.sessions[0]?.id || '');
    setActiveRoomNo(null);
  };

  const handleSessionChange = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setActiveRoomNo(null);
  };

  const currentAllocation = selectedSession?.allocation || null;
  const examTitle = selectedSession?.examName || 'Examination';
  const examDate = selectedSession?.formattedDate || selectedSession?.date || '';
  const examTimings = selectedSession?.formattedTimings || '';

  // Listen for publish state & attendance submission changes
  useEffect(() => {
    const handlePublishChange = () => setPublishVersion((v) => v + 1);
    const handleAttendanceUpdated = () => setPublishVersion((v) => v + 1);
    window.addEventListener('dutyflow:room-publishing-changed', handlePublishChange);
    window.addEventListener('dutyflow:attendance-updated', handleAttendanceUpdated);
    return () => {
      window.removeEventListener('dutyflow:room-publishing-changed', handlePublishChange);
      window.removeEventListener('dutyflow:attendance-updated', handleAttendanceUpdated);
    };
  }, []);

  // Map of existing submissions scoped to the selected session
  const existingSubmissions = useMemo(() => {
    const map = new Map<string, RoomAttendanceSubmission>();
    if (!selectedSession) return map;

    const subs = getAllAttendanceSubmissions();
    for (const s of subs) {
      const matchesSessionId =
        s.examinationId &&
        (s.examinationId === selectedSession.id ||
          (selectedSession.examId && s.examinationId === selectedSession.examId));
      const matchesDateAndTime =
        s.date &&
        selectedSession.date &&
        s.date === selectedSession.date &&
        (!s.sessionTime ||
          !selectedSession.formattedTimings ||
          s.sessionTime === selectedSession.formattedTimings);

      if (matchesSessionId || matchesDateAndTime) {
        map.set(String(s.roomNo).trim(), s);
      }
    }
    return map;
  }, [selectedSession, publishVersion]);

  // Prepared rooms with live Seating Allocations + Invigilator Room Allocations + lock status
  const roomCards = useMemo(() => {
    if (!selectedSession || !currentAllocation) return [];
    const baseRows = buildSessionRoomRows(selectedSession);
    const planByRoom = new Map(
      (currentAllocation.roomPlans || []).map((p) => [String(p.roomNo).trim(), p])
    );

    return baseRows.map((row) => {
      const published = isRoomPublished(row.roomNo, selectedSession.id, user?.id);
      const submission = existingSubmissions.get(row.roomNo);
      const plan = planByRoom.get(row.roomNo);
      const replacement = replacedInvigilators[getRoomReplaceKey(row.roomNo)];
      const activeInvigilator = replacement ? replacement.name : row.invigilator;
      const activeInvigilatorId = replacement ? replacement.id : undefined;

      return {
        roomNo: row.roomNo,
        plan,
        totalBenches: row.totalBenches,
        studentCount: row.studentCount,
        capacity: row.capacity,
        subject: row.subject,
        invigilator: activeInvigilator,
        originalInvigilator: row.invigilator,
        activeInvigilatorId,
        isReplaced: Boolean(replacement),
        isInvigilatorAssigned: Boolean(replacement) || row.isInvigilatorAssigned,
        isPublished: published,
        submission,
      };
    });
  }, [selectedSession, currentAllocation, user?.id, existingSubmissions, publishVersion, replacedInvigilators]);

  // Selected room plan
  const activeRoomPlan = useMemo(() => {
    if (!activeRoomNo || !currentAllocation) return null;
    return currentAllocation.roomPlans?.find((r) => String(r.roomNo).trim() === activeRoomNo) || null;
  }, [activeRoomNo, currentAllocation]);

  // Initialize students roster when active room changes
  // ORDER RULE: Sequential vertical order:
  // 1. Left side bench (L1, L2, L3...)
  // 2. Middle side bench (M1, M2, M3...)
  // 3. Right side bench (R1, R2, R3...)
  useEffect(() => {
    if (!activeRoomPlan) return;

    const initialMap: Record<string, CandidateAttendance> = {};
    const existing = existingSubmissions.get(String(activeRoomPlan.roomNo).trim());
    const existingRollStatus: Record<string, 'Present' | 'Absent'> = {};
    if (existing?.records) {
      existing.records.forEach((r) => {
        existingRollStatus[r.registerNumber] = r.status === 'Absent' ? 'Absent' : 'Present';
      });
    }

    const benches = activeRoomPlan.benches || [];

    const leftBenches = benches.filter((b) => b.side === 'LEFT').sort((a, b) => a.benchNumber - b.benchNumber);
    const midBenches = benches.filter((b) => b.side === 'MIDDLE').sort((a, b) => a.benchNumber - b.benchNumber);
    const rightBenches = benches.filter((b) => b.side === 'RIGHT').sort((a, b) => a.benchNumber - b.benchNumber);

    const orderedBenches = [...leftBenches, ...midBenches, ...rightBenches];

    orderedBenches.forEach((bench) => {
      const benchPrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
      const benchLabel = `${benchPrefix}${bench.benchNumber}`;

      bench.seats?.forEach((seat) => {
        if (seat.student && seat.student.rollNo) {
          const roll = seat.student.rollNo;
          const pos = seat.position === 'SIDE_A' ? 'Side A' : seat.position === 'SIDE_B' ? 'Side B' : 'Center';
          initialMap[roll] = {
            rollNo: roll,
            name: seat.student.name || 'Candidate',
            section: seat.student.section || 'A',
            subject: seat.subjectName || 'General',
            benchLabel,
            benchSide: bench.side,
            benchNumber: bench.benchNumber,
            position: pos,
            status: existingRollStatus[roll] || 'Present',
          };
        }
      });
    });

    setAttendanceRecords(initialMap);
  }, [activeRoomPlan, existingSubmissions]);

  // Group candidates by Subject -> Section (natural alphanumeric) -> Register/Roll No. (natural sequential)
  const groupedCandidates = useMemo(() => {
    const natSort = (a: string, b: string) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });

    const subjectMap = new Map<string, Map<string, CandidateAttendance[]>>();
    for (const c of Object.values(attendanceRecords)) {
      const subj = (c.subject || 'General').trim();
      const sec = (c.section || 'A').trim();
      if (!subjectMap.has(subj)) subjectMap.set(subj, new Map());
      const secMap = subjectMap.get(subj)!;
      if (!secMap.has(sec)) secMap.set(sec, []);
      secMap.get(sec)!.push(c);
    }

    return Array.from(subjectMap.entries())
      .sort(([a], [b]) => natSort(a, b))
      .map(([subject, secMap]) => {
        const sections = Array.from(secMap.entries())
          .sort(([a], [b]) => natSort(a, b))
          .map(([section, students]) => ({
            section,
            students: [...students].sort((a, b) => natSort(a.rollNo, b.rollNo)),
          }));
        const totalStudents = sections.reduce((sum, s) => sum + s.students.length, 0);
        return { subject, sections, totalStudents };
      });
  }, [attendanceRecords]);

  // Flat list in the exact same Subject -> Section -> Roll No. order
  const orderedCandidates = useMemo(() => {
    return groupedCandidates.flatMap((g) => g.sections.flatMap((s) => s.students));
  }, [groupedCandidates]);

  // Toggle Present / Absent
  const handleToggle = (rollNo: string) => {
    setAttendanceRecords((prev) => {
      const cur = prev[rollNo];
      if (!cur) return prev;
      return {
        ...prev,
        [rollNo]: {
          ...cur,
          status: cur.status === 'Present' ? 'Absent' : 'Present',
        },
      };
    });
  };

  // Mark all present
  const handleMarkAllPresent = () => {
    setAttendanceRecords((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((roll) => {
        next[roll] = { ...next[roll], status: 'Present' };
      });
      return next;
    });
    toast({
      title: 'Marked All Present',
      description: `All candidates in Room ${activeRoomNo} are marked Present.`,
    });
  };

  // Stats
  const activeStats = useMemo(() => {
    const list = Object.values(attendanceRecords);
    const present = list.filter((s) => s.status === 'Present').length;
    const absent = list.filter((s) => s.status === 'Absent').length;
    return { total: list.length, present, absent };
  }, [attendanceRecords]);

  // Submit attendance from floor walk
  const handleSubmitFloorWalkAttendance = () => {
    if (!activeRoomPlan || !activeRoomNo || !selectedSession) return;
    const students = Object.values(attendanceRecords);
    if (students.length === 0) {
      toast({
        title: 'No Students Allocated',
        description: 'Cannot submit attendance for an empty room.',
        variant: 'destructive',
      });
      return;
    }

    const presentCount = students.filter((s) => s.status === 'Present').length;
    const absentCount = students.filter((s) => s.status === 'Absent').length;

    const activeCard = roomCards.find((r) => r.roomNo === activeRoomNo);
    const replacement = replacedInvigilators[getRoomReplaceKey(activeRoomNo)];
    const effectiveInvigilatorName =
      replacement?.name ||
      (activeCard?.isInvigilatorAssigned && activeCard.invigilator
        ? activeCard.invigilator
        : profile?.signatory_name || 'Admin Floor Walk');
    const effectiveInvigilatorId =
      replacement?.id ||
      activeCard?.activeInvigilatorId ||
      availableInvigilators.find((i) => i.name.toLowerCase() === effectiveInvigilatorName.toLowerCase())?.id ||
      user?.id ||
      'admin-floor-walk';

    const formattedRecords: StudentAttendanceRecord[] = students.map((s) => ({
      registerNumber: s.rollNo,
      studentName: s.name,
      section: s.section,
      benchNumber: s.benchLabel,
      position: s.position === 'Side A' ? 'Left' : s.position === 'Side B' ? 'Right' : 'Center',
      status: s.status,
      subject: s.subject,
      markedAt: new Date().toISOString(),
    }));

    const now = new Date();
    const submission: RoomAttendanceSubmission = {
      id: `sub-admin-${selectedSession.id}-${activeRoomNo}-${Date.now()}`,
      dutyId: `duty-admin-${selectedSession.id}-${activeRoomNo}`,
      examinationId: selectedSession.id,
      examName: examTitle,
      subjectName:
        selectedSession.subjects.join(', ') ||
        activeRoomPlan.benches?.[0]?.seats?.[0]?.subjectName ||
        'Examination Subjects',
      date: selectedSession.date || examDate,
      sessionTime: examTimings,
      roomNo: activeRoomNo,
      invigilatorId: effectiveInvigilatorId,
      invigilatorName: effectiveInvigilatorName,
      totalStudents: students.length,
      presentCount,
      absentCount,
      submittedAt: now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
      submittedTimestamp: now.toISOString(),
      isLocked: true,
      source: 'Admin',
      records: formattedRecords,
    };

    try {
      saveAttendanceSubmission(submission, user?.id);
      setSubmitModal({
        open: true,
        success: true,
        title: 'Attendance Submitted',
        message: 'Attendance Submitted, Thank you',
      });
      setActiveRoomNo(null);
    } catch (err: any) {
      setSubmitModal({
        open: true,
        success: false,
        title: 'Submission Failed',
        message: err?.message || 'Failed to save attendance. Please try again.',
      });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 max-w-5xl mx-auto">

      {/* Roster View or Room Selection Panels */}
      {activeRoomNo && activeRoomPlan ? (
        /* ================= Active Room Mobile Floor Walk Roster ================= */
        <div className="space-y-4 animate-in fade-in-50 duration-200">
          {/* Header Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveRoomNo(null)}
                className="h-9 w-9 p-0 rounded-xl border-slate-200 dark:border-slate-700"
              >
                <ArrowLeft className="w-4 h-4 text-slate-700 dark:text-slate-300" />
              </Button>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-headline text-xl font-black text-slate-800 dark:text-white">
                    Room {activeRoomNo}
                  </h2>
                  <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px]">
                    Admin Floor Walk
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  {orderedCandidates.length} Candidates • {examDate} ({examTimings}) • Invigilator:{' '}
                  <strong className="text-slate-700 dark:text-slate-200">
                    {replacedInvigilators[getRoomReplaceKey(activeRoomNo)]?.name ||
                      roomCards.find((r) => r.roomNo === activeRoomNo)?.invigilator ||
                      'Admin Floor Walk'}
                  </strong>
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleMarkAllPresent}
              className="text-xs h-8 px-2.5 gap-1.5 font-bold text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 shrink-0"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>Mark All Present</span>
            </Button>
          </div>

          {/* Touch-Friendly Student Cards Grouped by Subject → Section → Register / Roll No. */}
          <div className="space-y-4">
            {groupedCandidates.map((group) => (
              <div key={group.subject} className="space-y-2.5">
                {/* Subject Heading */}
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#1E2A5E] text-white shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
                    <h3 className="font-headline font-black text-sm tracking-wide truncate">
                      {group.subject}
                    </h3>
                  </div>
                  <Badge className="bg-white/15 text-white border-white/25 text-[10px] font-bold shrink-0">
                    {group.totalStudents} {group.totalStudents === 1 ? 'Student' : 'Students'}
                  </Badge>
                </div>

                {group.sections.map((secGroup) => (
                  <div key={`${group.subject}__${secGroup.section}`} className="space-y-2">
                    {/* Compact Section Sub-Header when a subject has multiple sections */}
                    {group.sections.length > 1 && (
                      <div className="flex items-center gap-2 px-2 pt-1">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-2.5 py-0.5 rounded-full">
                          Section {secGroup.section}
                        </span>
                        <span className="text-[10.5px] font-semibold text-slate-400 dark:text-slate-500">
                          {secGroup.students.length} {secGroup.students.length === 1 ? 'Student' : 'Students'}
                        </span>
                        <div className="flex-1 h-px bg-slate-200 dark:bg-slate-800" />
                      </div>
                    )}

                    {secGroup.students.map((candidate) => {
                      const isAbsent = candidate.status === 'Absent';

                      return (
                        <div
                          key={candidate.rollNo}
                          onClick={() => handleToggle(candidate.rollNo)}
                          className={cn(
                            "p-3.5 sm:p-4 rounded-2xl border transition-all cursor-pointer select-none flex items-center justify-between gap-3 shadow-2xs active:scale-[0.99]",
                            isAbsent
                              ? "bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 ring-2 ring-rose-300 dark:ring-rose-800 shadow-sm"
                              : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-600"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={cn(
                                "px-2.5 py-1.5 rounded-xl flex flex-col items-center justify-center font-bold font-mono shrink-0 border min-w-[52px]",
                                isAbsent
                                  ? "bg-rose-100 dark:bg-rose-950/80 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800"
                                  : "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800"
                              )}
                            >
                              <span className="text-[8.5px] uppercase font-bold text-slate-500 dark:text-slate-400">
                                Seat
                              </span>
                              <span className="text-xs font-black">{candidate.benchLabel}</span>
                            </div>

                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-black text-sm text-slate-900 dark:text-white">
                                  {candidate.rollNo}
                                </span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold border border-slate-200 dark:border-slate-700 px-1.5 py-0.2 rounded-xs">
                                  Sec {candidate.section}
                                </span>
                                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold border border-slate-200 dark:border-slate-700 px-1.5 py-0.2 rounded-xs">
                                  {candidate.benchLabel} • {candidate.position}
                                </span>
                              </div>
                              <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">
                                {candidate.name}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggle(candidate.rollNo);
                              }}
                              className={cn(
                                "h-10 px-4 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs cursor-pointer",
                                isAbsent
                                  ? "bg-rose-600 text-white hover:bg-rose-700"
                                  : "bg-emerald-600 text-white hover:bg-emerald-700"
                              )}
                            >
                              {isAbsent ? (
                                <>
                                  <XCircle className="w-4 h-4" />
                                  <span>Absent</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>Present</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>

          {/* Sticky Floor-Walk Bottom Action Bar */}
          <div className="fixed bottom-4 left-4 right-4 max-w-xl mx-auto z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-300 dark:border-slate-700 rounded-2xl p-3.5 shadow-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="text-slate-700 dark:text-slate-300">Room {activeRoomNo}:</span>
              <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                {activeStats.present} Present
              </span>
              <span className="text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded-full">
                {activeStats.absent} Absent
              </span>
            </div>

            <Button
              type="button"
              onClick={handleSubmitFloorWalkAttendance}
              className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-sm cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Submit Attendance</span>
            </Button>
          </div>
        </div>
      ) : (
        /* ================= Examination Room Selection Panels ================= */
        <div className="space-y-6">
          {/* Header Description + Cascading Examination & Session Dropdowns */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl shrink-0">
                  <Smartphone className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
                </div>
                <div>
                  <h1 className="font-headline text-2xl font-black tracking-tight text-slate-800 dark:text-white">
                    Invigilator-Admin
                  </h1>
                </div>
              </div>

              {selectedSession && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-semibold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-3 py-1.5 rounded-xl shrink-0">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>{selectedSession.formattedDate}</span>
                  <span className="text-slate-300 dark:text-slate-600">|</span>
                  <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>{selectedSession.formattedTimings}</span>
                </div>
              )}
            </div>

            {examGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-6 text-center space-y-3">
                <div className="mx-auto w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                  <DoorOpen className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                    No Seating Allocations Found
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Generate seating allocations for an examination first so room cards, bench counts, subjects, and assigned invigilators populate automatically.
                  </p>
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button asChild size="sm" className="text-xs h-8 bg-[#1E2A5E] hover:bg-[#151D42] text-white">
                    <Link href="/dashboard/student-seating/seating-allocation">
                      Go to Seating Allocation
                      <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm" className="text-xs h-8">
                    <Link href="/dashboard/room-allocations">
                      Go to Room Allocations
                    </Link>
                  </Button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
                {/* Dropdown 1: Select Examination (Sky/Cyan #0284C7 Accent) */}
                <div className="space-y-1.5 rounded-xl p-3 bg-sky-50/50 dark:bg-sky-950/20 border border-[#0284C7]/35 dark:border-sky-700/60">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#0284C7] dark:text-sky-400 flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400" />
                    <span>1. Select Examination</span>
                  </label>
                  <Select
                    value={selectedExamGroup?.examName || ''}
                    onValueChange={handleExamChange}
                  >
                    <SelectTrigger className="h-10 text-xs font-semibold bg-white dark:bg-slate-900 border-2 border-[#0284C7]/60 dark:border-sky-600/70 text-slate-900 dark:text-white focus:ring-[#0284C7]/30">
                      <SelectValue placeholder="Choose an examination..." />
                    </SelectTrigger>
                    <SelectContent>
                      {examGroups.map((group) => (
                        <SelectItem key={group.examName} value={group.examName} className="text-xs">
                          <div className="flex items-center justify-between gap-3 w-full">
                            <span className="font-semibold">{group.examName}</span>
                            <span className="text-[10px] text-slate-400 font-medium">
                              ({group.sessions.length} {group.sessions.length === 1 ? 'session' : 'sessions'})
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Dropdown 2: Select Examination Session (Rose/Coral #E11D48 Contrast Accent) */}
                <div className="space-y-1.5 rounded-xl p-3 bg-rose-50/50 dark:bg-rose-950/20 border border-[#E11D48]/35 dark:border-rose-700/60">
                  <label className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] dark:text-rose-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#E11D48] dark:text-rose-400" />
                    <span>2. Select Examination Session</span>
                  </label>
                  <Select
                    value={selectedSession?.id || ''}
                    onValueChange={handleSessionChange}
                    disabled={availableSessions.length === 0}
                  >
                    <SelectTrigger className="h-10 text-xs font-semibold bg-white dark:bg-slate-900 border-2 border-[#E11D48]/60 dark:border-rose-600/70 text-slate-900 dark:text-white focus:ring-[#E11D48]/30">
                      <SelectValue placeholder="Choose an examination session..." />
                    </SelectTrigger>
                    <SelectContent className="max-h-80">
                      {annotatedSessions.map(({ sess, serialNo, sessionTag }) => {
                        const subjPreview =
                          sess.subjects.length > 0 ? ` • ${sess.subjects.join(', ')}` : '';
                        return (
                          <SelectItem key={sess.id} value={sess.id} className="text-xs">
                            <span className="font-bold text-slate-700 dark:text-slate-300 mr-1">
                              {serialNo}.
                            </span>
                            <span className="font-bold text-indigo-700 dark:text-indigo-400 mr-1.5">
                              {sessionTag}
                            </span>
                            <span className="text-slate-400 mr-1.5">—</span>
                            <span className="font-semibold">{sess.formattedDate}</span>
                            <span className="text-slate-600 dark:text-slate-300 ml-1">({sess.formattedTimings})</span>
                            <span className="text-slate-500 dark:text-slate-400">{subjPreview}</span>
                          </SelectItem>
                        );
                      })}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}
          </div>

          {/* Room Selection Grid Cards */}
          {selectedSession && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {roomCards.map((room) => {
                const isLocked = room.isPublished;
                const isCompleted = Boolean(room.submission);

                return (
                  <div
                    key={room.roomNo}
                    onClick={() => {
                      if (isLocked) {
                        toast({
                          variant: 'destructive',
                          title: `Room ${room.roomNo} is Locked`,
                          description: `Published to invigilator (${room.invigilator}). Please unpublish it in "1. Invigilator Attendance" to unlock admin attendance.`,
                        });
                        return;
                      }
                      setActiveRoomNo(room.roomNo);
                    }}
                    className={cn(
                      "rounded-2xl border p-5 transition-all select-none flex flex-col justify-between gap-4 shadow-2xs relative",
                      isLocked
                        ? "bg-slate-100/90 dark:bg-slate-800/60 border-slate-300 dark:border-slate-700 opacity-85 cursor-not-allowed"
                        : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-md cursor-pointer group"
                    )}
                  >
                    {/* Top: Room Number & Lock Badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn(
                            "w-10 h-10 rounded-xl flex items-center justify-center font-black font-mono text-base shrink-0",
                            isLocked
                              ? "bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300"
                              : "bg-[#1E2A5E] text-white shadow-xs group-hover:scale-105 transition-transform"
                          )}
                        >
                          {room.roomNo}
                        </div>
                        <div>
                          <div className="font-black font-headline text-base text-slate-800 dark:text-white">
                            Room {room.roomNo}
                          </div>
                          <div className="text-[11px] text-slate-400 dark:text-slate-500 font-medium">
                            {room.totalBenches} Benches • Capacity {room.capacity}
                          </div>
                        </div>
                      </div>

                      {isLocked ? (
                        <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[10px] font-bold gap-1 px-2 py-0.5 shrink-0">
                          <Lock className="w-3 h-3 text-amber-700 dark:text-amber-400" />
                          Published / Locked
                        </Badge>
                      ) : isCompleted ? (
                        <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 text-[10px] font-bold gap-1 px-2 py-0.5 shrink-0">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          Recorded
                        </Badge>
                      ) : (
                        <Badge className="bg-sky-50 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-300 dark:border-sky-800 text-[10px] font-bold px-2 py-0.5 shrink-0">
                          Open for Walk
                        </Badge>
                      )}
                    </div>

                    {/* Middle: Duty & Candidate Details */}
                    <div className="space-y-1.5 py-1 text-xs border-y border-slate-100 dark:border-slate-800">
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-400 dark:text-slate-500 font-semibold">Invigilator:</span>
                        {room.isInvigilatorAssigned ? (
                          <span className="font-bold text-slate-700 dark:text-slate-300 truncate max-w-[170px]">
                            {room.invigilator}
                          </span>
                        ) : (
                          <span className="font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                            <UserX className="w-3 h-3" />
                            Unassigned
                          </span>
                        )}
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-400 dark:text-slate-500 font-semibold">Subject:</span>
                        <span className="font-bold text-slate-700 dark:text-slate-300 truncate max-w-[170px]" title={room.subject}>
                          {room.subject}
                        </span>
                      </div>
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-slate-400 dark:text-slate-500 font-semibold">Allocated Students:</span>
                        <span className="font-black text-slate-900 dark:text-white font-mono">
                          {room.studentCount} Candidates
                        </span>
                      </div>
                    </div>

                    {/* Bottom: Action state */}
                    <div className="space-y-2">
                      {!isLocked && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={(e) => {
                            e.stopPropagation();
                            setReplaceModalRoomNo(room.roomNo);
                            setSelectedReplacementId(
                              replacedInvigilators[getRoomReplaceKey(room.roomNo)]?.id || ''
                            );
                          }}
                          className="w-full h-8 text-[11px] font-bold rounded-xl border-indigo-300 dark:border-indigo-700/80 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Replace Invigilator</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        disabled={isLocked}
                        className={cn(
                          "w-full font-bold text-xs h-9 rounded-xl shadow-xs",
                          isLocked
                            ? "bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed hover:bg-slate-200"
                            : "bg-[#1E2A5E] group-hover:bg-[#151D42] text-white"
                        )}
                      >
                        {isLocked ? (
                          <>
                            <Lock className="w-3.5 h-3.5 mr-1.5" />
                            <span>Take Admin Attendance &rarr;</span>
                          </>
                        ) : (
                          <>
                            <Smartphone className="w-3.5 h-3.5 mr-1" />
                            <span>Take Admin Attendance &rarr;</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Replace Invigilator Popup */}
      <Dialog
        open={Boolean(replaceModalRoomNo)}
        onOpenChange={(open) => {
          if (!open) setReplaceModalRoomNo(null);
        }}
      >
        <DialogContent className="sm:max-w-md w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="font-headline text-base font-bold text-slate-900 dark:text-white">
                  Replace Invigilator — Room {replaceModalRoomNo}
                </DialogTitle>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Select the actual invigilator conducting this duty.
                </p>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <Select
              value={selectedReplacementId}
              onValueChange={setSelectedReplacementId}
            >
              <SelectTrigger className="h-10 text-xs font-semibold bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white">
                <SelectValue placeholder="Choose replacement invigilator..." />
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {availableInvigilators.map((inv) => (
                  <SelectItem key={inv.id} value={inv.id} className="text-xs">
                    {inv.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter className="gap-2 flex-row justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setReplaceModalRoomNo(null)}
              className="text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedReplacementId}
              onClick={() => {
                if (!replaceModalRoomNo) return;
                const chosen = availableInvigilators.find((i) => i.id === selectedReplacementId);
                if (chosen) {
                  setReplacedInvigilators((prev) => ({
                    ...prev,
                    [getRoomReplaceKey(replaceModalRoomNo)]: chosen,
                  }));
                  toast({
                    title: 'Invigilator Updated',
                    description: `Room ${replaceModalRoomNo} attendance will be recorded under ${chosen.name}.`,
                  });
                }
                setReplaceModalRoomNo(null);
              }}
              className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-4 cursor-pointer"
            >
              Save Invigilator
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Attendance Submitted Confirmation Popup */}
      <Dialog
        open={submitModal.open}
        onOpenChange={(open) => setSubmitModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-sm w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl text-center">
          <DialogHeader className="items-center space-y-2">
            <div
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center border',
                submitModal.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
              )}
            >
              {submitModal.success ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertTriangle className="w-6 h-6" />
              )}
            </div>
            <DialogTitle className="font-headline text-base font-black text-slate-900 dark:text-white">
              {submitModal.title}
            </DialogTitle>
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              {submitModal.message}
            </p>
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button
              type="button"
              onClick={() => setSubmitModal((prev) => ({ ...prev, open: false }))}
              className={cn(
                'h-9 px-8 rounded-xl text-xs font-bold text-white cursor-pointer',
                submitModal.success
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-rose-600 hover:bg-rose-700'
              )}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
