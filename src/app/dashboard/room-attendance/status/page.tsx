"use client";

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useAllotment } from '@/lib/allotment-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import {
  getAllAttendanceSubmissions,
  fetchAttendanceSubmissionsFromCloud,
  saveAttendanceSubmission,
} from '@/lib/invigilator-portal-service';
import { supabase } from '@/lib/supabase';
import { RoomAttendanceSubmission, StudentAttendanceRecord } from '@/lib/invigilator-portal-types';
import {
  buildAttendanceExamGroups,
  pickDefaultActiveSession,
  buildSessionRoomRows,
  AttendanceExamGroup,
  AttendanceSessionItem,
} from '@/lib/room-attendance-sync';
import {
  generateAttendanceStatusPdf,
  RoomStatusReportItem,
  AttendanceEditReportItem,
} from '@/lib/attendance-status-pdf-service';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  BarChart2,
  FileText,
  Download,
  Search,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Eye,
  DoorOpen,
  Users,
  Calendar,
  Smartphone,
  UserCheck,
  FileSpreadsheet,
  BookOpen,
  ArrowRight,
  UserX,
  PencilLine,
  AlertCircle,
  ArrowLeftRight,
} from 'lucide-react';

export default function AttendanceStatusPage() {
  const { user, profile } = useAuth();
  const { activeAllotment, savedAllotments, invigilators, signatory, pdfPaletteId } = useAllotment();
  const { allocations } = useStudentSeating();
  const { toast } = useToast();

  const [selectedExamName, setSelectedExamName] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [submissions, setSubmissions] = useState<RoomAttendanceSubmission[]>([]);
  const [attendanceEdits, setAttendanceEdits] = useState<AttendanceEditReportItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedSub, setSelectedSub] = useState<RoomAttendanceSubmission | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Edit Attendance Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editRoomNo, setEditRoomNo] = useState('');
  const [editStudentRoll, setEditStudentRoll] = useState('');
  const [editTargetStatus, setEditTargetStatus] = useState<'Present' | 'Absent'>('Present');
  const [editReason, setEditReason] = useState('');
  const [editReasonError, setEditReasonError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Edit Attendance Confirmation Popup State
  const [editResultModal, setEditResultModal] = useState<{
    open: boolean;
    success: boolean;
    message: string;
  }>({ open: false, success: true, message: '' });

  // Institution Info
  const institutionName =
    profile?.institution_name?.trim() ||
    activeAllotment?.examinations?.[0]?.college?.trim() ||
    'DUTYFLOW EXAMINATIONS INSTITUTION';

  // Build exam groups & chronologically ordered sessions from Seating Allocations + Room Allocations
  const examGroups: AttendanceExamGroup[] = useMemo(() => {
    return buildAttendanceExamGroups(allocations, activeAllotment, savedAllotments);
  }, [allocations, activeAllotment, savedAllotments]);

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

  const selectedSession: AttendanceSessionItem | null = useMemo(() => {
    if (availableSessions.length === 0) return null;
    if (selectedSessionId) {
      const found = availableSessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    return pickDefaultActiveSession(availableSessions);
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

  const handleExamChange = (examName: string) => {
    setSelectedExamName(examName);
    const group = examGroups.find((g) => g.examName === examName);
    const defaultSess = group ? pickDefaultActiveSession(group.sessions) : null;
    setSelectedSessionId(defaultSess?.id || '');
    setSearchQuery('');
  };

  const handleSessionChange = (sessionId: string) => {
    setSelectedSessionId(sessionId);
    setSearchQuery('');
  };

  const examName = selectedSession?.examName || 'Examination';
  const examDate = selectedSession?.formattedDate || selectedSession?.date || '';
  const examTimings = selectedSession?.formattedTimings || '';

  // Load attendance edit audit entries for the selected session
  const loadAttendanceEdits = async (sessId?: string) => {
    const activeSessId = sessId ?? selectedSession?.id ?? '';
    if (!user?.id || !activeSessId) {
      setAttendanceEdits([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/attendance-edits?userId=${encodeURIComponent(user.id)}&sessionId=${encodeURIComponent(activeSessId)}&_t=${Date.now()}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        if (json.success && Array.isArray(json.edits)) {
          setAttendanceEdits(json.edits);
        }
      }
    } catch (_) {}
  };

  // Load submissions directly from Supabase + Realtime
  const loadSubmissions = async () => {
    setIsRefreshing(true);
    if (user?.id) {
      const cloudList = await fetchAttendanceSubmissionsFromCloud(user.id);
      setSubmissions(cloudList);
      await loadAttendanceEdits();
    } else {
      setSubmissions(getAllAttendanceSubmissions());
    }
    setIsRefreshing(false);
  };

  useEffect(() => {
    if (selectedSession?.id) {
      loadAttendanceEdits(selectedSession.id);
    } else {
      setAttendanceEdits([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSession?.id, user?.id]);

  useEffect(() => {
    loadSubmissions();
    const handleUpdate = () => setSubmissions(getAllAttendanceSubmissions());
    window.addEventListener('dutyflow:attendance-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (user?.id) {
      channel = supabase
        .channel(`admin_status_att_${user.id}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'saved_allotments', filter: `user_id=eq.${user.id}` },
          () => {
            loadSubmissions();
          }
        )
        .subscribe();
    }

    return () => {
      window.removeEventListener('dutyflow:attendance-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      if (channel) supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // Submissions scoped strictly to the selected session (latest submission per room wins)
  const sessionSubmissions = useMemo(() => {
    if (!selectedSession) return [];
    return submissions.filter((sub) => {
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
      return Boolean(matchesSessionId || matchesDateAndTime);
    });
  }, [submissions, selectedSession]);

  // Submission map by roomNo (first/newest match per room)
  const subMap = useMemo(() => {
    const map = new Map<string, RoomAttendanceSubmission>();
    for (const s of sessionSubmissions) {
      const key = String(s.roomNo).trim();
      if (!map.has(key)) {
        map.set(key, s);
      }
    }
    return map;
  }, [sessionSubmissions]);

  // Combined master room status list across all allocated rooms in the selected session
  const roomStatusItems: (RoomStatusReportItem & { isInvigilatorAssigned: boolean })[] = useMemo(() => {
    if (!selectedSession) return [];
    const baseRows = buildSessionRoomRows(selectedSession);

    return baseRows.map((row) => {
      const sub = subMap.get(row.roomNo);
      const invigilator = row.isInvigilatorAssigned
        ? row.invigilator
        : sub?.invigilatorName || 'Unassigned';

      const totalStudents = row.studentCount || sub?.totalStudents || 0;
      const presentCount = sub ? sub.presentCount : 0;
      const absentCount = sub ? sub.absentCount : 0;
      const source = (sub?.source as RoomStatusReportItem['source']) || (sub ? 'Invigilator' : 'Pending');
      const status = sub ? 'Completed' : 'Pending';

      return {
        roomNo: row.roomNo,
        invigilator,
        isInvigilatorAssigned: row.isInvigilatorAssigned || Boolean(sub?.invigilatorName),
        subject: row.subject || sub?.subjectName || 'Prescribed Subjects',
        totalStudents,
        presentCount,
        absentCount,
        source,
        status,
        submittedAt: sub?.submittedAt,
      };
    });
  }, [selectedSession, subMap]);

  // Filtered rooms (Room No, Invigilator, Subject, Collection Source, Status)
  const filteredRooms = useMemo(() => {
    if (!searchQuery.trim()) return roomStatusItems;
    const q = searchQuery.toLowerCase().trim();
    return roomStatusItems.filter((r) => {
      const sourceLabel =
        r.source === 'Invigilator'
          ? 'submitted via invigilator portal'
          : r.source === 'Admin'
            ? 'submitted via admin floor walk'
            : r.source === 'Manual'
              ? 'submitted via manual'
              : 'pending collection';
      return (
        r.roomNo.toLowerCase().includes(q) ||
        `room ${r.roomNo}`.toLowerCase().includes(q) ||
        r.invigilator.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q) ||
        r.source.toLowerCase().includes(q) ||
        sourceLabel.includes(q) ||
        r.status.toLowerCase().includes(q)
      );
    });
  }, [roomStatusItems, searchQuery]);

  // Summary Metrics for selected session
  const summaryMetrics = useMemo(() => {
    const totalRooms = roomStatusItems.length;
    let completedRooms = 0;
    let pendingRooms = 0;
    let totalStrength = 0;
    let totalPresent = 0;
    let totalAbsent = 0;

    const invigilatorsSet = new Set<string>();

    roomStatusItems.forEach((item) => {
      if (item.isInvigilatorAssigned && item.invigilator && item.invigilator !== 'Unassigned') {
        invigilatorsSet.add(item.invigilator);
      }
      totalStrength += item.totalStudents;
      if (item.status === 'Completed') {
        completedRooms++;
        totalPresent += item.presentCount;
        totalAbsent += item.absentCount;
      } else {
        pendingRooms++;
      }
    });

    const markedTotal = totalPresent + totalAbsent;
    const attendancePercentage =
      markedTotal > 0 ? Math.round((totalPresent / markedTotal) * 100) : 0;

    return {
      totalRooms,
      completedRooms,
      pendingRooms,
      invigilatorsAllocated: invigilatorsSet.size,
      totalStrength,
      totalPresent,
      totalAbsent,
      attendancePercentage,
    };
  }, [roomStatusItems]);

  // Edit Attendance Modal helpers
  const editRoomCard = useMemo(
    () => roomStatusItems.find((r) => r.roomNo === editRoomNo) || null,
    [roomStatusItems, editRoomNo]
  );

  const editRoomRequestedBy = editRoomCard?.invigilator || '';

  const editRoomStudents = useMemo(() => {
    if (!editRoomNo || !selectedSession) return [];
    const sub = subMap.get(editRoomNo);
    const list: {
      rollNo: string;
      name: string;
      section: string;
      subject: string;
      bench: string;
      status: 'Present' | 'Absent';
    }[] = [];

    if (sub?.records && sub.records.length > 0) {
      for (const r of sub.records) {
        list.push({
          rollNo: r.registerNumber,
          name: r.studentName,
          section: r.section || '',
          subject: r.subject || sub.subjectName || '',
          bench: r.benchNumber || '—',
          status: r.status === 'Absent' ? 'Absent' : 'Present',
        });
      }
      return list;
    }

    // Fallback to seating plan students if room has not been submitted yet
    const rp = selectedSession.allocation?.roomPlans?.find(
      (p) => String(p.roomNo).trim() === editRoomNo
    );
    if (rp) {
      for (const b of rp.benches || []) {
        const prefix = b.side === 'LEFT' ? 'L' : b.side === 'MIDDLE' ? 'M' : 'R';
        for (const seat of b.seats || []) {
          if (seat?.student?.rollNo) {
            list.push({
              rollNo: seat.student.rollNo,
              name: seat.student.name || 'Student',
              section: seat.student.section || '',
              subject: seat.subjectName || editRoomCard?.subject || '',
              bench: `${prefix}${b.benchNumber}`,
              status: 'Present',
            });
          }
        }
      }
    }
    return list;
  }, [editRoomNo, selectedSession, subMap, editRoomCard]);

  const selectedEditStudent = useMemo(
    () => editRoomStudents.find((s) => s.rollNo === editStudentRoll) || null,
    [editRoomStudents, editStudentRoll]
  );

  useEffect(() => {
    if (selectedEditStudent) {
      setEditTargetStatus(selectedEditStudent.status === 'Present' ? 'Absent' : 'Present');
    }
  }, [selectedEditStudent]);

  const resolveInvigilatorEmail = (name: string): string | undefined => {
    const target = (name || '').trim().toLowerCase();
    if (!target) return undefined;
    const pools = [
      ...(invigilators || []),
      ...(activeAllotment?.invigilators || []),
      ...savedAllotments.flatMap((a) => a?.invigilators || []),
      ...(Array.isArray((profile as any)?.invigilator_directory) ? (profile as any).invigilator_directory : []),
    ];
    const match = pools.find((i: any) => String(i?.name || '').trim().toLowerCase() === target);
    return match?.email ? String(match.email).trim() : undefined;
  };

  const handleOpenEditModal = () => {
    setEditRoomNo(roomStatusItems[0]?.roomNo || '');
    setEditStudentRoll('');
    setEditReason('');
    setEditReasonError(null);
    setIsEditModalOpen(true);
  };

  const handleSubmitAttendanceEdit = async () => {
    if (!selectedSession || !editRoomNo || !selectedEditStudent) {
      toast({
        variant: 'destructive',
        title: 'Incomplete Selection',
        description: 'Please select a room and student first.',
      });
      return;
    }

    const trimmedReason = editReason.trim();
    if (!trimmedReason) {
      setEditReasonError('Enter reason');
      return;
    }
    setEditReasonError(null);
    setIsSavingEdit(true);

    try {
      const initialStatus = selectedEditStudent.status;
      const finalStatus = editTargetStatus;
      const existingSub = subMap.get(editRoomNo);
      const now = new Date();

      const updatedRecords: StudentAttendanceRecord[] = editRoomStudents.map((st) => {
        const existingRec = existingSub?.records?.find((r) => r.registerNumber === st.rollNo);
        const nextStatus = st.rollNo === selectedEditStudent.rollNo ? finalStatus : st.status;
        return {
          registerNumber: st.rollNo,
          studentName: st.name,
          section: st.section,
          benchNumber: st.bench,
          position: existingRec?.position || 'Center',
          status: nextStatus,
          subject: st.subject,
          markedAt: st.rollNo === selectedEditStudent.rollNo ? now.toISOString() : existingRec?.markedAt,
        };
      });

      const presentCount = updatedRecords.filter((r) => r.status === 'Present').length;
      const absentCount = updatedRecords.filter((r) => r.status === 'Absent').length;

      const updatedSubmission: RoomAttendanceSubmission = existingSub
        ? {
            ...existingSub,
            presentCount,
            absentCount,
            records: updatedRecords,
          }
        : {
            id: `sub-edit-${selectedSession.id}-${editRoomNo}-${Date.now()}`,
            dutyId: `duty-edit-${selectedSession.id}-${editRoomNo}`,
            examinationId: selectedSession.id,
            examName,
            subjectName: editRoomCard?.subject || selectedSession.subjects.join(', ') || 'Examination',
            date: selectedSession.date || examDate,
            sessionTime: examTimings,
            roomNo: editRoomNo,
            invigilatorId: user?.id || 'admin-edit',
            invigilatorName: editRoomRequestedBy || 'Allocated Invigilator',
            totalStudents: updatedRecords.length,
            presentCount,
            absentCount,
            submittedAt: now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }),
            submittedTimestamp: now.toISOString(),
            isLocked: true,
            source: 'Admin',
            records: updatedRecords,
          };

      saveAttendanceSubmission(updatedSubmission, user?.id);

      const invigilatorEmail = resolveInvigilatorEmail(editRoomRequestedBy);
      const auditRes = await fetch('/api/attendance-edits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user?.id || '',
          sessionId: selectedSession.id,
          examName,
          examDate,
          sessionTime: examTimings,
          roomNo: editRoomNo,
          bench: selectedEditStudent.bench,
          studentName: selectedEditStudent.name,
          rollNo: selectedEditStudent.rollNo,
          section: selectedEditStudent.section,
          subject: selectedEditStudent.subject,
          initialStatus,
          finalStatus,
          reason: trimmedReason,
          requestedBy: editRoomRequestedBy || 'Allocated Invigilator',
          requestedByEmail: invigilatorEmail,
        }),
      });
      const auditJson = await auditRes.json().catch(() => null);

      await loadSubmissions();
      await loadAttendanceEdits(selectedSession.id);

      setIsEditModalOpen(false);
      setEditResultModal({
        open: true,
        success: true,
        message: 'Edited Attendance Submitted',
      });
    } catch (err: any) {
      setEditResultModal({
        open: true,
        success: false,
        message: err?.message || 'Failed to save attendance edit. Please try again.',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  // PDF Export (exports exact filtered/selected session's rooms & submissions)
  const handleGeneratePdfReport = async () => {
    if (!selectedSession || filteredRooms.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nothing to Export',
        description: 'Select a session with rooms before generating a PDF report.',
      });
      return;
    }

    setIsGeneratingPdf(true);
    try {
      const filteredRoomSet = new Set(filteredRooms.map((r) => r.roomNo));
      const filteredSubs = sessionSubmissions.filter((s) =>
        filteredRoomSet.has(String(s.roomNo).trim())
      );

      await generateAttendanceStatusPdf({
        institutionName,
        examName,
        dateStr: examDate,
        sessionTime: examTimings,
        items: filteredRooms,
        submissions: filteredSubs,
        edits: attendanceEdits,
        signatory,
        paletteId: pdfPaletteId,
      });
      toast({
        title: 'PDF Report Generated',
        description: `Downloaded Attendance Status report for ${examDate} (${filteredRooms.length} rooms).`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: err.message || 'Could not generate PDF report.',
      });
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // CSV Export (exports exact filtered/selected session's rows)
  const handleDownloadCsv = () => {
    if (!selectedSession || filteredRooms.length === 0) {
      toast({
        variant: 'destructive',
        title: 'Nothing to Export',
        description: 'No rooms match the current session or filter.',
      });
      return;
    }

    const headers = [
      'Room No',
      'Allocated Invigilator',
      'Subject',
      'Total Students',
      'Present',
      'Absent',
      'Collection Source',
      'Completion Status',
    ];

    const rows = filteredRooms.map((r) => {
      const sourceText =
        r.source === 'Invigilator'
          ? 'Submitted via Invigilator Portal'
          : r.source === 'Admin'
            ? 'Submitted via Admin Floor Walk'
            : r.source === 'Manual'
              ? 'Submitted via Manual'
              : 'Pending Collection';
      return [
        `"Room ${r.roomNo}"`,
        `"${r.invigilator}"`,
        `"${r.subject}"`,
        r.totalStudents,
        r.status === 'Completed' ? r.presentCount : 0,
        r.status === 'Completed' ? r.absentCount : 0,
        `"${sourceText}"`,
        `"${r.status}"`,
      ];
    });

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `DutyFlow_Attendance_Status_${selectedSession.date || examDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    toast({
      title: 'CSV Exported',
      description: `Exported ${filteredRooms.length} room records for ${examDate}.`,
    });
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-20 max-w-7xl mx-auto">

      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 rounded-xl shrink-0">
            <BarChart2 className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-headline text-2xl font-black tracking-tight text-slate-800 dark:text-white">
                Attendance Status
              </h1>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 self-end sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={loadSubmissions}
            disabled={isRefreshing}
            className="text-xs h-9 px-3 gap-1.5 font-bold text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", isRefreshing && "animate-spin")} />
            <span>Refresh</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handleGeneratePdfReport}
            disabled={isGeneratingPdf || !selectedSession || filteredRooms.length === 0}
            className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-sm"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isGeneratingPdf ? 'Generating PDF...' : 'Generate Report (PDF)'}</span>
          </Button>
        </div>
      </div>

      {/* Automatic Summary Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        {/* Total Rooms */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Total Rooms</span>
            <DoorOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white">
            {summaryMetrics.totalRooms}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            <strong className="text-emerald-700 dark:text-emerald-400 font-bold">{summaryMetrics.completedRooms}</strong> Completed • {summaryMetrics.pendingRooms} Pending
          </div>
        </div>

        {/* Invigilators Allocated */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Invigilators</span>
            <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white">
            {summaryMetrics.invigilatorsAllocated}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Allocated Faculty Duties
          </div>
        </div>

        {/* Total Student Strength */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
            <span>Total Strength</span>
            <Users className="w-4 h-4 text-purple-600 dark:text-purple-400" />
          </div>
          <div className="text-2xl font-black font-mono text-slate-900 dark:text-white">
            {summaryMetrics.totalStrength}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Candidates Scheduled
          </div>
        </div>

        {/* Number of Present Students */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
            <span>Total Present</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="text-2xl font-black font-mono text-emerald-950 dark:text-emerald-200">
            {summaryMetrics.totalPresent}
          </div>
          <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
            {summaryMetrics.attendancePercentage}% Attendance Rate
          </div>
        </div>

        {/* Number of Absent Students */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-2xs space-y-1 col-span-2 sm:col-span-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center justify-between">
            <span>Total Absent</span>
            <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="text-2xl font-black font-mono text-rose-950 dark:text-rose-200">
            {summaryMetrics.totalAbsent}
          </div>
          <div className="text-[11px] text-rose-700 dark:text-rose-400 font-bold">
            {summaryMetrics.totalAbsent > 0
              ? `${summaryMetrics.totalAbsent} Candidates Absent`
              : summaryMetrics.completedRooms > 0
                ? '100% Present'
                : '0 Absent'}
          </div>
        </div>
      </div>

      {/* Central Rooms Status Table Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
        {/* Table Toolbar with Cascading Examination & Session Dropdowns */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="relative w-full lg:w-72 shrink-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by Room, Invigilator, Source..."
              className="pl-9 text-xs h-9 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
            />
          </div>

          {examGroups.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 lg:justify-end">
              {/* Dropdown 1: Select Examination (Sky/Cyan #0284C7 Accent) */}
              <div className="flex items-center gap-2 min-w-[200px] rounded-xl px-2.5 py-1.5 bg-sky-50/60 dark:bg-sky-950/20 border border-[#0284C7]/35 dark:border-sky-700/60">
                <BookOpen className="w-3.5 h-3.5 text-[#0284C7] dark:text-sky-400 shrink-0 hidden sm:block" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0284C7] dark:text-sky-400 shrink-0">
                  Exam:
                </span>
                <Select
                  value={selectedExamGroup?.examName || ''}
                  onValueChange={handleExamChange}
                >
                  <SelectTrigger className="h-9 text-xs font-semibold bg-white dark:bg-slate-900 border-2 border-[#0284C7]/60 dark:border-sky-600/70 text-slate-900 dark:text-white min-w-[200px] focus:ring-[#0284C7]/30">
                    <SelectValue placeholder="Select Examination..." />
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

              {/* Dropdown 2: Select Examination Session (Rose/Coral #E11D48 Contrast Accent) */}
              <div className="flex items-center gap-2 min-w-[260px] max-w-md rounded-xl px-2.5 py-1.5 bg-rose-50/60 dark:bg-rose-950/20 border border-[#E11D48]/35 dark:border-rose-700/60">
                <Calendar className="w-3.5 h-3.5 text-[#E11D48] dark:text-rose-400 shrink-0 hidden sm:block" />
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#E11D48] dark:text-rose-400 shrink-0">
                  Session:
                </span>
                <Select
                  value={selectedSession?.id || ''}
                  onValueChange={handleSessionChange}
                  disabled={availableSessions.length === 0}
                >
                  <SelectTrigger className="h-9 text-xs font-semibold bg-white dark:bg-slate-900 border-2 border-[#E11D48]/60 dark:border-rose-600/70 text-slate-900 dark:text-white focus:ring-[#E11D48]/30">
                    <SelectValue placeholder="Select Examination Session..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-80">
                    {availableSessions.map((sess, idx) => {
                      const subjPreview =
                        sess.subjects.length > 0 ? ` • ${sess.subjects.join(', ')}` : '';
                      return (
                        <SelectItem key={sess.id} value={sess.id} className="text-xs">
                          <span className="font-bold text-indigo-700 dark:text-indigo-400 mr-1.5">
                            S{idx + 1}:
                          </span>
                          <span className="font-semibold">{sess.formattedDate}</span>
                          <span className="text-slate-400 mx-1">•</span>
                          <span>{sess.formattedTimings}</span>
                          {sess.sessionPeriod !== 'General' && (
                            <span className="text-slate-400 ml-1">({sess.sessionPeriod})</span>
                          )}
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

        {/* Empty State or Table */}
        {examGroups.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="mx-auto w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <DoorOpen className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No Seating Allocations Found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Generate seating allocations for an examination first. Live attendance status across Invigilator Portal, Admin Floor Walk, and Manual Entry will appear here.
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
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 text-center w-12">#</th>
                  <th className="py-3 px-4">Room No</th>
                  <th className="py-3 px-4">Allocated Invigilator</th>
                  <th className="py-3 px-4">Subject</th>
                  <th className="py-3 px-3 text-center">Strength</th>
                  <th className="py-3 px-3 text-center">Present</th>
                  <th className="py-3 px-3 text-center">Absent</th>
                  <th className="py-3 px-4 text-center">Collection Source</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Roster</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-slate-400 dark:text-slate-500 font-medium">
                      No examination rooms found matching your search.
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((item, idx) => {
                    const sub = subMap.get(item.roomNo);

                    return (
                      <tr key={item.roomNo} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4 text-center font-bold text-slate-400 dark:text-slate-500">
                          {idx + 1}
                        </td>

                        {/* Room No */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-lg bg-[#1E2A5E] text-white flex items-center justify-center font-mono font-bold text-xs shrink-0">
                              {item.roomNo}
                            </div>
                            <span className="font-headline font-bold text-slate-900 dark:text-white text-sm">
                              Room {item.roomNo}
                            </span>
                          </div>
                        </td>

                        {/* Invigilator */}
                        <td className="py-3.5 px-4">
                          {item.isInvigilatorAssigned ? (
                            <span className="font-bold text-slate-800 dark:text-slate-200">
                              {item.invigilator}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                              <UserX className="w-3.5 h-3.5" />
                              Unassigned
                            </span>
                          )}
                        </td>

                        {/* Subject */}
                        <td className="py-3.5 px-4 font-medium text-slate-600 dark:text-slate-400">
                          {item.subject}
                        </td>

                        {/* Total Strength */}
                        <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-900 dark:text-white">
                          {item.totalStudents}
                        </td>

                        {/* Present */}
                        <td className="py-3.5 px-3 text-center">
                          <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full text-xs">
                            {item.status === 'Completed' ? item.presentCount : '—'}
                          </span>
                        </td>

                        {/* Absent */}
                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={cn(
                              "font-mono font-bold px-2 py-0.5 rounded-full text-xs",
                              item.status === 'Completed' && item.absentCount > 0
                                ? "text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800"
                                : "text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800"
                            )}
                          >
                            {item.status === 'Completed' ? item.absentCount : '—'}
                          </span>
                        </td>

                        {/* Collection Source Indicator */}
                        <td className="py-3.5 px-4 text-center">
                          {item.source === 'Invigilator' ? (
                            <Badge className="bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-[10px] font-bold gap-1">
                              <UserCheck className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                              Submitted via Invigilator Portal
                            </Badge>
                          ) : item.source === 'Admin' ? (
                            <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 text-[10px] font-bold gap-1">
                              <Smartphone className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              Submitted via Admin Floor Walk
                            </Badge>
                          ) : item.source === 'Manual' ? (
                            <Badge className="bg-purple-50 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800 text-[10px] font-bold gap-1">
                              <FileSpreadsheet className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                              Submitted via Manual
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-slate-400 dark:text-slate-500 border-slate-300 dark:border-slate-700 text-[10px]">
                              Pending Collection
                            </Badge>
                          )}
                        </td>

                        {/* Status */}
                        <td className="py-3.5 px-4 text-center">
                          {item.status === 'Completed' ? (
                            <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 font-bold text-[10px] gap-1">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              Completed
                            </Badge>
                          ) : (
                            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 rounded-full">
                              Pending
                            </span>
                          )}
                        </td>

                        {/* View Roster Action */}
                        <td className="py-3.5 px-4 text-right">
                          {sub ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setSelectedSub(sub)}
                              className="text-xs h-8 px-2.5 gap-1 font-bold text-indigo-700 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border-indigo-200 dark:border-indigo-800"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Roster</span>
                            </Button>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500 text-[11px] italic">No submission</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Section 3: ATTENDANCE EDIT REQUESTED (Always visible on-screen) */}
      {selectedSession && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-[#1B365D] text-white flex items-center justify-between gap-2">
            <h2 className="font-headline font-black text-xs sm:text-sm uppercase tracking-wider">
              3. ATTENDANCE EDIT REQUESTED ({attendanceEdits.length} Candidates)
            </h2>
            <Badge className="bg-white/15 text-white border-white/25 text-[10px] font-bold">
              Audit Logged
            </Badge>
          </div>
          {attendanceEdits.length === 0 ? (
            <div className="px-4 py-5 text-xs text-slate-500 dark:text-slate-400 font-medium">
              No edit requested.
            </div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[10.5px] uppercase font-bold text-slate-600 dark:text-slate-300">
                <tr>
                  <th className="py-2.5 px-3 text-center w-10">#</th>
                  <th className="py-2.5 px-3">Student Name</th>
                  <th className="py-2.5 px-2 text-center">Section</th>
                  <th className="py-2.5 px-2.5 text-center">Roll No.</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-2.5 text-center">Room No.</th>
                  <th className="py-2.5 px-2.5 text-left">Invigilator</th>
                  <th className="py-2.5 px-2.5 text-center">Initial Status</th>
                  <th className="py-2.5 px-2.5 text-center">Final Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {attendanceEdits.map((ed, idx) => (
                  <React.Fragment key={ed.id}>
                    <tr className="bg-white dark:bg-slate-900">
                      <td className="py-2.5 px-3 text-center font-bold text-slate-500">{idx + 1}</td>
                      <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">{ed.studentName}</td>
                      <td className="py-2.5 px-2 text-center font-semibold text-slate-600 dark:text-slate-300">{ed.section || '—'}</td>
                      <td className="py-2.5 px-2.5 text-center font-mono font-bold text-slate-900 dark:text-white">{ed.rollNo}</td>
                      <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{ed.subject || '—'}</td>
                      <td className="py-2.5 px-2.5 text-center font-bold text-slate-800 dark:text-slate-200">Room {ed.roomNo}</td>
                      <td className="py-2.5 px-2.5 text-left font-semibold text-slate-700 dark:text-slate-300">{ed.requestedBy || '—'}</td>
                      <td className="py-2.5 px-2.5 text-center">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                            ed.initialStatus === 'Present'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                          )}
                        >
                          {ed.initialStatus}
                        </span>
                      </td>
                      <td className="py-2.5 px-2.5 text-center">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[10px] font-bold border',
                            ed.finalStatus === 'Present'
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                          )}
                        >
                          {ed.finalStatus}
                        </span>
                      </td>
                    </tr>
                    <tr className="bg-slate-50/80 dark:bg-slate-800/40">
                      <td colSpan={9} className="py-1.5 px-6 text-[11px] text-slate-700 dark:text-slate-300 italic">
                        <strong className="not-italic font-bold text-slate-900 dark:text-white mr-1">Reason:</strong>
                        {ed.reason}
                      </td>
                    </tr>
                  </React.Fragment>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}

      {/* Bottom Edit Attendance Button */}
      {selectedSession && roomStatusItems.length > 0 && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            onClick={handleOpenEditModal}
            className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-10 px-6 rounded-xl gap-2 shadow-md cursor-pointer"
          >
            <PencilLine className="w-4 h-4" />
            <span>Edit Attendance</span>
          </Button>
        </div>
      )}

      {/* Edit Attendance Modal */}
      <Dialog open={isEditModalOpen} onOpenChange={setIsEditModalOpen}>
        <DialogContent className="sm:max-w-lg w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 flex items-center justify-center shrink-0">
                <PencilLine className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="font-headline text-base font-bold text-slate-900 dark:text-white">
                  Edit Attendance
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  All edits are audit-logged and emailed to the allocated invigilator.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            {/* 1. Select Room No. */}
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Select Room No.
              </Label>
              <Select
                value={editRoomNo}
                onValueChange={(val) => {
                  setEditRoomNo(val);
                  setEditStudentRoll('');
                }}
              >
                <SelectTrigger className="h-10 text-xs font-semibold bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700">
                  <SelectValue placeholder="Choose room..." />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {roomStatusItems.map((r) => (
                    <SelectItem key={r.roomNo} value={r.roomNo} className="text-xs">
                      Room {r.roomNo} ({r.totalStudents} Students)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 2. Edit Requested By (Auto-populated Read-only) */}
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Edit Requested By
              </Label>
              <Input
                value={editRoomRequestedBy || 'Select a room'}
                readOnly
                className="h-10 text-xs font-bold bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-not-allowed"
              />
            </div>

            {/* 3. Edit Attendance for Student (Color-coded Present=Green / Absent=Red) */}
            <div className="space-y-1">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Edit Attendance for Student
              </Label>
              <Select
                value={editStudentRoll}
                onValueChange={setEditStudentRoll}
                disabled={!editRoomNo || editRoomStudents.length === 0}
              >
                <SelectTrigger className="h-10 text-xs font-semibold bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700">
                  <SelectValue placeholder="Select student..." />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  {editRoomStudents.map((st) => (
                    <SelectItem key={st.rollNo} value={st.rollNo} className="text-xs">
                      <span className="font-mono font-bold mr-1.5">{st.rollNo}</span>
                      <span className="mr-2">{st.name}</span>
                      <span
                        className={cn(
                          'font-bold text-[10px] px-1.5 py-0.5 rounded-full',
                          st.status === 'Present'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        )}
                      >
                        {st.status}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* 4. Bidirectional Status Toggle */}
            {selectedEditStudent && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-3 flex items-center justify-between gap-2">
                <div className="text-xs space-y-0.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">
                    Status Change
                  </span>
                  <div className="flex items-center gap-2 font-bold">
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px]',
                        selectedEditStudent.status === 'Present'
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                      )}
                    >
                      {selectedEditStudent.status}
                    </span>
                    <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400" />
                    <span
                      className={cn(
                        'px-2 py-0.5 rounded-full text-[11px]',
                        editTargetStatus === 'Present'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-rose-600 text-white'
                      )}
                    >
                      {editTargetStatus}
                    </span>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setEditTargetStatus((cur) => (cur === 'Present' ? 'Absent' : 'Present'))
                  }
                  className="text-xs h-8 font-bold cursor-pointer"
                >
                  Toggle to {editTargetStatus === 'Present' ? 'Absent' : 'Present'}
                </Button>
              </div>
            )}

            {/* 5. Mandatory Reason for Change */}
            <div className="space-y-1">
              <Label htmlFor="edit-att-reason" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Reason for Change <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="edit-att-reason"
                value={editReason}
                onChange={(e) => {
                  setEditReason(e.target.value);
                  if (editReasonError && e.target.value.trim()) {
                    setEditReasonError(null);
                  }
                }}
                placeholder="e.g. Late Coming, Invigilator Marked by Mistake..."
                className={cn(
                  'h-10 text-xs bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-700',
                  editReasonError && 'border-rose-500 focus-visible:ring-rose-500'
                )}
              />
              {editReasonError && (
                <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1 pt-0.5">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{editReasonError}</span>
                </p>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 flex-row justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEditModalOpen(false)}
              className="text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSavingEdit || !selectedEditStudent}
              onClick={handleSubmitAttendanceEdit}
              className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-5 cursor-pointer"
            >
              {isSavingEdit ? 'Submitting...' : 'Submit'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edited Attendance Confirmation Popup */}
      <Dialog
        open={editResultModal.open}
        onOpenChange={(open) => setEditResultModal((prev) => ({ ...prev, open }))}
      >
        <DialogContent className="sm:max-w-sm w-[calc(100vw-24px)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl text-center">
          <DialogHeader className="items-center space-y-2">
            <div
              className={cn(
                'w-12 h-12 rounded-full flex items-center justify-center border',
                editResultModal.success
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
              )}
            >
              {editResultModal.success ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <AlertCircle className="w-6 h-6" />
              )}
            </div>
            <DialogTitle className="font-headline text-base font-black text-slate-900 dark:text-white">
              {editResultModal.success ? 'Edited Attendance Submitted' : 'Edit Failed'}
            </DialogTitle>
            {!editResultModal.success && (
              <DialogDescription className="text-xs text-slate-600 dark:text-slate-300">
                {editResultModal.message}
              </DialogDescription>
            )}
          </DialogHeader>
          <DialogFooter className="sm:justify-center pt-2">
            <Button
              type="button"
              onClick={() => setEditResultModal((prev) => ({ ...prev, open: false }))}
              className={cn(
                'h-9 px-8 rounded-xl text-xs font-bold text-white cursor-pointer',
                editResultModal.success
                  ? 'bg-[#14532D] hover:bg-[#0F3F22] border border-[#166534]'
                  : 'bg-rose-600 hover:bg-rose-700'
              )}
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Student Roster Dialog (Read-Only) */}
      <Dialog open={Boolean(selectedSub)} onOpenChange={(open) => !open && setSelectedSub(null)}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white">
          {selectedSub && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 bg-[#1E2A5E] text-white rounded-xl font-bold font-mono text-sm">
                      {selectedSub.roomNo}
                    </div>
                    <div>
                      <DialogTitle className="text-lg font-black text-slate-800 dark:text-white">
                        Room {selectedSub.roomNo} Student Attendance Roster
                      </DialogTitle>
                      <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                        Submitted via{' '}
                        {selectedSub.source === 'Admin'
                          ? 'Admin Floor Walk'
                          : selectedSub.source === 'Manual'
                            ? 'Manual'
                            : 'Invigilator Portal'}{' '}
                        ({selectedSub.invigilatorName}) at {selectedSub.submittedAt}
                      </DialogDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800">
                      {selectedSub.presentCount} Present
                    </Badge>
                    <Badge className="bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-300 dark:border-rose-800">
                      {selectedSub.absentCount} Absent
                    </Badge>
                  </div>
                </div>
              </DialogHeader>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden mt-2">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-800/60 text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2 px-3 text-center w-10">#</th>
                      <th className="py-2 px-3 font-mono">Roll No</th>
                      <th className="py-2 px-3">Student Name</th>
                      <th className="py-2 px-2 text-center w-14">Section</th>
                      <th className="py-2 px-2 text-center w-16">Bench</th>
                      <th className="py-2 px-2 text-center w-24">Booklet No.</th>
                      <th className="py-2 px-3 text-center w-20">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                    {selectedSub.records?.map((rec, idx) => (
                      <tr key={rec.registerNumber} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                        <td className="py-2 px-3 text-center text-slate-400 dark:text-slate-500 font-bold">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 dark:text-white">{rec.registerNumber}</td>
                        <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">{rec.studentName}</td>
                        <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-400">{rec.section}</td>
                        <td className="py-2 px-2 text-center font-semibold text-slate-600 dark:text-slate-400">{rec.benchNumber || '—'}</td>
                        <td className="py-2 px-2 text-center font-mono text-slate-600 dark:text-slate-400">
                          {(rec as any).ansScriptNo || '—'}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {rec.status === 'Present' ? (
                            <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full">
                              Present
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-rose-800 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-2 py-0.5 rounded-full">
                              Absent
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
