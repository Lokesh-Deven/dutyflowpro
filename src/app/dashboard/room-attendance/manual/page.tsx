"use client";

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useAllotment } from '@/lib/allotment-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import {
  SeatingAllocationRecord,
  RoomSeatingPlan,
  BenchPositionSeat,
  PhysicalBench,
} from '@/lib/student-seating-types';
import {
  saveAttendanceSubmission,
  persistAttendanceSubmissionToCloud,
  getAllAttendanceSubmissions,
} from '@/lib/invigilator-portal-service';
import { RoomAttendanceSubmission, StudentAttendanceRecord } from '@/lib/invigilator-portal-types';
import {
  buildAttendanceExamGroups,
  buildSessionRoomRows,
  AttendanceExamGroup,
  AttendanceSessionItem,
  AttendanceRoomRow,
} from '@/lib/room-attendance-sync';
import { RoomAttendanceTabs } from '@/components/dashboard/room-attendance/room-attendance-tabs';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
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
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Printer,
  Smartphone,
  Monitor,
  CheckCircle2,
  XCircle,
  FileSpreadsheet,
  Download,
  Copy,
  Search,
  Filter,
  Users,
  DoorOpen,
  Calendar,
  Clock,
  Sparkles,
  RefreshCw,
  Save,
  Check,
  AlertTriangle,
  FileText,
  ChevronDown,
  LayoutGrid,
  List,
  Eye,
  CheckCheck,
  UserCheck,
  UserX,
  ArrowRight,
  BookOpen,
} from 'lucide-react';

type AttendanceMode = 'manual_printable' | 'digital_interactive';
type ViewSubToggle = 'web_grid' | 'mobile_cards';

interface AttendanceStudentState {
  rollNo: string;
  name: string;
  section: string;
  subject: string;
  roomNo: string;
  benchLabel: string;
  position: 'Side A' | 'Center' | 'Side B';
  status: 'Present' | 'Absent';
  ansScriptNo: string;
}

export default function RoomAttendanceManualPage() {
  const { user, profile } = useAuth();
  const { examinations, activeAllotment, savedAllotments } = useAllotment();
  const { allocations } = useStudentSeating();
  const { toast } = useToast();

  // Mode & View States
  const [activeMode, setActiveMode] = useState<AttendanceMode>('manual_printable');
  const [viewSubToggle, setViewSubToggle] = useState<ViewSubToggle>('web_grid');

  // Build exam groups & chronologically ordered sessions from Seating Allocations + Room Allocations
  const examGroups: AttendanceExamGroup[] = useMemo(() => {
    return buildAttendanceExamGroups(allocations, activeAllotment, savedAllotments);
  }, [allocations, activeAllotment, savedAllotments]);

  const [selectedExamName, setSelectedExamName] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');

  const selectedExamGroup: AttendanceExamGroup | null = useMemo(() => {
    if (examGroups.length === 0) return null;
    if (selectedExamName) {
      const found = examGroups.find((g) => g.examName === selectedExamName);
      if (found) return found;
    }
    return examGroups[0];
  }, [examGroups, selectedExamName]);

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

  const selectedSession: AttendanceSessionItem | null = useMemo(() => {
    if (availableSessions.length === 0) return null;
    if (selectedSessionId) {
      const found = availableSessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return availableSessions[0];
  }, [availableSessions, selectedSessionId]);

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

  const currentAllocation: SeatingAllocationRecord | null = selectedSession?.allocation || null;

  // Room-wise metadata (including assigned invigilators from Invigilator Room Allocations)
  const roomInfoByRoomNo = useMemo(() => {
    const map = new Map<string, AttendanceRoomRow>();
    if (!selectedSession) return map;
    const rows = buildSessionRoomRows(selectedSession);
    for (const row of rows) {
      map.set(row.roomNo, row);
    }
    return map;
  }, [selectedSession]);

  // Selected Room Filter: 'ALL' or specific roomNo
  const [selectedRoomFilter, setSelectedRoomFilter] = useState<string>('ALL');

  const handleExamChange = (examName: string) => {
    setSelectedExamName(examName);
    const group = examGroups.find((g) => g.examName === examName);
    setSelectedSessionId(group?.sessions[0]?.id || '');
    setSelectedRoomFilter('ALL');
  };

  const handleSessionChange = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setSelectedRoomFilter('ALL');
  };

  // Interactive Attendance Records State: Keyed by rollNo
  const [attendanceState, setAttendanceState] = useState<Record<string, AttendanceStudentState>>({});
  const [isAttendanceInitialized, setIsAttendanceInitialized] = useState(false);

  // Search Filter for Web & Mobile
  const [searchQuery, setSearchQuery] = useState('');

  // Absentees Report Modal
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [reportRoomScope, setReportRoomScope] = useState<string>('ALL');
  const [copiedSuccess, setCopiedSuccess] = useState(false);

  // Submit Attendance Review Modal
  const [isSubmitReviewOpen, setIsSubmitReviewOpen] = useState(false);
  const [submitTargetRoomNo, setSubmitTargetRoomNo] = useState<string | undefined>(undefined);
  const [isSubmittingAttendance, setIsSubmittingAttendance] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState<{
    roomsLabel: string;
    presentCount: number;
    absentCount: number;
    submittedAt: string;
  } | null>(null);

  // Print scope state for Mode 1
  const [printScope, setPrintScope] = useState<'current' | 'all'>('all');

  // College & Exam Names
  const collegeName =
    profile?.institution_name?.trim() ||
    examinations?.[0]?.college?.trim() ||
    'DUTYFLOW EXAMINATIONS INSTITUTION';

  const examTitle =
    selectedSession?.examName ||
    currentAllocation?.examination?.examName ||
    currentAllocation?.name ||
    'Examination';

  const examDate = selectedSession?.date || currentAllocation?.examination?.date || '';
  const examTimings = selectedSession?.formattedTimings || '';
  const dateWithDay = selectedSession?.formattedDateWithDay || examDate || 'Date TBA';

  // Initialize or re-initialize attendance records when selected session changes
  useEffect(() => {
    if (!currentAllocation || !selectedSession) {
      setAttendanceState({});
      setIsAttendanceInitialized(true);
      return;
    }

    const initialMap: Record<string, AttendanceStudentState> = {};
    const submissions = getAllAttendanceSubmissions();

    // Scope existing submissions to the selected session
    const subMapByRoll: Record<string, { status: 'Present' | 'Absent'; ansScriptNo?: string }> = {};
    for (const sub of submissions) {
      const matchesSessionId =
        sub.examinationId &&
        (sub.examinationId === selectedSession.id ||
          (selectedSession.examId && sub.examinationId === selectedSession.examId));
      const matchesDateAndTime =
        sub.date &&
        selectedSession.date &&
        sub.date === selectedSession.date &&
        (!sub.sessionTime ||
          !selectedSession.formattedTimings ||
          sub.sessionTime === selectedSession.formattedTimings);

      if ((matchesSessionId || matchesDateAndTime) && sub.records) {
        for (const rec of sub.records) {
          subMapByRoll[rec.registerNumber] = {
            status: rec.status === 'Absent' ? 'Absent' : 'Present',
            ansScriptNo: (rec as any).ansScriptNo || '',
          };
        }
      }
    }

    currentAllocation.roomPlans?.forEach((room) => {
      room.benches?.forEach((bench) => {
        const benchPrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
        const benchLabel = `${benchPrefix}${bench.benchNumber}`;

        bench.seats?.forEach((seat) => {
          if (seat.student && seat.student.rollNo) {
            const roll = seat.student.rollNo;
            const posLabel =
              seat.position === 'SIDE_A' ? 'Side A' : seat.position === 'SIDE_B' ? 'Side B' : 'Center';

            const existing = subMapByRoll[roll];

            initialMap[roll] = {
              rollNo: roll,
              name: seat.student.name || 'Candidate',
              section: seat.student.section || 'A',
              subject: seat.subjectName || 'General',
              roomNo: String(room.roomNo),
              benchLabel,
              position: posLabel,
              status: existing ? existing.status : 'Present',
              ansScriptNo: existing?.ansScriptNo || '',
            };
          }
        });
      });
    });

    setAttendanceState(initialMap);
    setIsAttendanceInitialized(true);
  }, [currentAllocation, selectedSession]);

  // Rooms to display based on selected room filter (or all rooms when printing all)
  const displayedRooms: RoomSeatingPlan[] = useMemo(() => {
    if (!currentAllocation?.roomPlans) return [];
    if (selectedRoomFilter === 'ALL') {
      return currentAllocation.roomPlans;
    }
    return currentAllocation.roomPlans.filter(
      (r) => String(r.roomNo) === String(selectedRoomFilter)
    );
  }, [currentAllocation, selectedRoomFilter]);

  // Toggle student attendance status between Present and Absent
  const toggleAttendanceStatus = (rollNo: string) => {
    setAttendanceState((prev) => {
      const cur = prev[rollNo];
      if (!cur) return prev;
      const nextStatus = cur.status === 'Present' ? 'Absent' : 'Present';
      return {
        ...prev,
        [rollNo]: {
          ...cur,
          status: nextStatus,
        },
      };
    });
  };

  // Update Ans. Script No
  const updateAnsScriptNo = (rollNo: string, val: string) => {
    setAttendanceState((prev) => {
      const cur = prev[rollNo];
      if (!cur) return prev;
      return {
        ...prev,
        [rollNo]: {
          ...cur,
          ansScriptNo: val,
        },
      };
    });
  };

  // Mark all students in current room (or all rooms) as Present
  const handleMarkAllPresent = (targetRoomNo?: string) => {
    setAttendanceState((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((roll) => {
        if (!targetRoomNo || targetRoomNo === 'ALL' || next[roll].roomNo === targetRoomNo) {
          next[roll] = { ...next[roll], status: 'Present' };
        }
      });
      return next;
    });
    toast({
      title: "All Marked Present",
      description: `All students in ${targetRoomNo && targetRoomNo !== 'ALL' ? `Room ${targetRoomNo}` : 'all rooms'} have been marked Present.`,
    });
  };

  // Live stats calculation for a specific room or across all rooms
  const getRoomStats = (roomNo: string) => {
    let total = 0;
    let present = 0;
    let absent = 0;

    Object.values(attendanceState).forEach((item) => {
      if (item.roomNo === String(roomNo)) {
        total++;
        if (item.status === 'Present') present++;
        else if (item.status === 'Absent') absent++;
      }
    });

    return { total, present, absent };
  };

  // Overall stats for active room filter
  const activeStats = useMemo(() => {
    let total = 0;
    let present = 0;
    let absent = 0;

    Object.values(attendanceState).forEach((item) => {
      if (selectedRoomFilter === 'ALL' || item.roomNo === String(selectedRoomFilter)) {
        total++;
        if (item.status === 'Present') present++;
        else if (item.status === 'Absent') absent++;
      }
    });

    return { total, present, absent };
  }, [attendanceState, selectedRoomFilter]);

  // Target rooms for the Submit Attendance Review modal
  const reviewTargetRooms = useMemo(() => {
    if (!currentAllocation) return [];
    if (submitTargetRoomNo) return [String(submitTargetRoomNo)];
    if (selectedRoomFilter !== 'ALL') return [String(selectedRoomFilter)];
    return displayedRooms.map((r) => String(r.roomNo));
  }, [currentAllocation, submitTargetRoomNo, selectedRoomFilter, displayedRooms]);

  const reviewStudents = useMemo(() => {
    const roomSet = new Set(reviewTargetRooms);
    return Object.values(attendanceState)
      .filter((s) => roomSet.has(s.roomNo))
      .sort((a, b) => {
        if (a.roomNo !== b.roomNo) return a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true });
        return a.rollNo.localeCompare(b.rollNo, undefined, { numeric: true, sensitivity: 'base' });
      });
  }, [attendanceState, reviewTargetRooms]);

  const reviewAbsentStudents = useMemo(
    () => reviewStudents.filter((s) => s.status === 'Absent'),
    [reviewStudents]
  );

  const reviewPresentCount = reviewStudents.length - reviewAbsentStudents.length;

  // Open Absent Students Review Popup when clicking Submit Attendance
  const handleSubmitAttendance = (roomNo?: string) => {
    if (!currentAllocation || !selectedSession) return;

    const targetRooms = roomNo
      ? [String(roomNo)]
      : selectedRoomFilter !== 'ALL'
        ? [String(selectedRoomFilter)]
        : displayedRooms.map((r) => String(r.roomNo));

    if (targetRooms.length === 0) {
      toast({
        title: "No Room Selected",
        description: "Please select a specific room or session with rooms to submit attendance.",
        variant: "destructive",
      });
      return;
    }

    const roomSet = new Set(targetRooms);
    const hasStudents = Object.values(attendanceState).some((s) => roomSet.has(s.roomNo));
    if (!hasStudents) {
      toast({
        title: "No Students Allocated",
        description: "The selected room(s) have no student records allocated.",
        variant: "destructive",
      });
      return;
    }

    setSubmitTargetRoomNo(roomNo);
    setSubmitError(null);
    setIsSubmitReviewOpen(true);
  };

  // Finalize and persist attendance to Supabase from the Review Popup
  const handleConfirmSubmitAttendance = async () => {
    if (!currentAllocation || !selectedSession || reviewTargetRooms.length === 0) return;

    setIsSubmittingAttendance(true);
    setSubmitError(null);

    let submittedRoomsCount = 0;
    let totalPresent = 0;
    let totalAbsent = 0;
    const now = new Date();
    const submittedAtStr = now.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });

    try {
      for (const targetRoom of reviewTargetRooms) {
        const studentsInRoom = Object.values(attendanceState).filter(
          (s) => s.roomNo === String(targetRoom)
        );
        if (studentsInRoom.length === 0) continue;

        const presentCount = studentsInRoom.filter((s) => s.status === 'Present').length;
        const absentCount = studentsInRoom.filter((s) => s.status === 'Absent').length;
        totalPresent += presentCount;
        totalAbsent += absentCount;

        const formattedRecords: StudentAttendanceRecord[] = studentsInRoom.map((s) => ({
          registerNumber: s.rollNo,
          studentName: s.name,
          section: s.section,
          benchNumber: s.benchLabel,
          position: s.position === 'Side A' ? 'Left' : s.position === 'Side B' ? 'Right' : 'Center',
          status: s.status,
          ansScriptNo: s.ansScriptNo?.trim() || '',
          subject: s.subject,
          markedAt: now.toISOString(),
        }));

        const roomInfo = roomInfoByRoomNo.get(String(targetRoom).trim());
        const invigilatorName =
          (roomInfo?.isInvigilatorAssigned ? roomInfo.invigilator : null) ||
          profile?.signatory_name ||
          'Chief Superintendent';

        const submission: RoomAttendanceSubmission = {
          id: `sub-room-${selectedSession.id}-${targetRoom}-${Date.now()}`,
          dutyId: `duty-${selectedSession.id}-${targetRoom}`,
          examinationId: selectedSession.id,
          examName: examTitle,
          subjectName:
            roomInfo?.subject ||
            currentAllocation.subjectStats?.map((s) => s.subjectName).join(', ') ||
            'Examinations',
          date: examDate,
          sessionTime: examTimings,
          roomNo: String(targetRoom),
          invigilatorId: roomInfo?.invigilatorId || user?.id || 'admin-user',
          invigilatorName,
          totalStudents: studentsInRoom.length,
          presentCount,
          absentCount,
          submittedAt: submittedAtStr,
          submittedTimestamp: now.toISOString(),
          isLocked: true,
          source: 'Manual',
          records: formattedRecords,
        };

        saveAttendanceSubmission(submission, user?.id, profile?.institution_code);
        const cloudRes = await persistAttendanceSubmissionToCloud(
          submission,
          user?.id,
          profile?.institution_code
        );
        if (cloudRes && cloudRes.success === false && cloudRes.error) {
          throw new Error(cloudRes.error);
        }
        submittedRoomsCount++;
      }

      if (submittedRoomsCount === 0) {
        setSubmitError("The selected room(s) have no student records allocated.");
        return;
      }

      const roomsLabel =
        submittedRoomsCount === 1
          ? `Room ${reviewTargetRooms[0]}`
          : `${submittedRoomsCount} Rooms`;

      setSubmittedBanner({
        roomsLabel,
        presentCount: totalPresent,
        absentCount: totalAbsent,
        submittedAt: submittedAtStr,
      });
      setIsSubmitReviewOpen(false);

      toast({
        title: `${roomsLabel} Attendance Submitted!`,
        description: `Saved: ${totalPresent} Present, ${totalAbsent} Absent. Live monitors updated.`,
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not persist attendance to Supabase. Please try again.';
      setSubmitError(msg);
      toast({
        variant: 'destructive',
        title: 'Submission Failed',
        description: msg,
      });
    } finally {
      setIsSubmittingAttendance(false);
    }
  };

  // Compile list of absentees based on selected scope
  const absenteesList = useMemo(() => {
    return Object.values(attendanceState)
      .filter((item) => {
        if (item.status !== 'Absent') return false;
        if (reportRoomScope !== 'ALL' && item.roomNo !== reportRoomScope) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.roomNo !== b.roomNo) return a.roomNo.localeCompare(b.roomNo, undefined, { numeric: true });
        return a.rollNo.localeCompare(b.rollNo);
      });
  }, [attendanceState, reportRoomScope]);

  // Formatted string list for quick copy (as requested in user prompt)
  // Format: Sl No – Name – Section – Roll No – Subject – Status
  const formattedAbsenteesText = useMemo(() => {
    if (absenteesList.length === 0) {
      return "Nil Absentees. All candidates present.";
    }

    const lines = [
      `ABSENTEES REPORT`,
      `Institution: ${collegeName}`,
      `Examination: ${examTitle}`,
      `Date & Session: ${dateWithDay} | ${examTimings}`,
      `Room Scope: ${reportRoomScope === 'ALL' ? 'All Examination Rooms' : `Room No. ${reportRoomScope}`}`,
      `Total Absentees: ${absenteesList.length}`,
      `------------------------------------------------------------`,
      `Sl No – Name – Section – Roll No – Subject – Status`,
      ...absenteesList.map(
        (s, idx) =>
          `${idx + 1}. ${s.name} - ${s.section} – ${s.rollNo} – ${s.subject} - Absent`
      ),
    ];

    return lines.join('\n');
  }, [absenteesList, collegeName, examTitle, dateWithDay, examTimings, reportRoomScope]);

  // Copy formatted text
  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(formattedAbsenteesText);
      setCopiedSuccess(true);
      toast({
        title: "Copied to Clipboard!",
        description: "Formatted absentees list is ready to paste into WhatsApp, email, or reports.",
      });
      setTimeout(() => setCopiedSuccess(false), 2500);
    } catch {
      toast({
        title: "Copy Failed",
        description: "Could not write to clipboard.",
        variant: "destructive",
      });
    }
  };

  // Export CSV
  const handleExportCsv = () => {
    if (absenteesList.length === 0) {
      toast({
        title: "No Absentees",
        description: "There are no absentees to export for this selection.",
      });
      return;
    }

    const headers = [
      'Sl No',
      'Student Name',
      'Section',
      'Roll No',
      'Subject',
      'Room No',
      'Bench',
      'Position',
      'Ans Script No',
      'Status',
    ];

    const rows = absenteesList.map((s, idx) => [
      idx + 1,
      `"${s.name.replace(/"/g, '""')}"`,
      `"${s.section}"`,
      `"${s.rollNo}"`,
      `"${s.subject}"`,
      `"${s.roomNo}"`,
      `"${s.benchLabel}"`,
      `"${s.position}"`,
      `"${s.ansScriptNo || ''}"`,
      'Absent',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Dutyflow_Absentees_Report_${examDate}_Room_${reportRoomScope}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: "CSV Exported",
      description: "Absentees CSV file downloaded successfully.",
    });
  };

  // Trigger Print for Mode 1
  const handlePrintManualSheets = (scope: 'current' | 'all') => {
    setPrintScope(scope);
    setTimeout(() => {
      window.print();
    }, 150);
  };

  // Filtered students for Mobile / Web Search in Mode 2
  const filteredStudentsForSearch = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return Object.values(attendanceState).filter(
      (s) =>
        s.rollNo.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.subject.toLowerCase().includes(q)
    );
  }, [attendanceState, searchQuery]);

  return (
    <div className="space-y-6 pb-28 max-w-7xl mx-auto">
      {/* Print-Only Stylesheet (Enforces Strict B&W Minimalist Styling, A4 Landscape & 1-Page-Per-Room Fit) */}
      <style jsx global>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm;
          }
          html,
          body {
            width: 100% !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
            background-color: #ffffff !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          /* Hide all application shells, navigation, controls, and dialogs */
          header,
          nav,
          aside,
          .no-print,
          .sidebar-container,
          button,
          .sticky-action-bar,
          .screen-only-controls {
            display: none !important;
          }
          /* Manual Sheet A4 Landscape Page Isolation - STRICT 1 PAGE PER ROOM */
          .manual-sheet-page {
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-between !important;
            box-sizing: border-box !important;
            width: 100% !important;
            height: 192mm !important;
            max-height: 192mm !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            overflow: hidden !important;
            background: #ffffff !important;
            color: #000000 !important;
            border: none !important;
            box-shadow: none !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .manual-sheet-page:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          /* Force crisp black text and borders */
          .manual-sheet-page * {
            box-shadow: none !important;
            text-shadow: none !important;
            color: #000000 !important;
            border-color: #000000 !important;
          }
          /* Hide elements tagged screen-only */
          .screen-only {
            display: none !important;
          }
        }
      `}</style>

      {/* Screen-Only Header & Top Controls */}
      <div className="screen-only-controls space-y-6">
        {/* 4-Branch Navigation Switcher */}
        <RoomAttendanceTabs />

        {/* Breadcrumb & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/60 text-[#1E2A5E] dark:text-indigo-400 rounded-xl shadow-xs">
                <FileSpreadsheet className="w-6 h-6 text-indigo-700 dark:text-indigo-400" />
              </div>
              <div>
                <h1 className="font-headline text-2xl font-black tracking-tight text-slate-800 dark:text-white">
                  Manual Attendance
                </h1>
              </div>
            </div>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReportRoomScope(selectedRoomFilter);
                setIsReportOpen(true);
              }}
              className="text-xs h-9 px-3.5 gap-1.5 font-bold text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 shadow-2xs"
            >
              <Users className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              <span>Generate Absentees Report</span>
              {activeStats.absent > 0 && (
                <span className="ml-1 px-1.5 py-0.2 bg-rose-600 text-white rounded-full text-[10px] font-black">
                  {activeStats.absent}
                </span>
              )}
            </Button>

            {activeMode === 'manual_printable' && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-sm"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Manual Sheets</span>
                    <ChevronDown className="w-3 h-3 opacity-80" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
                  <DropdownMenuItem
                    onClick={() => handlePrintManualSheets('all')}
                    className="text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5 mr-2 text-indigo-600 dark:text-indigo-400" />
                    Print All Rooms ({displayedRooms.length} Sheets)
                  </DropdownMenuItem>
                  {selectedRoomFilter !== 'ALL' && (
                    <DropdownMenuItem
                      onClick={() => handlePrintManualSheets('current')}
                      className="text-xs font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <DoorOpen className="w-3.5 h-3.5 mr-2 text-emerald-600 dark:text-emerald-400" />
                      Print Room {selectedRoomFilter} Only
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {/* Top Mode Switcher Tabs (Distinct High-Contrast Color Themes) */}
        <div className="bg-white dark:bg-slate-900 p-2 rounded-2xl flex flex-col sm:flex-row items-center gap-2 border border-slate-200/80 dark:border-slate-800 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveMode('manual_printable')}
            className={cn(
              "flex-1 w-full py-2.5 px-4 rounded-xl font-headline font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border",
              activeMode === 'manual_printable'
                ? "bg-[#2563EB] text-white border-[#2563EB] shadow-md ring-2 ring-[#2563EB]/25"
                : "bg-blue-50/80 dark:bg-blue-950/30 text-blue-950 dark:text-blue-100 border-blue-200 dark:border-blue-800/70 hover:bg-blue-100/80 dark:hover:bg-blue-950/50"
            )}
          >
            <Printer
              className={cn(
                "w-4 h-4",
                activeMode === 'manual_printable' ? "text-white" : "text-[#2563EB] dark:text-blue-300"
              )}
            />
            <span>Mode 1: Manual Attendance (Printable Sheet)</span>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px] ml-1 font-semibold",
                activeMode === 'manual_printable'
                  ? "bg-white/20 text-white border-white/30"
                  : "bg-blue-100/80 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 border-blue-200 dark:border-blue-700"
              )}
            >
              A4 Landscape B&amp;W
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveMode('digital_interactive')}
            className={cn(
              "flex-1 w-full py-2.5 px-4 rounded-xl font-headline font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer border",
              activeMode === 'digital_interactive'
                ? "bg-[#D97706] text-white border-[#D97706] shadow-md ring-2 ring-[#D97706]/25"
                : "bg-amber-50/80 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100 border-amber-200 dark:border-amber-800/70 hover:bg-amber-100/80 dark:hover:bg-amber-950/50"
            )}
          >
            <Smartphone
              className={cn(
                "w-4 h-4",
                activeMode === 'digital_interactive' ? "text-white" : "text-[#D97706] dark:text-amber-300"
              )}
            />
            <span>Mode 2: Digital Attendance (Web app Entry)</span>
            <Badge
              className={cn(
                "text-[10px] ml-1 font-bold",
                activeMode === 'digital_interactive'
                  ? "bg-white/20 text-white border-white/30"
                  : "bg-amber-100/80 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 border-amber-200 dark:border-amber-700"
              )}
            >
              Live Digitization
            </Badge>
          </button>
        </div>

        {/* Multi-Level Filters Bar: Exam -> Dynamic Session -> Room */}
        {examGroups.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3">
            <div className="mx-auto w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <DoorOpen className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No Seating Allocations Found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Generate seating allocations for an examination first. Printable sheets, room layouts, and assigned invigilators will sync automatically.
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
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
              {/* Dropdown 1: Examination Selector (Sky/Cyan #0284C7 Accent) */}
              <div className="flex items-center gap-2 min-w-[200px] rounded-xl px-2.5 py-1.5 bg-sky-50/60 dark:bg-sky-950/20 border border-[#0284C7]/35 dark:border-sky-700/60">
                <span className="text-[11px] font-extrabold text-[#0284C7] dark:text-sky-400 uppercase tracking-wider shrink-0">
                  Exam:
                </span>
                <Select value={selectedExamGroup?.examName || ''} onValueChange={handleExamChange}>
                  <SelectTrigger className="h-9 text-xs font-bold bg-white dark:bg-slate-900 border-2 border-[#0284C7]/60 dark:border-sky-600/70 text-slate-900 dark:text-white min-w-[190px] focus:ring-[#0284C7]/30">
                    <SelectValue placeholder="Select Examination" />
                  </SelectTrigger>
                  <SelectContent>
                    {examGroups.map((group) => (
                      <SelectItem key={group.examName} value={group.examName} className="text-xs">
                        {group.examName} ({group.sessions.length} sessions)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Dropdown 2: Dynamic Session Selector (Rose/Coral #E11D48 Accent) */}
              <div className="flex items-center gap-2 min-w-[260px] flex-1 max-w-md rounded-xl px-2.5 py-1.5 bg-rose-50/60 dark:bg-rose-950/20 border border-[#E11D48]/35 dark:border-rose-700/60">
                <span className="text-[11px] font-extrabold text-[#E11D48] dark:text-rose-400 uppercase tracking-wider shrink-0">
                  Session:
                </span>
                <Select
                  value={selectedSession?.id || ''}
                  onValueChange={handleSessionChange}
                  disabled={availableSessions.length === 0}
                >
                  <SelectTrigger className="h-9 text-xs font-bold bg-white dark:bg-slate-900 border-2 border-[#E11D48]/60 dark:border-rose-600/70 text-slate-900 dark:text-white focus:ring-[#E11D48]/30">
                    <SelectValue placeholder="Select Session" />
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

              {/* Dropdown 3: Room Filter Selector (Violet/Purple #7C3AED Accent) */}
              <div className="flex items-center gap-2 rounded-xl px-2.5 py-1.5 bg-violet-50/60 dark:bg-violet-950/20 border border-[#7C3AED]/35 dark:border-violet-700/60">
                <span className="text-[11px] font-extrabold text-[#7C3AED] dark:text-violet-400 uppercase tracking-wider shrink-0">
                  Room:
                </span>
                <Select value={selectedRoomFilter} onValueChange={setSelectedRoomFilter}>
                  <SelectTrigger className="h-9 text-xs font-bold bg-white dark:bg-slate-900 border-2 border-[#7C3AED]/60 dark:border-violet-600/70 text-slate-900 dark:text-white min-w-[170px] focus:ring-[#7C3AED]/30">
                    <SelectValue placeholder="All Rooms" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL" className="text-xs font-semibold">
                      All Rooms ({currentAllocation?.roomPlans?.length || 0})
                    </SelectItem>
                    {currentAllocation?.roomPlans?.map((r) => (
                      <SelectItem
                        key={r.roomId || r.roomNo}
                        value={String(r.roomNo)}
                        className="text-xs"
                      >
                        Room No. {r.roomNo} ({r.allocatedCount} Allocated)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Mode 2 View Sub-Toggle (Web Grid vs Mobile Cards) */}
            {activeMode === 'digital_interactive' && (
              <div className="flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-lg border border-slate-200 dark:border-slate-700 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewSubToggle('web_grid')}
                  className={cn(
                    "px-3 py-1 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer",
                    viewSubToggle === 'web_grid'
                      ? "bg-emerald-600 text-white shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Web Grid View</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewSubToggle('mobile_cards')}
                  className={cn(
                    "px-3 py-1 text-xs font-bold rounded-md flex items-center gap-1.5 transition-all cursor-pointer",
                    viewSubToggle === 'mobile_cards'
                      ? "bg-emerald-600 text-white shadow-2xs"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  )}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile View</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODE 1: PRINTABLE "ROOM ATTENDANCE (MANUAL)" SHEET (MIRRORS SEATING PLAN) */}
      {/* ========================================================================= */}
      {activeMode === 'manual_printable' && selectedSession && (
        <div className="space-y-8">

          {/* Render Each Room's Manual Sheet (A4 Landscape strictly fits 1 page) */}
          {displayedRooms.map((room) => {
            const leftBenches = room.benches?.filter((b) => b.side === 'LEFT') || [];
            const middleBenches = room.benches?.filter((b) => b.side === 'MIDDLE') || [];
            const rightBenches = room.benches?.filter((b) => b.side === 'RIGHT') || [];
            const hasMiddleColumn = middleBenches.length > 0;

            // Gather unique subjects in this room
            const roomSubjects = Array.from(
              new Set(
                room.benches
                  ?.flatMap((b) => b.seats)
                  ?.map((s) => s.subjectName)
                  ?.filter((n): n is string => Boolean(n))
              )
            ).join(', ') || 'Prescribed Examination Subjects';

            const roomInfo = roomInfoByRoomNo.get(String(room.roomNo).trim());
            const assignedInvigilator = roomInfo?.isInvigilatorAssigned ? roomInfo.invigilator : '';

            return (
              <div
                key={room.roomId || room.roomNo}
                className="manual-sheet-page bg-white text-black p-4 sm:p-5 rounded-xl border border-slate-300 shadow-sm max-w-[1100px] mx-auto flex flex-col justify-between print:max-w-none print:m-0 print:p-0 print:border-none print:shadow-none print:rounded-none"
              >
                <div>
                  {/* 1. Compact Room Title Header (Starts directly with Examination Room No) */}
                  <div className="text-center pb-0.5 print:pb-0">
                    <h4 className="text-xs sm:text-sm font-black text-black tracking-tight uppercase leading-none">
                      EXAMINATION ROOM NO: {room.roomNo}
                    </h4>
                  </div>

                  {/* 2. Compact 2-Line Session Metadata Bar (3 items per line) */}
                  <div className="border-y border-black py-1 my-1 print:py-0.5 print:my-0.5 text-[10px] print:text-[9px] text-black font-medium space-y-0.5 print:space-y-[1px] leading-tight">
                    {/* Line 1: Date | Subject(s) | Timings */}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                      <div>
                        <span className="font-bold">Date: </span>
                        <span>{dateWithDay}</span>
                      </div>
                      <div className="truncate max-w-[45%]">
                        <span className="font-bold">Subject(s): </span>
                        <span>{roomSubjects}</span>
                      </div>
                      <div>
                        <span className="font-bold">Timings: </span>
                        <span>{examTimings}</span>
                      </div>
                    </div>

                    {/* Line 2: Invigilator | Total Capacity | Allocated / Vacant */}
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
                      <div>
                        <span className="font-bold">Invigilator: </span>
                        <span>{assignedInvigilator || 'Not Assigned'}</span>
                      </div>
                      <div>
                        <span className="font-bold">Total Capacity: </span>
                        <span>{room.capacity || room.totalBenches * 2} Students</span>
                      </div>
                      <div>
                        <span className="font-bold">Allocated: </span>
                        <span>{room.allocatedCount}</span>
                        <span className="mx-1">|</span>
                        <span className="font-bold">Vacant: </span>
                        <span>{room.vacantCount}</span>
                      </div>
                    </div>
                  </div>

                  {/* 3. Blackboard • Front of Room Header */}
                  <div className="border border-black text-center py-0.5 text-[9.5px] print:text-[9px] font-bold uppercase tracking-wider mb-1 print:mb-0.5 bg-white leading-tight">
                    Chalkboard • Front of Room (Teacher&apos;s Stage)
                  </div>

                  {/* 4. Column Headers */}
                  <div
                    className={cn(
                      "grid gap-2 sm:gap-3 print:gap-2 mb-1 print:mb-0.5 text-center text-[10px] print:text-[9.5px] font-bold uppercase tracking-wider text-black",
                      hasMiddleColumn ? "grid-cols-3" : "grid-cols-2"
                    )}
                  >
                    <div className="border-b border-black pb-0.5 print:pb-0">
                      Left Side Benches ({leftBenches.length})
                    </div>
                    {hasMiddleColumn && (
                      <div className="border-b border-black pb-0.5 print:pb-0">
                        Middle Benches ({middleBenches.length})
                      </div>
                    )}
                    <div className="border-b border-black pb-0.5 print:pb-0">
                      Right Side Benches ({rightBenches.length})
                    </div>
                  </div>

                  {/* 5. Seating Columns Layout (Mirrors Seating Allocation) */}
                  <div
                    className={cn(
                      "grid gap-2 sm:gap-3 print:gap-2 items-start",
                      hasMiddleColumn ? "grid-cols-3" : "grid-cols-2"
                    )}
                  >
                    {/* Left Column Benches */}
                    <div className="space-y-1 print:space-y-[2px]">
                      {leftBenches.map((bench) => (
                        <ManualBenchRow key={`left-${bench.benchNumber}`} bench={bench} />
                      ))}
                    </div>

                    {/* Middle Column Benches (if 3-column room) */}
                    {hasMiddleColumn && (
                      <div className="space-y-1 print:space-y-[2px]">
                        {middleBenches.map((bench) => (
                          <ManualBenchRow key={`mid-${bench.benchNumber}`} bench={bench} />
                        ))}
                      </div>
                    )}

                    {/* Right Column Benches */}
                    <div className="space-y-1 print:space-y-[2px]">
                      {rightBenches.map((bench) => (
                        <ManualBenchRow key={`right-${bench.benchNumber}`} bench={bench} />
                      ))}
                    </div>
                  </div>
                </div>

                {/* 6. Bottom Invigilator Summary Footer (Single Horizontal Line) */}
                <div className="border-t border-black mt-1.5 pt-1 print:mt-1 print:pt-0.5 text-[9.5px] print:text-[8.5px] text-black leading-tight">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 font-bold">
                    <span>Total: {room.allocatedCount}</span>
                    <span>Present: __________</span>
                    <span>Absent: __________</span>
                    <span>
                      Invigilator Name:{' '}
                      {assignedInvigilator ? (
                        <span className="underline underline-offset-2">{assignedInvigilator}</span>
                      ) : (
                        '____________________'
                      )}
                    </span>
                    <span>Invigilator Sign: ____________________</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODE 2: DIGITAL ATTENDANCE (INTERACTIVE WEB & MOBILE ENTRY)               */}
      {/* ========================================================================= */}
      {activeMode === 'digital_interactive' && selectedSession && (
        <div className="space-y-6">
          {/* Quick Filter & Global Action Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            {/* Search Input */}
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Roll No, Name, or Subject..."
                className="pl-9 text-xs h-9"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs font-bold"
                >
                  ✕
                </button>
              )}
            </div>

            {/* Quick Bulk Actions */}
            <div className="flex items-center gap-2 self-end sm:self-auto">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleMarkAllPresent(selectedRoomFilter)}
                className="text-xs h-9 px-3 gap-1.5 font-bold text-emerald-700 border-emerald-300 hover:bg-emerald-50"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark All Present</span>
              </Button>
            </div>
          </div>

          {/* Search Result Matches if searching */}
          {searchQuery.trim() && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-amber-900 flex items-center justify-between">
                <span>Search Matches ({filteredStudentsForSearch.length} Students found)</span>
                <span className="text-[10px] text-amber-700">Click any card to toggle Present / Absent</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredStudentsForSearch.map((student) => (
                  <DigitalStudentCard
                    key={student.rollNo}
                    student={student}
                    onToggle={() => toggleAttendanceStatus(student.rollNo)}
                    onAnsScriptChange={(val) => updateAnsScriptNo(student.rollNo, val)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Sub-View: Web Grid View vs Mobile Cards View */}
          {viewSubToggle === 'web_grid' ? (
            /* ================= Web Grid View ================= */
            <div className="space-y-8">
              {displayedRooms.map((room) => {
                const leftBenches = room.benches?.filter((b) => b.side === 'LEFT') || [];
                const middleBenches = room.benches?.filter((b) => b.side === 'MIDDLE') || [];
                const rightBenches = room.benches?.filter((b) => b.side === 'RIGHT') || [];
                const hasMiddleColumn = middleBenches.length > 0;
                const stats = getRoomStats(room.roomNo);
                const roomInfo = roomInfoByRoomNo.get(String(room.roomNo).trim());

                return (
                  <div
                    key={room.roomId || room.roomNo}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4"
                  >
                    {/* Room Diagram Header */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 rounded-xl">
                          <DoorOpen className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-headline text-lg font-black text-slate-800 dark:text-white">
                              Room No. {room.roomNo}
                            </h3>
                            <Badge variant="outline" className="text-[10px] font-bold text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700">
                              {hasMiddleColumn ? '3-Column Layout' : '2-Column Layout'}
                            </Badge>
                            {roomInfo?.isInvigilatorAssigned ? (
                              <Badge className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold gap-1">
                                <UserCheck className="w-3 h-3" />
                                Invigilator: {roomInfo.invigilator}
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800 gap-1">
                                <UserX className="w-3 h-3" />
                                Invigilator: Unassigned
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                            {room.totalBenches} Benches • Capacity: {room.capacity}
                          </p>
                        </div>
                      </div>

                      {/* Live Counter Badges */}
                      <div className="flex items-center gap-2">
                        <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-200 dark:border-slate-700 text-xs px-2.5 py-1 font-bold">
                          Allocated: {stats.total}
                        </Badge>
                        <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 text-xs px-2.5 py-1 font-bold gap-1">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                          Present: {stats.present}
                        </Badge>
                        <Badge className="bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800 text-xs px-2.5 py-1 font-bold gap-1">
                          <span className="w-2 h-2 rounded-full bg-rose-500" />
                          Absent: {stats.absent}
                        </Badge>
                      </div>
                    </div>

                    {/* Blackboard Teacher's Stage */}
                    <div className="w-full bg-[#1e293b] text-white py-2 rounded-xl text-center text-xs font-headline font-bold uppercase tracking-wider shadow-inner">
                      Chalkboard • Front of Room (Teacher&apos;s Stage)
                    </div>

                    {/* Grid Columns */}
                    <div
                      className={cn(
                        "grid gap-4 items-start",
                        hasMiddleColumn ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 md:grid-cols-2"
                      )}
                    >
                      {/* Left Column Benches */}
                      <div className="space-y-3">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800 text-center">
                          Left Side Benches ({leftBenches.length})
                        </div>
                        {leftBenches.map((bench) => (
                          <InteractiveBenchCard
                            key={`inter-left-${bench.benchNumber}`}
                            bench={bench}
                            attendanceState={attendanceState}
                            onToggle={toggleAttendanceStatus}
                            onAnsScriptChange={updateAnsScriptNo}
                          />
                        ))}
                      </div>

                      {/* Middle Column Benches */}
                      {hasMiddleColumn && (
                        <div className="space-y-3">
                          <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800 text-center">
                            Middle Benches ({middleBenches.length})
                          </div>
                          {middleBenches.map((bench) => (
                            <InteractiveBenchCard
                              key={`inter-mid-${bench.benchNumber}`}
                              bench={bench}
                              attendanceState={attendanceState}
                              onToggle={toggleAttendanceStatus}
                              onAnsScriptChange={updateAnsScriptNo}
                            />
                          ))}
                        </div>
                      )}

                      {/* Right Column Benches */}
                      <div className="space-y-3">
                        <div className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800 text-center">
                          Right Side Benches ({rightBenches.length})
                        </div>
                        {rightBenches.map((bench) => (
                          <InteractiveBenchCard
                            key={`inter-right-${bench.benchNumber}`}
                            bench={bench}
                            attendanceState={attendanceState}
                            onToggle={toggleAttendanceStatus}
                            onAnsScriptChange={updateAnsScriptNo}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* ================= Mobile Cards View (Single-Column Touch-Friendly) ================= */
            <div className="space-y-6">
              {displayedRooms.map((room) => {
                const studentsInRoom = Object.values(attendanceState).filter(
                  (s) => s.roomNo === String(room.roomNo)
                );
                const stats = getRoomStats(room.roomNo);
                const roomInfo = roomInfoByRoomNo.get(String(room.roomNo).trim());

                return (
                  <div
                    key={`mob-${room.roomId || room.roomNo}`}
                    className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4"
                  >
                    <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800 gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-headline text-lg font-black text-slate-800 dark:text-white">
                            Room No. {room.roomNo}
                          </h3>
                          {roomInfo?.isInvigilatorAssigned && (
                            <Badge className="bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold gap-1">
                              <UserCheck className="w-3 h-3" />
                              {roomInfo.invigilator}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {studentsInRoom.length} Candidates • Touch card to toggle Absent
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-bold">
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          {stats.present} P
                        </span>
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
                          {stats.absent} A
                        </span>
                      </div>
                    </div>

                    {/* Single-Column Touch-Friendly Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {studentsInRoom.map((student) => (
                        <DigitalStudentCard
                          key={student.rollNo}
                          student={student}
                          onToggle={() => toggleAttendanceStatus(student.rollNo)}
                          onAnsScriptChange={(val) => updateAnsScriptNo(student.rollNo, val)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Sticky Live Action & Summary Bar */}
          <div className="sticky-action-bar fixed bottom-4 left-4 right-4 max-w-5xl mx-auto z-40 bg-white/95 backdrop-blur-md border border-slate-300 rounded-2xl p-3.5 shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs">
              <div className="font-bold text-slate-800 flex items-center gap-1.5">
                <DoorOpen className="w-4 h-4 text-indigo-700" />
                <span>
                  {selectedRoomFilter === 'ALL'
                    ? `All Rooms (${displayedRooms.length})`
                    : `Room ${selectedRoomFilter}`}
                </span>
              </div>
              <span className="text-slate-300">|</span>
              <div className="font-semibold text-slate-600">
                Allocated: <strong className="text-slate-900">{activeStats.total}</strong>
              </div>
              <span className="text-slate-300">|</span>
              <div className="font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Present: {activeStats.present}</span>
              </div>
              <span className="text-slate-300">|</span>
              <div className="font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                <XCircle className="w-3.5 h-3.5 text-rose-600" />
                <span>Absent: {activeStats.absent}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setReportRoomScope(selectedRoomFilter);
                  setIsReportOpen(true);
                }}
                className="text-xs h-9 px-3 gap-1.5 font-bold text-rose-700 dark:text-rose-400 border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950/40 touch-manipulation"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Absentees</span>
              </Button>

              <Button
                type="button"
                size="sm"
                disabled={isSubmittingAttendance}
                onClick={() => handleSubmitAttendance()}
                className="bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-sm transition-all touch-manipulation flex-1 sm:flex-initial"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{isSubmittingAttendance ? 'Submitting...' : 'Submit Attendance'}</span>
              </Button>
            </div>
          </div>

          {submittedBanner && (
            <div className="max-w-7xl mx-auto mt-2.5 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  Attendance submitted for <strong>{submittedBanner.roomsLabel}</strong> at {submittedBanner.submittedAt} —{' '}
                  <strong>{submittedBanner.presentCount} Present</strong>, <strong>{submittedBanner.absentCount} Absent</strong>.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSubmittedBanner(null)}
                className="text-[11px] font-bold underline opacity-80 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* ABSENT STUDENTS REVIEW & FINAL SUBMIT MODAL                               */}
      {/* ========================================================================= */}
      <Dialog open={isSubmitReviewOpen} onOpenChange={setIsSubmitReviewOpen}>
        <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[90vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl p-4 sm:p-6">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-xl shrink-0">
                <Save className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  Review Absent Students Before Submitting
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {reviewTargetRooms.length === 1
                    ? `Room ${reviewTargetRooms[0]}`
                    : `${reviewTargetRooms.length} Rooms`}{' '}
                  • {examTitle}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Summary Strip */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-center">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Total</div>
              <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white">{reviewStudents.length}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Present</div>
              <div className="text-base sm:text-lg font-black text-emerald-600 dark:text-emerald-400">{reviewPresentCount}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Absent</div>
              <div className="text-base sm:text-lg font-black text-rose-600 dark:text-rose-400">{reviewAbsentStudents.length}</div>
            </div>
          </div>

          {/* Interactive Absent Students List */}
          <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[120px]">
            {reviewAbsentStudents.length === 0 ? (
              <div className="py-8 px-4 text-center rounded-xl border border-dashed border-emerald-300 dark:border-emerald-800/70 bg-emerald-50/50 dark:bg-emerald-950/20 space-y-1.5">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto" />
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                  No students marked absent
                </div>
                <p className="text-xs text-emerald-700/80 dark:text-emerald-400/80">
                  All {reviewStudents.length} student(s) are marked Present. Press Submit to confirm.
                </p>
              </div>
            ) : (
              <>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 px-1">
                  Absent Students ({reviewAbsentStudents.length}) — Tap &ldquo;Mark Present&rdquo; to toggle
                </div>
                {reviewAbsentStudents.map((st) => (
                  <div
                    key={`${st.roomNo}-${st.rollNo}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl border border-rose-200/80 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-black text-xs px-2 py-0.5 rounded bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                          {st.rollNo}
                        </span>
                        <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-white truncate">
                          {st.name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {st.section && <span>Sec: {st.section}</span>}
                        {st.subject && <span>• {st.subject}</span>}
                        <span>• Room {st.roomNo} ({st.benchLabel} {st.position})</span>
                      </div>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => toggleAttendanceStatus(st.rollNo)}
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

          {submitError && (
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              {submitError}
            </div>
          )}

          {/* Submit Button Placed Below Absent List */}
          <DialogFooter className="flex-col-reverse sm:flex-row gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmittingAttendance}
              onClick={() => setIsSubmitReviewOpen(false)}
              className="h-10 text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 w-full sm:w-auto"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isSubmittingAttendance}
              onClick={handleConfirmSubmitAttendance}
              className="h-10 px-6 text-xs font-bold bg-[#1E2A5E] hover:bg-[#151D42] dark:bg-indigo-600 dark:hover:bg-indigo-700 text-white gap-1.5 w-full sm:w-auto touch-manipulation"
            >
              <Save className="w-3.5 h-3.5" />
              {isSubmittingAttendance ? 'Submitting...' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* ABSENTEES REPORT MODAL / DIALOG                                           */}
      {/* ========================================================================= */}
      <Dialog open={isReportOpen} onOpenChange={setIsReportOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 rounded-xl">
                <Users className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-slate-800 dark:text-white">
                  Absentees Report Generator
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  {collegeName} • {examTitle}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Scope Selector in Modal */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/50 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-600 dark:text-slate-300">Filter Scope:</span>
              <select
                value={reportRoomScope}
                onChange={(e) => setReportRoomScope(e.target.value)}
                className="text-xs font-bold text-slate-800 dark:text-white bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1 focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              >
                <option value="ALL">All Rooms in Session ({displayedRooms.length} Rooms)</option>
                {currentAllocation?.roomPlans?.map((r) => (
                  <option key={`rep-${r.roomId || r.roomNo}`} value={r.roomNo}>
                    Room No. {r.roomNo}
                  </option>
                ))}
              </select>
            </div>

            {/* Total Absentees Badge */}
            <div className="flex items-center gap-2">
              <span className="text-slate-500 dark:text-slate-400 font-semibold">Total Absentees:</span>
              <span className="px-2.5 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 font-black text-xs border border-rose-200 dark:border-rose-800">
                {absenteesList.length} Students
              </span>
            </div>
          </div>

          {/* Absentees Structured Table */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xs">
            <div className="bg-slate-100/90 dark:bg-slate-800/80 px-4 py-2 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Structured Candidate Table</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
                {dateWithDay} • {examTimings}
              </span>
            </div>

            {absenteesList.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="font-bold text-sm text-slate-800 dark:text-white">100% Attendance Recorded!</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  There are no candidates marked absent in this selection.
                </p>
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 sticky top-0 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 px-3 text-center w-12">#</th>
                      <th className="py-2 px-3">Student Name</th>
                      <th className="py-2 px-2 text-center w-16">Section</th>
                      <th className="py-2 px-3 font-mono">Roll No</th>
                      <th className="py-2 px-3">Subject</th>
                      <th className="py-2 px-2 text-center w-20">Room No</th>
                      <th className="py-2 px-2 text-center w-16">Bench</th>
                      <th className="py-2 px-3 text-center w-20">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {absenteesList.map((item, idx) => (
                      <tr key={item.rollNo} className="hover:bg-rose-50/40 dark:hover:bg-rose-950/30 transition-colors">
                        <td className="py-2 px-3 text-center font-bold text-slate-400 dark:text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">{item.name}</td>
                        <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-400">
                          {item.section}
                        </td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white">
                          {item.rollNo}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-600 dark:text-slate-400">{item.subject}</td>
                        <td className="py-2 px-2 text-center font-bold text-indigo-700 dark:text-indigo-400">
                          {item.roomNo}
                        </td>
                        <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-400">
                          {item.benchLabel}
                        </td>
                        <td className="py-2 px-3 text-center">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                            Absent
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Formatted Plain Text List Box (Sl No – Name – Section – Roll No – Subject – Status) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
              <span>Formatted List (Ready for WhatsApp / Notice Board)</span>
              <button
                type="button"
                onClick={handleCopyText}
                className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-800 dark:hover:text-indigo-300 font-bold flex items-center gap-1 cursor-pointer"
              >
                {copiedSuccess ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-emerald-700 dark:text-emerald-300">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Text</span>
                  </>
                )}
              </button>
            </div>
            <pre className="bg-slate-900 dark:bg-slate-950 text-slate-100 p-3.5 rounded-xl text-[11px] font-mono whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto border border-slate-800">
              {formattedAbsenteesText}
            </pre>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Generated: {new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyText}
                className="text-xs h-9 px-3 gap-1.5 font-bold"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy List</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                className="text-xs h-9 px-3 gap-1.5 font-bold text-emerald-700 border-emerald-300 hover:bg-emerald-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => window.print()}
                className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-3.5 gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Report</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// =========================================================================
// SUB-COMPONENTS
// =========================================================================

/**
 * Mode 1: Manual Printable Bench Row
 * Minimal plain black-and-white layout so every room fits strictly on 1 A4 Landscape page
 */
function ManualBenchRow({ bench }: { bench: PhysicalBench }) {
  const benchPrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
  const benchLabel = `${benchPrefix}${bench.benchNumber}`;

  return (
    <div className="flex items-stretch gap-1 border border-black p-0.5 print:p-[1px] print:gap-[2px] rounded-xs bg-white">
      {/* Bench Label Box */}
      <div className="w-8 sm:w-9 print:w-7 shrink-0 flex flex-col items-center justify-center border-r border-black pr-0.5 font-bold text-black select-none">
        <span className="text-[7px] print:text-[6px] uppercase tracking-tighter leading-none">BENCH</span>
        <span className="font-black text-[10.5px] print:text-[9px] leading-tight">{benchLabel}</span>
      </div>

      {/* Bench Seats */}
      <div className="flex-1 flex gap-1 print:gap-[2px] min-w-0">
        {bench.seats?.map((seat, sIdx) => {
          if (seat.isDisabled || (!seat.student && seat.isVacant)) {
            return (
              <div
                key={sIdx}
                className="flex-1 p-0.5 print:p-[1px] rounded-xs border border-black/40 text-center flex flex-col justify-center items-center min-w-0 text-black/50"
              >
                <span className="text-[8px] print:text-[7px] font-semibold tracking-wider italic leading-none">VACANT</span>
              </div>
            );
          }

          return (
            <div
              key={sIdx}
              className="flex-1 p-1 print:p-[1.5px] rounded-xs border border-black text-left flex flex-col justify-between min-w-0 bg-white leading-tight print:leading-[1.1]"
            >
              {/* Roll No. & Student Name */}
              <div className="font-black text-[10px] print:text-[8.5px] text-black leading-tight print:leading-none">
                {seat.student?.rollNo}
              </div>
              <div className="truncate text-[9px] print:text-[8px] font-bold text-black leading-tight print:leading-tight">
                {seat.student?.name}
              </div>

              {/* Plain Labels: Booklet No: & Sign: (no underline strokes) */}
              <div className="mt-0.5 pt-0.5 print:mt-[1px] print:pt-[1px] border-t border-black/40 text-[8px] print:text-[7px] text-black space-y-0.5 print:space-y-0">
                <div className="font-semibold leading-tight print:leading-[1.15]">Booklet No:</div>
                <div className="font-semibold leading-tight print:leading-[1.15]">Sign:</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Mode 2: Interactive Bench Card (Web Grid View)
 */
function InteractiveBenchCard({
  bench,
  attendanceState,
  onToggle,
  onAnsScriptChange,
}: {
  bench: PhysicalBench;
  attendanceState: Record<string, AttendanceStudentState>;
  onToggle: (rollNo: string) => void;
  onAnsScriptChange: (rollNo: string, val: string) => void;
}) {
  const benchPrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
  const benchLabel = `${benchPrefix}${bench.benchNumber}`;

  return (
    <div className="flex items-stretch gap-2 bg-slate-50/80 dark:bg-slate-800/40 p-2 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
      {/* Bench Indicator */}
      <div className="w-11 shrink-0 bg-white dark:bg-slate-800 rounded-lg flex flex-col items-center justify-center font-headline font-bold text-xs text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 py-1">
        <span className="text-[9px] uppercase text-slate-400 dark:text-slate-500 font-semibold tracking-wide">BENCH</span>
        <span className="font-black text-sm">{benchLabel}</span>
      </div>

      {/* Bench Seats */}
      <div className="flex-1 flex gap-2 min-w-0">
        {bench.seats?.map((seat, sIdx) => {
          const posLabel =
            seat.position === 'SIDE_A' ? 'Side A' : seat.position === 'SIDE_B' ? 'Side B' : 'Center';

          if (!seat.student) {
            return (
              <div
                key={sIdx}
                className="flex-1 p-2 rounded-lg border border-dashed border-slate-200 dark:border-slate-700 bg-white/60 dark:bg-slate-800/40 text-center flex flex-col justify-center items-center select-none"
              >
                <span className="text-[9px] uppercase text-slate-400 dark:text-slate-500 font-bold">{posLabel}</span>
                <span className="text-[10px] italic text-slate-400 dark:text-slate-500 font-medium">Vacant</span>
              </div>
            );
          }

          const roll = seat.student.rollNo;
          const curState = attendanceState[roll] || {
            rollNo: roll,
            name: seat.student.name,
            section: seat.student.section,
            subject: seat.subjectName,
            status: 'Present',
            ansScriptNo: '',
          };

          const isAbsent = curState.status === 'Absent';

          return (
            <div
              key={sIdx}
              onClick={() => onToggle(roll)}
              className={cn(
                "flex-1 p-2 rounded-xl border transition-all cursor-pointer select-none flex flex-col justify-between min-w-0",
                isAbsent
                  ? "bg-rose-50/90 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 shadow-xs ring-1 ring-rose-300 dark:ring-rose-800"
                  : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-emerald-300 dark:hover:border-emerald-600 hover:shadow-xs"
              )}
            >
              <div>
                <div className="flex items-center justify-between text-[10px] font-bold mb-1">
                  <span className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-bold">
                    {posLabel}
                  </span>
                  <span
                    className={cn(
                      "px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase tracking-wider",
                      isAbsent
                        ? "bg-rose-600 text-white"
                        : "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    )}
                  >
                    {isAbsent ? 'Absent' : 'Present'}
                  </span>
                </div>

                <div className="font-headline font-black text-xs text-slate-900 dark:text-white tracking-tight">
                  {roll}
                </div>
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 truncate" title={seat.student.name}>
                  {seat.student.name}
                </div>
                <div className="text-[9px] text-slate-500 dark:text-slate-400 font-medium truncate">
                  {seat.subjectName}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Mode 2: Mobile / Compact Student Card (Single-Column Touch Friendly)
 */
function DigitalStudentCard({
  student,
  onToggle,
  onAnsScriptChange,
}: {
  student: AttendanceStudentState;
  onToggle: () => void;
  onAnsScriptChange: (val: string) => void;
}) {
  const isAbsent = student.status === 'Absent';

  return (
    <div
      onClick={onToggle}
      className={cn(
        "p-3 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-2 shadow-2xs select-none",
        isAbsent
          ? "bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 ring-1 ring-rose-300 dark:ring-rose-800"
          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-0.5 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono font-black text-sm text-slate-900 dark:text-white">{student.rollNo}</span>
            <span className="text-[10px] font-extrabold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-1.5 py-0.2 rounded">
              {student.benchLabel} ({student.position})
            </span>
          </div>
          <div className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate">{student.name}</div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium">
            {student.subject} • Sec {student.section}
          </div>
        </div>

        {/* Present / Absent Button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
          className={cn(
            "px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer shrink-0",
            isAbsent
              ? "bg-rose-600 text-white hover:bg-rose-700"
              : "bg-emerald-600 text-white hover:bg-emerald-700"
          )}
        >
          {isAbsent ? (
            <>
              <XCircle className="w-3.5 h-3.5" />
              <span>Absent</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Present</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}

