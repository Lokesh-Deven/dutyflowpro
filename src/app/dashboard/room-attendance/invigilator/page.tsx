"use client";

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { useAllotment } from '@/lib/allotment-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import {
  isRoomPublished,
  setRoomPublishStatus,
  publishAllRooms,
  unpublishAllRooms,
  fetchRoomPublishMapFromCloud,
} from '@/lib/room-attendance-publishing-service';
import {
  getAllAttendanceSubmissions,
  fetchAttendanceSubmissionsFromCloud,
} from '@/lib/invigilator-portal-service';
import { supabase } from '@/lib/supabase';
import {
  buildAttendanceExamGroups,
  pickDefaultActiveSession,
  buildSessionRoomRows,
  AttendanceExamGroup,
  AttendanceSessionItem,
} from '@/lib/room-attendance-sync';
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
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  UserCheck,
  Globe,
  Lock,
  DoorOpen,
  Calendar,
  Clock,
  Search,
  CheckCircle2,
  AlertTriangle,
  Users,
  ShieldCheck,
  BookOpen,
  Layers,
  ArrowRight,
  UserX,
} from 'lucide-react';

export default function InvigilatorAttendancePage() {
  const { user } = useAuth();
  const { activeAllotment, savedAllotments } = useAllotment();
  const { allocations } = useStudentSeating();
  const { toast } = useToast();

  const [selectedExamName, setSelectedExamName] = useState<string>('');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [publishVersion, setPublishVersion] = useState(0);

  // Build exam groups & chronologically ordered sessions from Seating Allocations + Room Allocations
  const examGroups: AttendanceExamGroup[] = useMemo(() => {
    return buildAttendanceExamGroups(allocations, activeAllotment, savedAllotments);
  }, [allocations, activeAllotment, savedAllotments]);

  // Resolve currently selected examination group (defaults to first available examination)
  const selectedExamGroup: AttendanceExamGroup | null = useMemo(() => {
    if (examGroups.length === 0) return null;
    if (selectedExamName) {
      const found = examGroups.find((g) => g.examName === selectedExamName);
      if (found) return found;
    }
    return examGroups[0];
  }, [examGroups, selectedExamName]);

  // Sessions belonging to the selected examination (already ordered chronologically by date & start time)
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

  // Keep dropdown state aligned when examGroups or selectedExamGroup changes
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

  // Fetch fresh publish state & attendance submissions directly from Supabase + Realtime
  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    const syncFromSupabase = async () => {
      await Promise.all([
        fetchRoomPublishMapFromCloud(user.id),
        fetchAttendanceSubmissionsFromCloud(user.id),
      ]);
      if (active) setPublishVersion((v) => v + 1);
    };
    syncFromSupabase();

    const channel = supabase
      .channel(`admin_invig_att_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'saved_allotments', filter: `user_id=eq.${user.id}` },
        () => {
          syncFromSupabase();
        }
      )
      .subscribe();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  // Listen for publish state and attendance submission changes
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

  // Map of existing attendance submissions scoped to the selected session
  const submissionsMap = useMemo(() => {
    const map = new Map<string, any>();
    if (!selectedSession) return map;

    const submissions = getAllAttendanceSubmissions();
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

      if (matchesSessionId || matchesDateAndTime) {
        map.set(String(sub.roomNo).trim(), sub);
      }
    }
    return map;
  }, [selectedSession, publishVersion]);

  // Prepared rooms list combining Seating Allocations + Invigilator Room Allocations
  const roomRows = useMemo(() => {
    if (!selectedSession) return [];
    const baseRows = buildSessionRoomRows(selectedSession);
    return baseRows.map((row) => {
      const published = isRoomPublished(row.roomNo, selectedSession.id, user?.id);
      const submission = submissionsMap.get(row.roomNo);
      return {
        ...row,
        isPublished: published,
        submission,
      };
    });
  }, [selectedSession, submissionsMap, user?.id, publishVersion]);

  // Filtered rooms
  const filteredRooms = useMemo(() => {
    if (!searchQuery.trim()) return roomRows;
    const q = searchQuery.toLowerCase().trim();
    return roomRows.filter(
      (r) =>
        r.roomNo.toLowerCase().includes(q) ||
        r.invigilator.toLowerCase().includes(q) ||
        r.subject.toLowerCase().includes(q)
    );
  }, [roomRows, searchQuery]);

  // Stats
  const totalRoomsCount = roomRows.length;
  const publishedCount = roomRows.filter((r) => r.isPublished).length;
  const unpublishedCount = totalRoomsCount - publishedCount;
  const assignedInvigilatorCount = roomRows.filter((r) => r.isInvigilatorAssigned).length;
  const unassignedCount = totalRoomsCount - assignedInvigilatorCount;
  const totalStudentsInSession = useMemo(
    () => roomRows.reduce((sum, r) => sum + (r.studentCount || 0), 0),
    [roomRows]
  );

  // Toggle individual room publish (awaited against Supabase with real error surfacing)
  const handleToggleRoomPublish = async (roomNo: string, currentStatus: boolean) => {
    if (!selectedSession) return;
    const nextStatus = !currentStatus;
    const res = await setRoomPublishStatus(roomNo, nextStatus, selectedSession.id, user?.id);
    if (!res.success) {
      toast({
        variant: 'destructive',
        title: `Failed to ${nextStatus ? 'Publish' : 'Unpublish'} Room ${roomNo}`,
        description: res.error || 'Could not save publish status to Supabase.',
      });
      return;
    }
    toast({
      title: nextStatus ? `Room ${roomNo} Published!` : `Room ${roomNo} Unpublished`,
      description: nextStatus
        ? `Invigilator can now take attendance for ${selectedSession.formattedDate}. Admin Attendance is locked for Room ${roomNo}.`
        : `Invigilator access revoked. Room ${roomNo} is now unlocked for Admin Attendance.`,
    });
  };

  // Global Publish All for selected session (awaited against Supabase)
  const handlePublishAll = async () => {
    if (!selectedSession || roomRows.length === 0) return;
    const allRoomNos = roomRows.map((r) => r.roomNo);
    const res = await publishAllRooms(allRoomNos, selectedSession.id, user?.id);
    if (!res.success) {
      toast({
        variant: 'destructive',
        title: 'Failed to Publish Rooms',
        description: res.error || 'Could not save publish status to Supabase.',
      });
      return;
    }
    toast({
      title: 'All Rooms Published to Invigilator Portal',
      description: `${allRoomNos.length} rooms for ${selectedSession.formattedDate} (${selectedSession.formattedTimings}) are now live on invigilator portals.`,
    });
  };

  // Global Unpublish All for selected session (awaited against Supabase)
  const handleUnpublishAll = async () => {
    if (!selectedSession || roomRows.length === 0) return;
    const allRoomNos = roomRows.map((r) => r.roomNo);
    const res = await unpublishAllRooms(allRoomNos, selectedSession.id, user?.id);
    if (!res.success) {
      toast({
        variant: 'destructive',
        title: 'Failed to Unpublish Rooms',
        description: res.error || 'Could not update publish status in Supabase.',
      });
      return;
    }
    toast({
      title: 'All Rooms Unpublished',
      description: 'All rooms for this session are now unlocked for mobile Admin Attendance (Floor Walk).',
    });
  };

  const selectedSessionIndex = availableSessions.findIndex(
    (s) => s.id === selectedSession?.id
  );

  return (
    <div className="space-y-4 sm:space-y-5 pb-20 max-w-7xl mx-auto">

      {/* Header Banner */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 rounded-xl shrink-0">
            <UserCheck className="w-5 h-5 text-indigo-700 dark:text-indigo-400" />
          </div>
          <div>
            <h1 className="font-headline text-2xl font-black tracking-tight text-slate-800 dark:text-white">
              Invigilator-Mobile
            </h1>
          </div>
        </div>

        {/* Global Publish Actions */}
        <div className="flex items-center gap-2.5 self-end sm:self-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleUnpublishAll}
            disabled={publishedCount === 0 || !selectedSession}
            className="text-xs h-9 px-3 gap-1.5 font-bold text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
            <span>Unpublish All</span>
          </Button>

          <Button
            type="button"
            size="sm"
            onClick={handlePublishAll}
            disabled={!selectedSession || (publishedCount === totalRoomsCount && totalRoomsCount > 0)}
            className="bg-[#1E2A5E] hover:bg-[#151D42] text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-sm"
          >
            <Globe className="w-3.5 h-3.5 text-sky-300" />
            <span>Publish All Rooms</span>
          </Button>
        </div>
      </div>

      {/* Cascading Examination & Session Selector */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-headline text-sm font-black text-slate-800 dark:text-white uppercase tracking-wide">
              Select Examination &amp; Session
            </h2>
          </div>
          {examGroups.length > 0 && (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {examGroups.length} {examGroups.length === 1 ? 'Examination' : 'Examinations'} •{' '}
              {availableSessions.length} {availableSessions.length === 1 ? 'Session' : 'Sessions'} available
            </span>
          )}
        </div>

        {examGroups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/30 p-6 text-center space-y-3">
            <div className="mx-auto w-10 h-10 rounded-full bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400">
              <DoorOpen className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">
                No Seating Allocations Found
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Generate seating allocations for an examination first. Room numbers, student counts, subjects, and assigned invigilators will automatically appear here.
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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

      {/* Selected Session Details Display */}
      {selectedSession && (
        <div className="bg-gradient-to-br from-slate-50 via-white to-indigo-50/40 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/20 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-indigo-600 text-white font-bold text-[10px] px-2.5 py-0.5">
                  Session {selectedSessionIndex + 1} of {availableSessions.length}
                </Badge>
                {selectedSession.sessionPeriod !== 'General' && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/40"
                  >
                    {selectedSession.sessionPeriod} Session
                  </Badge>
                )}
                {selectedSession.roomAllocation ? (
                  <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[10px] font-bold gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    Invigilator Room Allocation Synced
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-[10px] font-bold gap-1"
                  >
                    <AlertTriangle className="w-3 h-3" />
                    No Invigilator Room Allocation Linked
                  </Badge>
                )}
              </div>

              <h3 className="font-headline text-lg font-black text-slate-900 dark:text-white">
                {selectedSession.examName}
              </h3>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300 font-medium">
                <span className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <strong>{selectedSession.formattedDateWithDay}</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <strong>{selectedSession.formattedTimings}</strong>
                </span>
                <span className="flex items-center gap-1.5">
                  <DoorOpen className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <strong>{totalRoomsCount}</strong> Rooms
                </span>
                <span className="flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <strong>{totalStudentsInSession}</strong> Students Seated
                </span>
              </div>
            </div>

            {/* Session KPIs */}
            <div className="grid grid-cols-3 gap-2.5 shrink-0">
              <div className="bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-slate-400">Invigilators</div>
                <div className="text-base font-black text-slate-900 dark:text-white font-mono">
                  {assignedInvigilatorCount}/{totalRoomsCount}
                </div>
              </div>
              <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl px-3.5 py-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                  Published
                </div>
                <div className="text-base font-black text-emerald-800 dark:text-emerald-300 font-mono">
                  {publishedCount}
                </div>
              </div>
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2.5 text-center">
                <div className="text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                  Unpublished
                </div>
                <div className="text-base font-black text-slate-700 dark:text-slate-300 font-mono">
                  {unpublishedCount}
                </div>
              </div>
            </div>
          </div>

          {/* Subjects & Unassigned Warning Strip */}
          <div className="pt-3 border-t border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Subjects:
              </span>
              {selectedSession.subjects.length > 0 ? (
                selectedSession.subjects.map((subj) => {
                  const stat = selectedSession.allocation.subjectStats?.find(
                    (s) => s.subjectName?.trim() === subj
                  );
                  const count = stat?.allocatedCount ?? stat?.totalStudents;
                  return (
                    <Badge
                      key={subj}
                      variant="secondary"
                      className="text-[11px] font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                    >
                      {subj}
                      {typeof count === 'number' && count > 0 ? ` (${count})` : ''}
                    </Badge>
                  );
                })
              ) : (
                <span className="text-xs text-slate-400">No subjects recorded</span>
              )}
            </div>

            {unassignedCount > 0 && (
              <Link
                href="/dashboard/room-allocations"
                className="text-[11px] font-bold text-amber-700 dark:text-amber-400 hover:underline flex items-center gap-1 shrink-0"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>
                  {unassignedCount} {unassignedCount === 1 ? 'room needs' : 'rooms need'} invigilator assignment →
                </span>
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Exclusivity & Conflict Prevention Explainer */}
      <div className="bg-gradient-to-r from-blue-50/80 to-indigo-50/60 dark:from-blue-950/40 dark:to-indigo-950/40 border border-blue-200/80 dark:border-blue-800 rounded-2xl p-4 text-xs text-blue-950 dark:text-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-start gap-3">
          <div className="p-1.5 bg-blue-600 text-white rounded-lg shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="space-y-0.5">
            <div className="font-bold text-blue-900 dark:text-blue-300 flex items-center gap-2">
              <span>Exclusivity &amp; Conflict Prevention Lock</span>
              <span className="text-[10px] bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300 px-2 py-0.5 rounded-full font-extrabold">
                Active System Safeguard
              </span>
            </div>
            <p className="text-blue-800/90 dark:text-blue-300/90 text-[11px] leading-relaxed">
              When a room is <strong>Published</strong>, it appears on the allocated invigilator&apos;s portal and is automatically locked for <strong>Admin Attendance</strong>. To take or override attendance for a room via admin floor walk, simply click <strong>Unpublish</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Rooms Table Card */}
      {selectedSession && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs overflow-hidden">
          {/* Table Top Toolbar */}
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50 dark:bg-slate-800/40">
            <div className="flex items-center gap-3">
              <div className="relative w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Room, Invigilator, Subject..."
                  className="pl-9 text-xs h-9 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold hidden md:block">
                {selectedSession.examName} • {selectedSession.formattedDate} ({selectedSession.formattedTimings})
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Showing <strong>{filteredRooms.length}</strong> of <strong>{totalRoomsCount}</strong> allocated rooms
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase font-bold text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-3 px-4 text-center w-14">#</th>
                  <th className="py-3 px-4">Room Number</th>
                  <th className="py-3 px-4">Allocated Invigilator</th>
                  <th className="py-3 px-4 text-center">Student Count</th>
                  <th className="py-3 px-4">Subject(s)</th>
                  <th className="py-3 px-4 text-center">Portal Status</th>
                  <th className="py-3 px-4 text-center">Attendance Submission</th>
                  <th className="py-3 px-4 text-right">Publishing Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400 dark:text-slate-500 font-medium">
                      No allocated rooms match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((room, idx) => (
                    <tr key={room.roomId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3.5 px-4 text-center font-bold text-slate-400 dark:text-slate-500">
                        {idx + 1}
                      </td>

                      {/* Room Number */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-400 flex items-center justify-center font-black font-mono text-xs shrink-0">
                            {room.roomNo}
                          </div>
                          <div>
                            <div className="font-black text-slate-900 dark:text-white font-headline text-sm">
                              Room {room.roomNo}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                              {room.totalBenches} Benches
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Allocated Invigilator */}
                      <td className="py-3.5 px-4">
                        {room.isInvigilatorAssigned ? (
                          <div>
                            <div className="font-bold text-slate-800 dark:text-slate-200">
                              {room.invigilator}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-medium">
                              {room.invigilatorDesignation || 'Assigned Invigilator'}
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-semibold">
                            <UserX className="w-3.5 h-3.5 shrink-0" />
                            <span>Unassigned</span>
                          </div>
                        )}
                      </td>

                      {/* Student Count */}
                      <td className="py-3.5 px-4 text-center">
                        <span className="font-mono font-black text-slate-900 dark:text-white text-sm">
                          {room.studentCount}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500 font-medium block">
                          / {room.capacity} Seats
                        </span>
                      </td>

                      {/* Subject(s) */}
                      <td className="py-3.5 px-4">
                        {room.subjectBreakdown.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {room.subjectBreakdown.map((sb) => (
                              <span
                                key={sb.name}
                                className={cn(
                                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold",
                                  "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                                )}
                              >
                                <span>{sb.name}</span>
                                <span className="text-[10px] text-slate-400 font-mono">({sb.count})</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {room.subject}
                          </span>
                        )}
                      </td>

                      {/* Portal Status */}
                      <td className="py-3.5 px-4 text-center">
                        {room.isPublished ? (
                          <Badge className="bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold text-[10px] px-2.5 py-0.5 gap-1">
                            <Globe className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                            Published
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-slate-500 dark:text-slate-400 border-slate-300 dark:border-slate-700 font-medium text-[10px] px-2.5 py-0.5 gap-1">
                            <Lock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                            Unpublished
                          </Badge>
                        )}
                      </td>

                      {/* Attendance Submission */}
                      <td className="py-3.5 px-4 text-center">
                        {room.submission ? (
                          <Badge className="bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800 font-bold text-[10px] px-2.5 py-0.5 gap-1">
                            <CheckCircle2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            Completed ({room.submission.presentCount} P / {room.submission.absentCount} A)
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 px-2 py-0.5 rounded-full">
                            Pending
                          </span>
                        )}
                      </td>

                      {/* Publish / Unpublish Action Button */}
                      <td className="py-3.5 px-4 text-right">
                        {room.isPublished ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleToggleRoomPublish(room.roomNo, true)}
                            className="text-xs h-8 px-3 gap-1.5 font-bold text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            <span>Unpublish</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => handleToggleRoomPublish(room.roomNo, false)}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-8 px-3 gap-1.5 shadow-2xs"
                          >
                            <Globe className="w-3.5 h-3.5" />
                            <span>Publish</span>
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
