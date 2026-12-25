"use client";

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { useStudentSeating } from '@/lib/student-seating-context';
import { useAllotment } from '@/lib/allotment-context';
import { getSavedTimetables } from '@/lib/examination-timetable-service';
import { SeatingAllocationRecord } from '@/lib/student-seating-types';
import {
  buildSessionSyncKey,
  doSessionTimingsMatch,
  fetchHallTicketRoomSyncFromCloud,
  formatDateDDMMYYYY,
  formatDateISO,
  getSyncedHallTicketSessions,
  normalizeSessionTiming,
  SyncedHallTicketSessionRecord,
  syncSessionRoomNumbersToCloud,
  unsyncSessionRoomNumbersFromCloud,
} from '@/lib/hall-ticket-room-sync-service';
import { supabase } from '@/lib/supabase';
import { formatTimingRange12Hour } from '@/lib/date-utils';
import { useToast } from '@/hooks/use-toast';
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
  Sparkles,
  RefreshCw,
  CheckCircle2,
  Clock,
  Trash2,
  Calendar,
  BookOpen,
  Users,
  DoorOpen,
  AlertTriangle,
  ShieldCheck,
  Ticket,
} from 'lucide-react';

interface SessionCandidate {
  key: string;
  examName: string;
  dateDDMMYYYY: string;
  dateISO: string;
  sessionLabel: string;
  startTime?: string;
  endTime?: string;
  allocation?: SeatingAllocationRecord;
  studentCount: number;
}

function normStr(v?: string): string {
  return (v || '').trim().toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ');
}

export default function StudentSeatingAutomationPage() {
  const { user } = useAuth();
  const { allocations } = useStudentSeating();
  const { activeAllotment, savedAllotments } = useAllotment();
  const { toast } = useToast();

  const [syncedMap, setSyncedMap] = useState<Record<string, SyncedHallTicketSessionRecord>>({});
  const [isLoadingSync, setIsLoadingSync] = useState(true);
  const [isSyncingAction, setIsSyncingAction] = useState(false);

  const [selectedExam, setSelectedExam] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [selectedSessionKey, setSelectedSessionKey] = useState<string>('');
  const [lastBanner, setLastBanner] = useState<{ type: 'success' | 'info' | 'warning'; message: string } | null>(null);

  // Load synced sessions from Supabase + Realtime
  useEffect(() => {
    if (!user?.id) {
      setIsLoadingSync(false);
      return;
    }
    let active = true;
    const loadSync = async () => {
      const cloud = await fetchHallTicketRoomSyncFromCloud(user.id);
      if (active) {
        setSyncedMap(cloud);
        setIsLoadingSync(false);
      }
    };
    loadSync();

    const handleLocalEvent = () => {
      setSyncedMap(getSyncedHallTicketSessions(user.id));
    };
    window.addEventListener('dutyflow:hallticket-room-sync-changed', handleLocalEvent);

    const channel = supabase
      .channel(`automation_ht_sync_${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'saved_allotments', filter: `user_id=eq.${user.id}` },
        () => {
          loadSync();
        }
      )
      .subscribe();

    return () => {
      active = false;
      window.removeEventListener('dutyflow:hallticket-room-sync-changed', handleLocalEvent);
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  // Discover all Exam + Date + Session combinations from Seating Allocations, Timetables, and Saved Allotments
  const sessionCandidates = useMemo<SessionCandidate[]>(() => {
    const map = new Map<string, SessionCandidate>();

    const countAllocatedStudents = (alloc: SeatingAllocationRecord): number => {
      let count = 0;
      for (const room of alloc.roomPlans || []) {
        for (const bench of room.benches || []) {
          for (const seat of bench.seats || []) {
            if (seat?.student) count++;
          }
        }
      }
      return count;
    };

    const addOrMerge = (item: Omit<SessionCandidate, 'key'>) => {
      const key = buildSessionSyncKey(item.examName, item.dateDDMMYYYY, item.sessionLabel);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { ...item, key });
      } else {
        if (!existing.allocation && item.allocation) {
          existing.allocation = item.allocation;
          existing.studentCount = item.studentCount;
        }
      }
    };

    // 1. Seating Allocations (primary source with actual room plans)
    for (const alloc of allocations) {
      const examName = (alloc.examination?.examName || alloc.name || 'Examination').trim();
      const dateDDMMYYYY = formatDateDDMMYYYY(alloc.examination?.date);
      const dateISO = formatDateISO(alloc.examination?.date);
      if (!dateDDMMYYYY) continue;
      const sessionLabel =
        formatTimingRange12Hour(alloc.examination?.startTime || '', alloc.examination?.endTime || '') ||
        normalizeSessionTiming(alloc.examination?.startTime, alloc.examination?.endTime, 'Session 1');
      addOrMerge({
        examName,
        dateDDMMYYYY,
        dateISO,
        sessionLabel,
        startTime: alloc.examination?.startTime,
        endTime: alloc.examination?.endTime,
        allocation: alloc,
        studentCount: countAllocatedStudents(alloc),
      });
    }

    // 2. Active & Saved Examination Timetables (exposes scheduled sessions even before allocation)
    try {
      const timetables = getSavedTimetables(user?.id);
      for (const tt of timetables) {
        const examName = (tt.examinationName || 'Examination').trim();
        for (const row of tt.rows || []) {
          const dateDDMMYYYY = formatDateDDMMYYYY(row.date || row.displayDate);
          const dateISO = formatDateISO(row.date || row.displayDate);
          if (!dateDDMMYYYY) continue;

          const slotList = Array.isArray(row.slots) && row.slots.length > 0
            ? row.slots
            : [{ id: row.id, subjects: row.subjects || [], timings: row.timings || {} }];

          for (const slot of slotList) {
            const firstTiming = Object.values(slot.timings || {})[0];
            const startTime = firstTiming?.startTime || '';
            const endTime = firstTiming?.endTime || '';
            const sessionLabel =
              formatTimingRange12Hour(startTime, endTime) ||
              normalizeSessionTiming(startTime, endTime, 'Session 1');

            // Try to find matching seating allocation for this timetable slot (date + timing, preferring matching examName)
            const dateTimeMatches = allocations.filter((a) => {
              const aDate = formatDateDDMMYYYY(a.examination?.date);
              if (aDate !== dateDDMMYYYY) return false;
              const aTime =
                formatTimingRange12Hour(a.examination?.startTime || '', a.examination?.endTime || '') ||
                normalizeSessionTiming(a.examination?.startTime, a.examination?.endTime);
              return doSessionTimingsMatch(aTime, sessionLabel);
            });
            const tExam = normStr(examName);
            const matchedAlloc =
              dateTimeMatches.find((a) => {
                const aExam = normStr(a.examination?.examName || a.name);
                return aExam === tExam || aExam.includes(tExam) || tExam.includes(aExam);
              }) || dateTimeMatches[0];

            addOrMerge({
              examName,
              dateDDMMYYYY,
              dateISO,
              sessionLabel,
              startTime,
              endTime,
              allocation: matchedAlloc,
              studentCount: matchedAlloc ? countAllocatedStudents(matchedAlloc) : 0,
            });
          }
        }
      }
    } catch (_) {}

    // 3. Saved Invigilation Allotments (adds any additional scheduled exam sessions)
    const allAllots = [
      ...(activeAllotment ? [activeAllotment] : []),
      ...(savedAllotments || []),
    ];
    for (const allot of allAllots) {
      for (const ex of allot.examinations || []) {
        const examName = (ex.examName || allot.name || 'Examination').trim();
        const dateDDMMYYYY = formatDateDDMMYYYY(ex.date);
        const dateISO = formatDateISO(ex.date);
        if (!dateDDMMYYYY) continue;
        const sessionLabel =
          formatTimingRange12Hour(ex.startTime || '', ex.endTime || '') ||
          normalizeSessionTiming(ex.startTime, ex.endTime, 'Session 1');
        addOrMerge({
          examName,
          dateDDMMYYYY,
          dateISO,
          sessionLabel,
          startTime: ex.startTime,
          endTime: ex.endTime,
          studentCount: 0,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO);
      return a.sessionLabel.localeCompare(b.sessionLabel);
    });
  }, [allocations, activeAllotment, savedAllotments, user?.id]);

  // Unique Exam names for dropdown 1
  const examOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of sessionCandidates) {
      if (!seen.has(c.examName)) {
        seen.add(c.examName);
        list.push(c.examName);
      }
    }
    return list;
  }, [sessionCandidates]);

  // Keep selectedExam valid
  useEffect(() => {
    if (examOptions.length > 0 && (!selectedExam || !examOptions.includes(selectedExam))) {
      setSelectedExam(examOptions[0]);
    }
  }, [examOptions, selectedExam]);

  // Date options (DD.MM.YYYY) filtered by selectedExam
  const dateOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const c of sessionCandidates) {
      if (c.examName === selectedExam && !seen.has(c.dateDDMMYYYY)) {
        seen.add(c.dateDDMMYYYY);
        list.push(c.dateDDMMYYYY);
      }
    }
    return list;
  }, [sessionCandidates, selectedExam]);

  // Keep selectedDate valid
  useEffect(() => {
    if (dateOptions.length > 0 && (!selectedDate || !dateOptions.includes(selectedDate))) {
      setSelectedDate(dateOptions[0]);
    }
  }, [dateOptions, selectedDate]);

  // Session options filtered by selectedExam + selectedDate
  const sessionOptions = useMemo(() => {
    return sessionCandidates.filter(
      (c) => c.examName === selectedExam && c.dateDDMMYYYY === selectedDate
    );
  }, [sessionCandidates, selectedExam, selectedDate]);

  // Session Sync Status rows strictly filtered to the currently selected examination
  const filteredStatusSessions = useMemo(() => {
    if (!selectedExam) return [];
    return sessionCandidates.filter((c) => c.examName === selectedExam);
  }, [sessionCandidates, selectedExam]);

  // Keep selectedSessionKey valid
  useEffect(() => {
    if (
      sessionOptions.length > 0 &&
      (!selectedSessionKey || !sessionOptions.some((s) => s.key === selectedSessionKey))
    ) {
      setSelectedSessionKey(sessionOptions[0].key);
    }
  }, [sessionOptions, selectedSessionKey]);

  const activeCandidate = useMemo(() => {
    return sessionOptions.find((s) => s.key === selectedSessionKey) || null;
  }, [sessionOptions, selectedSessionKey]);

  const activeSyncedRecord = activeCandidate ? syncedMap[activeCandidate.key] : undefined;

  const syncedCountTotal = useMemo(() => Object.keys(syncedMap).length, [syncedMap]);
  const pendingCountTotal = useMemo(
    () => sessionCandidates.filter((c) => !syncedMap[c.key]).length,
    [sessionCandidates, syncedMap]
  );

  // Execute controlled Sync for ONLY the selected Exam + Date + Session
  const handleSyncSession = async () => {
    if (!user?.id) {
      toast({
        variant: 'destructive',
        title: 'Authentication Required',
        description: 'Please sign in to sync Hall Ticket Room Numbers to Supabase.',
      });
      return;
    }

    if (!activeCandidate) {
      toast({
        variant: 'destructive',
        title: 'No Session Selected',
        description: 'Please select an Exam, Date, and Session first.',
      });
      return;
    }

    // Find matching seating allocation for this exact Exam + Date + Session
    let targetAlloc = activeCandidate.allocation;
    if (!targetAlloc) {
      const dateTimeMatches = allocations.filter((a) => {
        const aDate = formatDateDDMMYYYY(a.examination?.date);
        if (aDate !== activeCandidate.dateDDMMYYYY) return false;
        const aTime =
          formatTimingRange12Hour(a.examination?.startTime || '', a.examination?.endTime || '') ||
          normalizeSessionTiming(a.examination?.startTime, a.examination?.endTime);
        return doSessionTimingsMatch(aTime, activeCandidate.sessionLabel);
      });
      const cExam = normStr(activeCandidate.examName);
      targetAlloc =
        dateTimeMatches.find((a) => {
          const aExam = normStr(a.examination?.examName || a.name);
          return aExam === cExam || aExam.includes(cExam) || cExam.includes(aExam);
        }) || dateTimeMatches[0];
    }

    if (!targetAlloc || !Array.isArray(targetAlloc.roomPlans) || targetAlloc.roomPlans.length === 0) {
      const msg = `No saved seating allocation found for ${activeCandidate.examName}, ${activeCandidate.dateDDMMYYYY}, ${activeCandidate.sessionLabel}. Generate seating in Seating Allocation first.`;
      setLastBanner({ type: 'warning', message: msg });
      toast({
        variant: 'destructive',
        title: 'Seating Allocation Missing',
        description: msg,
      });
      return;
    }

    setIsSyncingAction(true);
    try {
      const res = await syncSessionRoomNumbersToCloud({
        institutionId: user.id,
        examName: activeCandidate.examName,
        dateDDMMYYYY: activeCandidate.dateDDMMYYYY,
        dateISO: activeCandidate.dateISO,
        sessionLabel: activeCandidate.sessionLabel,
        startTime: activeCandidate.startTime,
        endTime: activeCandidate.endTime,
        allocation: targetAlloc,
      });

      if (res.success && res.record) {
        setSyncedMap(getSyncedHallTicketSessions(user.id));
        const msg = `Synced Room No. for ${res.record.syncedStudentCount} students — ${activeCandidate.examName}, ${activeCandidate.dateDDMMYYYY}, ${activeCandidate.sessionLabel}`;
        setLastBanner({ type: 'success', message: msg });
        toast({
          title: 'Room Number Synced to Admission Tickets',
          description: msg,
        });
      } else {
        setLastBanner({ type: 'warning', message: res.error || 'Sync failed.' });
        toast({
          variant: 'destructive',
          title: 'Sync Failed',
          description: res.error || 'Could not sync Room No. to Supabase.',
        });
      }
    } finally {
      setIsSyncingAction(false);
    }
  };

  // Unsync / Clear safeguard for the selected session
  const handleUnsyncSession = async (keyToClear?: string) => {
    const targetKey = keyToClear || activeCandidate?.key;
    if (!user?.id || !targetKey) return;

    setIsSyncingAction(true);
    try {
      const res = await unsyncSessionRoomNumbersFromCloud({
        institutionId: user.id,
        key: targetKey,
      });
      if (res.success) {
        setSyncedMap(getSyncedHallTicketSessions(user.id));
        const msg = 'Cleared Room No. sync for the selected session. Hall Tickets for this session now show —.';
        setLastBanner({ type: 'info', message: msg });
        toast({
          title: 'Session Sync Cleared',
          description: msg,
        });
      } else {
        toast({
          variant: 'destructive',
          title: 'Clear Failed',
          description: res.error || 'Could not clear session sync.',
        });
      }
    } finally {
      setIsSyncingAction(false);
    }
  };

  const handleSelectRow = (c: SessionCandidate) => {
    setSelectedExam(c.examName);
    setSelectedDate(c.dateDDMMYYYY);
    setSelectedSessionKey(c.key);
  };

  return (
    <div className="space-y-6 pb-20 max-w-6xl mx-auto">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-400">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Student Seating • Automation</span>
            </div>
            <h1 className="font-headline text-2xl sm:text-3xl font-black text-white tracking-tight">
              Sync Room Number to Admission Tickets
            </h1>
            <p className="text-sm text-slate-400 max-w-2xl">
              Room and bench numbers stay hidden (<span className="font-mono text-slate-200">—</span>) on Hall Tickets and the Student Portal until you explicitly sync an exact <strong className="text-slate-200">Exam + Date + Session</strong> here.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-3 py-1.5 text-xs font-bold gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {syncedCountTotal} Synced
            </Badge>
            <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 px-3 py-1.5 text-xs font-bold gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              {pendingCountTotal} Pending
            </Badge>
          </div>
        </div>
      </div>

      {/* Confirmation / Warning Banner */}
      {lastBanner && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium flex items-center justify-between gap-3 ${
            lastBanner.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
              : lastBanner.type === 'warning'
              ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
              : 'bg-slate-900 border-slate-700 text-slate-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {lastBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : lastBanner.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-indigo-400 shrink-0" />
            )}
            <span>{lastBanner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setLastBanner(null)}
            className="text-xs opacity-70 hover:opacity-100 font-bold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Controlled Session Sync Controls Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-md space-y-5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3.5">
          <div className="flex items-center gap-2">
            <Ticket className="w-4 h-4 text-indigo-400" />
            <h2 className="font-headline text-base sm:text-lg font-bold text-white">
              Controlled Session Sync
            </h2>
          </div>
          {activeSyncedRecord ? (
            <Badge className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs font-bold gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Session Synced ({activeSyncedRecord.syncedStudentCount} Students)
            </Badge>
          ) : (
            <Badge className="bg-slate-800 text-slate-300 border border-slate-700 text-xs font-semibold gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Pending Sync
            </Badge>
          )}
        </div>

        {/* Cascading Dropdowns + Primary Action */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* 1. Exam */}
          <div className="md:col-span-4 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-indigo-400" />
              <span>1. Exam</span>
            </label>
            <Select
              value={selectedExam}
              onValueChange={(val) => setSelectedExam(val)}
              disabled={examOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl">
                <SelectValue placeholder="Select Examination" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {examOptions.map((exam) => (
                  <SelectItem key={exam} value={exam} className="focus:bg-indigo-600/30 focus:text-white">
                    {exam}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 2. Date (DD.MM.YYYY) */}
          <div className="md:col-span-3 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-indigo-400" />
              <span>2. Date (DD.MM.YYYY)</span>
            </label>
            <Select
              value={selectedDate}
              onValueChange={(val) => setSelectedDate(val)}
              disabled={dateOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl font-mono">
                <SelectValue placeholder="Select Date" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {dateOptions.map((dt) => (
                  <SelectItem key={dt} value={dt} className="font-mono focus:bg-indigo-600/30 focus:text-white">
                    {dt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* 3. Session */}
          <div className="md:col-span-5 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-indigo-400" />
              <span>3. Session</span>
            </label>
            <Select
              value={selectedSessionKey}
              onValueChange={(val) => setSelectedSessionKey(val)}
              disabled={sessionOptions.length === 0}
            >
              <SelectTrigger className="h-11 bg-slate-950 border-slate-700 text-white font-semibold rounded-xl">
                <SelectValue placeholder="Select Session" />
              </SelectTrigger>
              <SelectContent className="bg-slate-950 border-slate-700 text-white">
                {sessionOptions.map((sess) => (
                  <SelectItem key={sess.key} value={sess.key} className="focus:bg-indigo-600/30 focus:text-white">
                    {sess.sessionLabel}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Selected Session Details & Sync / Unsync Actions */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-slate-800/80">
          <div className="text-xs text-slate-400 space-y-1">
            {activeCandidate ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-slate-200 font-semibold">
                  <DoorOpen className="w-4 h-4 text-indigo-400" />
                  <span>
                    {activeCandidate.allocation
                      ? `${activeCandidate.allocation.roomPlans?.length || 0} Rooms • ${activeCandidate.studentCount} Seated Students`
                      : 'No Seating Allocation generated yet for this session'}
                  </span>
                </div>
                {activeSyncedRecord && (
                  <div className="text-[11px] text-emerald-400 font-medium">
                    Last synced: {new Date(activeSyncedRecord.syncedAt).toLocaleString()}
                  </div>
                )}
              </>
            ) : (
              <span>Select an examination session above to sync Room Number to Admission Tickets.</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {activeSyncedRecord && (
              <Button
                type="button"
                variant="outline"
                onClick={() => handleUnsyncSession(activeSyncedRecord.key)}
                disabled={isSyncingAction}
                className="h-11 px-4 rounded-xl border-rose-500/40 bg-rose-950/30 hover:bg-rose-900/50 text-rose-300 font-bold text-xs gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Unsync / Clear Session</span>
              </Button>
            )}
            <Button
              type="button"
              onClick={handleSyncSession}
              disabled={isSyncingAction || !activeCandidate}
              className="h-11 px-6 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm gap-2 shadow-md"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingAction ? 'animate-spin' : ''}`} />
              <span>{activeSyncedRecord ? 'Re-Sync Room No.' : 'Sync Room No.'}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* Session Sync Status Summary List */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 sm:p-6 shadow-md space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-base sm:text-lg font-bold text-white">
              Session Sync Status
            </h2>
            <p className="text-xs text-slate-400">
              {selectedExam
                ? `Showing sessions for ${selectedExam}. Click any row to load it above.`
                : 'Select an examination above to view its session sync status.'}
            </p>
          </div>
          {selectedExam && (
            <Badge className="bg-indigo-500/20 text-indigo-200 border border-indigo-500/30 text-[11px] font-bold shrink-0">
              {filteredStatusSessions.length} {filteredStatusSessions.length === 1 ? 'Session' : 'Sessions'}
            </Badge>
          )}
        </div>

        {isLoadingSync ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading sync status from Supabase...</div>
        ) : sessionCandidates.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-800 text-slate-400 text-sm">
            No examination sessions found yet. Create an Examination Timetable or Seating Allocation first.
          </div>
        ) : !selectedExam ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-800 text-slate-400 text-sm">
            Select an examination above to view its session sync status.
          </div>
        ) : filteredStatusSessions.length === 0 ? (
          <div className="py-10 text-center rounded-xl border border-dashed border-slate-800 text-slate-400 text-sm">
            No sessions found for &ldquo;{selectedExam}&rdquo;.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/90 text-slate-400 uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-bold">Exam</th>
                  <th className="py-3 px-4 font-bold">Date</th>
                  <th className="py-3 px-4 font-bold">Session</th>
                  <th className="py-3 px-4 font-bold text-center">Seated</th>
                  <th className="py-3 px-4 font-bold">Sync Status</th>
                  <th className="py-3 px-4 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 bg-slate-900/60">
                {filteredStatusSessions.map((cand) => {
                  const synced = syncedMap[cand.key];
                  const isSelected = cand.key === selectedSessionKey;
                  return (
                    <tr
                      key={cand.key}
                      onClick={() => handleSelectRow(cand)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-indigo-950/40' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-bold text-white">{cand.examName}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-200 whitespace-nowrap">
                        {cand.dateDDMMYYYY}
                      </td>
                      <td className="py-3 px-4 text-slate-300 font-medium">{cand.sessionLabel}</td>
                      <td className="py-3 px-4 text-center font-bold text-slate-200">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-slate-400" />
                          {cand.studentCount}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {synced ? (
                          <div className="flex flex-col gap-0.5">
                            <Badge className="w-fit bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Synced ({synced.syncedStudentCount})
                            </Badge>
                            <span className="text-[10px] text-slate-400">
                              {new Date(synced.syncedAt).toLocaleString()}
                            </span>
                          </div>
                        ) : (
                          <Badge className="bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bold gap-1">
                            <Clock className="w-3 h-3" />
                            Pending
                          </Badge>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        {synced ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleUnsyncSession(synced.key)}
                            disabled={isSyncingAction}
                            className="h-8 px-2.5 text-[11px] font-bold border-rose-500/40 text-rose-300 hover:bg-rose-950/50"
                          >
                            Unsync
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              handleSelectRow(cand);
                            }}
                            className="h-8 px-3 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white"
                          >
                            Select
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
