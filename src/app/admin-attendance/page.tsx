'use client';

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  buildAttendanceExamGroups,
  buildSessionRoomRows,
  pickDefaultActiveSession,
  AttendanceExamGroup,
  AttendanceSessionItem,
  AttendanceRoomRow,
} from '@/lib/room-attendance-sync';
import { toISTDateString } from '@/lib/invigilator-portal-service';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Sun,
  Moon,
  LogOut,
  Eye,
  EyeOff,
  Loader2,
  DoorOpen,
  Users,
  Clock,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileCheck2,
  Lock,
  Unlock,
  UserCog,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type KioskTheme = 'dark' | 'light';
const KIOSK_THEME_KEY = 'dutyflow_admin_attendance_kiosk_theme';
const getLockStorageKey = (institutionId: string) =>
  `dutyflow_attendance_lock_${institutionId}`;
const LOCKED_ATTENDANCE_MESSAGE =
  'Attendance has already been submitted and is locked. To make any changes, please request an edit from the Exam Admin.';

interface PersistedSelectionLock {
  isLocked: true;
  examName: string;
  examId?: string;
  sessionKey: string;
  sessionDate?: string;
  pin: string;
}

interface KioskSessionInfo {
  institutionId: string;
  institutionName: string;
  institutionCode: string;
  adminEmail: string;
  role: 'admin_attendance_kiosk';
}

interface KioskStudent {
  registerNumber: string;
  studentName: string;
  section: string;
  subject: string;
  benchNumber: string;
  position: string;
}

interface InvigilatorOption {
  id: string;
  name: string;
  designation?: string;
}

export default function AdminAttendanceKioskPage() {
  const [theme, setTheme] = useState<KioskTheme>('dark');
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [session, setSession] = useState<KioskSessionInfo | null>(null);

  // Login form state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Data state
  const [allocations, setAllocations] = useState<any[]>([]);
  const [activeAllotment, setActiveAllotment] = useState<any | null>(null);
  const [savedAllotments, setSavedAllotments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [replacedInvigilators, setReplacedInvigilators] = useState<
    Record<string, { id: string; name: string; replacedAt?: string }>
  >({});
  const [invigilatorDirectory, setInvigilatorDirectory] = useState<InvigilatorOption[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // PIN-protected Lock Selection state (persisted across room navigation & refreshes)
  const [isSelectionLocked, setIsSelectionLocked] = useState(false);
  const [selectionPin, setSelectionPin] = useState('');
  const [pinModalMode, setPinModalMode] = useState<'lock' | 'unlock' | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Replace Invigilator modal state
  const [replaceModalRoom, setReplaceModalRoom] = useState<AttendanceRoomRow | null>(null);
  const [selectedReplacementId, setSelectedReplacementId] = useState('');
  const [isSavingReplacement, setIsSavingReplacement] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error' | 'locked'; message: string } | null>(null);

  // Selection state
  const [selectedExamName, setSelectedExamName] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [activeRoom, setActiveRoom] = useState<AttendanceRoomRow | null>(null);

  // Taking / Viewing attendance state
  const [attendanceMap, setAttendanceMap] = useState<Record<string, 'Present' | 'Absent'>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isConfirmSubmitOpen, setIsConfirmSubmitOpen] = useState(false);
  const [isSubmittedPopupOpen, setIsSubmittedPopupOpen] = useState(false);

  // Load saved Light/Dark theme
  useEffect(() => {
    try {
      const saved = localStorage.getItem(KIOSK_THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
        document.documentElement.classList.toggle('dark', saved === 'dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch (_) {}
  }, []);

  const readPersistedLock = useCallback((instId?: string | null): PersistedSelectionLock | null => {
    if (!instId) return null;
    try {
      const raw = localStorage.getItem(getLockStorageKey(instId));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.isLocked === true && parsed.pin) {
        return {
          isLocked: true,
          examName: String(parsed.examName || ''),
          examId: parsed.examId ? String(parsed.examId) : undefined,
          sessionKey: String(parsed.sessionKey || ''),
          sessionDate: parsed.sessionDate ? String(parsed.sessionDate) : undefined,
          pin: String(parsed.pin),
        };
      }
    } catch (_) {}
    return null;
  }, []);

  const handleOpenPinModal = () => {
    setPinInput('');
    setPinError(null);
    setPinModalMode(isSelectionLocked ? 'unlock' : 'lock');
  };

  const handleConfirmPinModal = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const entered = pinInput.trim();
    if (!entered) {
      setPinError('Please enter a PIN / password.');
      return;
    }

    if (pinModalMode === 'lock') {
      const activeExamName = selectedExamGroup?.examName || selectedExamName || '';
      const activeSessionId = selectedSession?.id || selectedSessionId || '';
      const lockRecord: PersistedSelectionLock = {
        isLocked: true,
        examName: activeExamName,
        examId: selectedSession?.examId,
        sessionKey: activeSessionId,
        sessionDate: toISTDateString(selectedSession?.date) || undefined,
        pin: entered,
      };
      setSelectionPin(entered);
      setIsSelectionLocked(true);
      if (activeExamName) setSelectedExamName(activeExamName);
      if (activeSessionId) setSelectedSessionId(activeSessionId);
      try {
        if (session?.institutionId) {
          localStorage.setItem(getLockStorageKey(session.institutionId), JSON.stringify(lockRecord));
        }
      } catch (_) {}
      setPinModalMode(null);
      setPinInput('');
      setPinError(null);
      return;
    }

    if (pinModalMode === 'unlock') {
      if (entered !== selectionPin) {
        setPinError('Incorrect PIN. Please try again.');
        return;
      }
      setIsSelectionLocked(false);
      setSelectionPin('');
      try {
        if (session?.institutionId) {
          localStorage.removeItem(getLockStorageKey(session.institutionId));
        }
      } catch (_) {}
      setPinModalMode(null);
      setPinInput('');
      setPinError(null);
    }
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: KioskTheme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(KIOSK_THEME_KEY, next);
        document.documentElement.classList.toggle('dark', next === 'dark');
      } catch (_) {}
      return next;
    });
  };

  const loadKioskData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      const res = await fetch(`/api/admin-attendance/data?_t=${Date.now()}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache, no-store, must-revalidate' },
      });
      if (res.status === 401) {
        setSession(null);
        setAllocations([]);
        setSavedAllotments([]);
        setSubmissions([]);
        return false;
      }
      const json = await res.json().catch(() => null);
      if (res.ok && json?.success && json.session) {
        setSession(json.session);
        setAllocations(Array.isArray(json.allocations) ? json.allocations : []);
        setActiveAllotment(json.activeAllotment || null);
        setSavedAllotments(Array.isArray(json.savedAllotments) ? json.savedAllotments : []);
        setSubmissions(Array.isArray(json.attendanceSubmissions) ? json.attendanceSubmissions : []);
        setReplacedInvigilators(
          json.replacedInvigilators && typeof json.replacedInvigilators === 'object'
            ? json.replacedInvigilators
            : {}
        );
        setInvigilatorDirectory(
          Array.isArray(json.invigilatorDirectory) ? json.invigilatorDirectory : []
        );
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsLoadingData(false);
      setIsCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    loadKioskData();
  }, [loadKioskData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    if (!email.trim() || !password) {
      setLoginError('Please enter both Admin Email and Password.');
      return;
    }
    setIsLoggingIn(true);
    try {
      const res = await fetch('/api/admin-attendance/login', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setLoginError(json?.error || 'Invalid Admin Email or Password.');
        return;
      }
      setPassword('');
      setSession(json.session);
      await loadKioskData();
    } catch (err: any) {
      setLoginError(err?.message || 'Unable to sign in.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin-attendance/logout', {
        method: 'POST',
        cache: 'no-store',
      });
    } catch (_) {}
    setSession(null);
    setAllocations([]);
    setActiveAllotment(null);
    setSavedAllotments([]);
    setSubmissions([]);
    setActiveRoom(null);
    setAttendanceMap({});
    setSelectedExamName('');
    setSelectedSessionId('');
    setPinModalMode(null);
    setPinInput('');
    setPinError(null);
    // Preserve persisted lock in localStorage across logout/re-login until explicitly unlocked with PIN
    setEmail('');
    setPassword('');
  };

  // Build active-first exam groups using shared pure-IST helper (1:1 with Invigilator Admin)
  const examGroups: AttendanceExamGroup[] = useMemo(
    () => buildAttendanceExamGroups(allocations, activeAllotment, savedAllotments),
    [allocations, activeAllotment, savedAllotments]
  );

  // Immediately read persisted lock record whenever session.institutionId is resolved
  const persistedLock = useMemo(
    () => readPersistedLock(session?.institutionId),
    [session?.institutionId, readPersistedLock, isSelectionLocked]
  );

  // Restore locked state + exact locked exam/session before any default auto-selection runs
  useEffect(() => {
    if (!session?.institutionId) return;
    const saved = readPersistedLock(session.institutionId);
    if (!saved) return;

    if (!isSelectionLocked) setIsSelectionLocked(true);
    if (selectionPin !== saved.pin) setSelectionPin(saved.pin);

    if (examGroups.length === 0) return;

    const matchedGroup =
      (saved.examName
        ? examGroups.find((g) => g.examName === saved.examName)
        : undefined) ||
      (saved.examId
        ? examGroups.find((g) => g.sessions.some((s) => s.examId === saved.examId))
        : undefined);

    if (matchedGroup) {
      if (selectedExamName !== matchedGroup.examName) {
        setSelectedExamName(matchedGroup.examName);
      }
      const matchedSession =
        (saved.sessionKey
          ? matchedGroup.sessions.find((s) => s.id === saved.sessionKey)
          : undefined) ||
        (saved.sessionDate
          ? matchedGroup.sessions.find((s) => toISTDateString(s.date) === saved.sessionDate)
          : undefined);
      if (matchedSession && selectedSessionId !== matchedSession.id) {
        setSelectedSessionId(matchedSession.id);
      }
    }
  }, [session?.institutionId, examGroups, readPersistedLock, isSelectionLocked, selectionPin, selectedExamName, selectedSessionId]);

  const selectedExamGroup: AttendanceExamGroup | null = useMemo(() => {
    if (examGroups.length === 0) return null;
    if (selectedExamName) {
      const found = examGroups.find((g) => g.examName === selectedExamName);
      if (found) return found;
    }
    if (persistedLock) {
      const lockedGroup =
        (persistedLock.examName
          ? examGroups.find((g) => g.examName === persistedLock.examName)
          : undefined) ||
        (persistedLock.examId
          ? examGroups.find((g) => g.sessions.some((s) => s.examId === persistedLock.examId))
          : undefined);
      if (lockedGroup) return lockedGroup;
    }
    return examGroups[0];
  }, [examGroups, selectedExamName, persistedLock]);

  const availableSessions: AttendanceSessionItem[] = useMemo(
    () => selectedExamGroup?.sessions || [],
    [selectedExamGroup]
  );

  const selectedSession: AttendanceSessionItem | null = useMemo(() => {
    if (availableSessions.length === 0) return null;
    if (selectedSessionId) {
      const found = availableSessions.find((s) => s.id === selectedSessionId);
      if (found) return found;
    }
    if (persistedLock) {
      const lockedSess =
        (persistedLock.sessionKey
          ? availableSessions.find((s) => s.id === persistedLock.sessionKey)
          : undefined) ||
        (persistedLock.sessionDate
          ? availableSessions.find((s) => toISTDateString(s.date) === persistedLock.sessionDate)
          : undefined);
      if (lockedSess) return lockedSess;
    }
    return pickDefaultActiveSession(availableSessions);
  }, [availableSessions, selectedSessionId, persistedLock]);

  useEffect(() => {
    if (persistedLock) return;
    if (selectedExamGroup && selectedExamName !== selectedExamGroup.examName) {
      setSelectedExamName(selectedExamGroup.examName);
    }
  }, [selectedExamGroup, selectedExamName, persistedLock]);

  useEffect(() => {
    if (persistedLock) return;
    if (selectedSession && selectedSessionId !== selectedSession.id) {
      setSelectedSessionId(selectedSession.id);
    }
  }, [selectedSession, selectedSessionId, persistedLock]);

  // Sequential room list for the selected session
  const roomRows: AttendanceRoomRow[] = useMemo(() => {
    const rows = buildSessionRoomRows(selectedSession);
    return [...rows].sort((a, b) =>
      String(a.roomNo).localeCompare(String(b.roomNo), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
  }, [selectedSession]);

  const findRoomSubmission = useCallback(
    (roomNo: string) => {
      if (!selectedSession) return null;
      const targetDate = toISTDateString(selectedSession.date);
      const targetRoom = String(roomNo).trim().toLowerCase();
      return (
        submissions.find((s) => {
          if (String(s.roomNo).trim().toLowerCase() !== targetRoom) return false;
          if (s.examinationId && selectedSession.id && s.examinationId === selectedSession.id) {
            return true;
          }
          const subDate = toISTDateString(s.date);
          return Boolean(targetDate && subDate && subDate === targetDate);
        }) || null
      );
    },
    [submissions, selectedSession]
  );

  // Helper to extract & sort students strictly Subject-wise -> Register / Roll Number-wise (ascending)
  const extractOrderedRoomStudents = useCallback(
    (room: AttendanceRoomRow | null, sess: AttendanceSessionItem | null): KioskStudent[] => {
      if (!room || !sess?.allocation) return [];
      const targetRoom = String(room.roomNo).trim().toLowerCase();
      const list: KioskStudent[] = [];

      for (const rp of sess.allocation.roomPlans || []) {
        if (String(rp.roomNo).trim().toLowerCase() !== targetRoom) continue;
        for (const bench of rp.benches || []) {
          for (const seat of bench.seats || []) {
            if (!seat?.student?.rollNo) continue;
            const pos =
              seat.position === 'SIDE_A'
                ? 'Left'
                : seat.position === 'SIDE_B'
                  ? 'Right'
                  : seat.position === 'CENTER'
                    ? 'Center'
                    : '';
            list.push({
              registerNumber: String(seat.student.rollNo).trim(),
              studentName: seat.student.name || 'Candidate',
              section: seat.student.section || '',
              subject: seat.subjectName || room.subject || '',
              benchNumber: `${bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R'}${bench.benchNumber}`,
              position: pos,
            });
          }
        }
      }

      const seen = new Set<string>();
      const deduped = list.filter((s) => {
        const k = s.registerNumber.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });

      deduped.sort((a, b) => {
        const subA = (a.subject || '').trim().toLowerCase();
        const subB = (b.subject || '').trim().toLowerCase();
        if (subA !== subB) {
          return subA.localeCompare(subB, undefined, { numeric: true, sensitivity: 'base' });
        }
        return a.registerNumber.localeCompare(b.registerNumber, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      });

      return deduped;
    },
    []
  );

  const activeRoomStudents: KioskStudent[] = useMemo(
    () => extractOrderedRoomStudents(activeRoom, selectedSession),
    [activeRoom, selectedSession, extractOrderedRoomStudents]
  );

  const activeRoomSubmission = useMemo(
    () => (activeRoom ? findRoomSubmission(activeRoom.roomNo) : null),
    [activeRoom, findRoomSubmission]
  );
  const isActiveRoomLocked = Boolean(activeRoomSubmission);

  const getRoomReplaceKey = useCallback(
    (roomNo: string) => `${selectedSession?.id || 'session'}__${roomNo}`,
    [selectedSession?.id]
  );

  const showNotice = useCallback(
    (type: 'success' | 'error' | 'locked', message: string, durationMs = 4000) => {
      setStatusNotice({ type, message });
      if (durationMs > 0) {
        window.setTimeout(() => {
          setStatusNotice((curr) => (curr?.message === message ? null : curr));
        }, durationMs);
      }
    },
    []
  );

  const mainContainerRef = useRef<HTMLElement | null>(null);

  const resetScrollToTop = useCallback(() => {
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (mainContainerRef.current) {
      mainContainerRef.current.scrollTop = 0;
    }
  }, []);

  // Reset scroll to the very top whenever a room attendance view opens or changes
  useEffect(() => {
    if (!activeRoom) return;
    resetScrollToTop();
    const rafId = window.requestAnimationFrame(() => {
      resetScrollToTop();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [activeRoom?.roomNo, resetScrollToTop]);

  const handleOpenRoom = (room: AttendanceRoomRow) => {
    setSubmitError(null);
    setStatusNotice(null);
    setActiveRoom(room);
    resetScrollToTop();
    const existing = findRoomSubmission(room.roomNo);
    const students = extractOrderedRoomStudents(room, selectedSession);
    const initial: Record<string, 'Present' | 'Absent'> = {};
    // Default every allocated student to Present on Take Attendance
    for (const s of students) {
      initial[s.registerNumber] = 'Present';
    }
    if (existing && Array.isArray(existing.records)) {
      for (const r of existing.records) {
        if (r?.registerNumber) {
          initial[String(r.registerNumber).trim()] =
            r.status === 'Absent' ? 'Absent' : 'Present';
        }
      }
    }
    setAttendanceMap(initial);
  };

  const handleOpenReplaceModal = (room: AttendanceRoomRow) => {
    const existing = replacedInvigilators[getRoomReplaceKey(room.roomNo)];
    const currentName = existing?.name || room.invigilator || '';
    const matched = invigilatorDirectory.find(
      (inv) => inv.name.toLowerCase() === currentName.toLowerCase()
    );
    setSelectedReplacementId(matched?.id || '');
    setReplaceModalRoom(room);
  };

  const handleSaveReplacement = async () => {
    if (!replaceModalRoom || !selectedSession || !selectedReplacementId) return;
    const chosen = invigilatorDirectory.find((inv) => inv.id === selectedReplacementId);
    if (!chosen) return;

    setIsSavingReplacement(true);
    try {
      const res = await fetch('/api/admin-attendance/replace-invigilator', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: selectedSession.id,
          roomNo: replaceModalRoom.roomNo,
          date: toISTDateString(selectedSession.date),
          newInvigilatorId: chosen.id,
          newInvigilatorName: chosen.name,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        showNotice('error', json?.error || 'Could not update invigilator. Please try again.');
        return;
      }
      if (json.replacedInvigilators) {
        setReplacedInvigilators(json.replacedInvigilators);
      }
      if (Array.isArray(json.attendanceSubmissions)) {
        setSubmissions(json.attendanceSubmissions);
      }
      showNotice(
        'success',
        `Room ${replaceModalRoom.roomNo} invigilator updated to ${chosen.name}.`
      );
      setReplaceModalRoom(null);
      setSelectedReplacementId('');
    } catch (err: any) {
      showNotice('error', err?.message || 'Network error while updating invigilator.');
    } finally {
      setIsSavingReplacement(false);
    }
  };

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    for (const s of activeRoomStudents) {
      const st = attendanceMap[s.registerNumber] || 'Present';
      if (st === 'Absent') absent++;
      else present++;
    }
    return {
      total: activeRoomStudents.length,
      present,
      absent,
      isComplete: activeRoomStudents.length > 0,
    };
  }, [activeRoomStudents, attendanceMap]);

  const absentStudents = useMemo(
    () => activeRoomStudents.filter((s) => attendanceMap[s.registerNumber] === 'Absent'),
    [activeRoomStudents, attendanceMap]
  );

  const handleSetStudentStatus = (registerNumber: string, status: 'Present' | 'Absent') => {
    if (isActiveRoomLocked) {
      showNotice('locked', LOCKED_ATTENDANCE_MESSAGE, 5000);
      return;
    }
    setAttendanceMap((prev) => ({
      ...prev,
      [registerNumber]: status,
    }));
  };

  const handleSubmitAttendance = async () => {
    if (!activeRoom || !selectedSession || !session || !summary.isComplete) return;
    if (isActiveRoomLocked) {
      showNotice('locked', LOCKED_ATTENDANCE_MESSAGE, 5000);
      return;
    }
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const now = new Date();
      const timeFormatted = now.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
      const dateISO = toISTDateString(selectedSession.date);
      const dutyId = `admin-kiosk-${selectedSession.id}-${activeRoom.roomNo}`;
      const replacement = replacedInvigilators[getRoomReplaceKey(activeRoom.roomNo)];
      const effectiveInvigilatorName =
        replacement?.name || activeRoom.invigilator || 'Admin Attendance';
      const effectiveInvigilatorId =
        replacement?.id || activeRoom.invigilatorId || session.institutionId;

      const records = activeRoomStudents.map((s) => ({
        registerNumber: s.registerNumber,
        studentName: s.studentName,
        section: s.section,
        subject: s.subject,
        benchNumber: s.benchNumber,
        position: s.position,
        status: attendanceMap[s.registerNumber] === 'Absent' ? 'Absent' : 'Present',
        markedAt: now.toISOString(),
      }));

      const submission = {
        id: `sub-${dutyId}-${Date.now()}`,
        dutyId,
        examinationId: selectedSession.id,
        examName: selectedSession.examName,
        subjectName: activeRoom.subject || selectedSession.subjects?.join(', ') || 'Examination',
        date: dateISO,
        sessionTime: selectedSession.formattedTimings || '',
        roomNo: activeRoom.roomNo,
        invigilatorId: effectiveInvigilatorId,
        invigilatorName: effectiveInvigilatorName,
        totalStudents: records.length,
        presentCount: summary.present,
        absentCount: summary.absent,
        submittedAt: timeFormatted,
        submittedTimestamp: now.toISOString(),
        isLocked: true,
        source: 'Admin',
        records,
      };

      const res = await fetch('/api/admin-attendance/submit', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ submission }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setIsConfirmSubmitOpen(false);
        setSubmitError(json?.error || 'Could not save attendance. Please try again.');
        return;
      }

      if (Array.isArray(json.attendanceSubmissions)) {
        setSubmissions(json.attendanceSubmissions);
      } else {
        setSubmissions((prev) => [submission, ...prev.filter((s) => s.dutyId !== dutyId)]);
      }
      setIsConfirmSubmitOpen(false);
      setIsSubmittedPopupOpen(true);
    } catch (err: any) {
      setIsConfirmSubmitOpen(false);
      setSubmitError(err?.message || 'Network error while submitting attendance.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isCheckingAuth) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <Loader2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400 animate-spin mb-2.5" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Loading DutyFlow Attendance...
        </p>
      </div>
    );
  }

  // =========================================================================
  // 1. STANDALONE RESTRICTED LOGIN VIEW (Zero Main Dashboard Links)
  // =========================================================================
  if (!session) {
    return (
      <main
        className="flex-1 w-full bg-slate-50 dark:bg-[#0B0F19] flex flex-col px-4 py-5 overflow-x-hidden overscroll-x-none"
        style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
      >
        <header className="w-full flex items-center justify-between gap-3 pb-4 shrink-0">
          <div className="inline-flex flex-col items-start text-left shrink-0">
            <div className="font-headline font-black text-[28px] tracking-tight text-slate-900 dark:text-white leading-none whitespace-nowrap">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </div>
            <p className="w-full text-[10.8px] font-semibold tracking-[0.025em] text-slate-500 dark:text-slate-400 mt-[5px] leading-none whitespace-nowrap">
              Your Smart Exam Partner
            </p>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="w-9 h-9 rounded-full bg-white hover:bg-slate-100 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-amber-300 flex items-center justify-center shadow-sm cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </header>

        <div className="my-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xl px-5 py-6 space-y-4">
          <div className="text-center">
            <h1 className="font-headline font-black text-2xl tracking-tight text-slate-900 dark:text-white">
              Admin Attendance
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-medium">
              Sign in with institution admin credentials
            </p>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-3.5">
            <div className="space-y-1">
              <Label htmlFor="kiosk-email" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Admin Email
              </Label>
              <Input
                id="kiosk-email"
                type="email"
                autoComplete="username"
                placeholder="admin@college.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-base"
                required
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="kiosk-password" className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Password
              </Label>
              <div className="relative">
                <Input
                  id="kiosk-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-base pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 p-1.5 cursor-pointer"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              disabled={isLoggingIn}
              className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer"
            >
              {isLoggingIn ? (
                <span className="flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Signing In...
                </span>
              ) : (
                'Sign In'
              )}
            </Button>
          </form>
        </div>

        <footer className="text-center pt-4 text-[10.5px] font-medium text-slate-400 dark:text-slate-500 shrink-0">
          &copy; {new Date().getFullYear()} DutyFlow. All rights reserved.
        </footer>
      </main>
    );
  }

  // =========================================================================
  // 2. STANDALONE AUTHENTICATED FLOOR-WALK VIEW (Zero Sidebar / Zero Links)
  // =========================================================================
  return (
    <div
      className="flex-1 w-full flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F19] overflow-x-hidden overscroll-x-none"
      style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
    >
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-[#0A0A0A] border-b border-slate-200 dark:border-slate-800 px-3.5 pt-3 pb-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="inline-flex flex-col items-start shrink-0">
            <span className="font-headline font-black text-[24px] tracking-tight text-slate-900 dark:text-white leading-none whitespace-nowrap">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </span>
            <span className="w-full text-[9.3px] font-semibold tracking-[0.025em] text-slate-500 dark:text-slate-400 mt-[4px] leading-none whitespace-nowrap">
              Your Smart Exam Partner
            </span>
          </div>

          <div className="flex items-start gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-amber-300 flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Log Out"
              title="Log Out"
              className="group flex flex-col items-center justify-center shrink-0 cursor-pointer text-rose-600 dark:text-rose-300"
            >
              <span className="w-8 h-8 rounded-full bg-rose-50 group-hover:bg-rose-100 dark:bg-rose-950/50 dark:group-hover:bg-rose-900/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center transition-colors">
                <LogOut className="w-3.5 h-3.5" />
              </span>
              <span className="text-[9px] leading-none mt-0.5 font-medium whitespace-nowrap">
                Log Out
              </span>
            </button>
          </div>
        </div>

        <div className="mt-2 bg-slate-100/80 dark:bg-[#141414] px-2.5 py-2">
          <p
            className="text-center font-headline font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap overflow-hidden text-ellipsis leading-tight"
            style={{ fontSize: 'clamp(9.5px, 2.9vw, 13.5px)' }}
            title={session.institutionName}
          >
            {session.institutionName}
          </p>
        </div>
      </header>

      <main
        ref={mainContainerRef}
        className="flex-1 w-full max-w-full overflow-x-hidden px-3 py-3 space-y-3"
      >
        {statusNotice && (
          <div
            role="status"
            className={cn(
              'w-full rounded-xl border px-3 py-2 text-xs font-semibold flex items-start gap-2',
              statusNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : statusNotice.type === 'locked'
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            )}
          >
            {statusNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : statusNotice.type === 'locked' ? (
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span className="break-words leading-snug">{statusNotice.message}</span>
          </div>
        )}

        {activeRoom ? (
          /* ================= TAKE / VIEW ATTENDANCE VIEW ================= */
          <div className="space-y-3 pb-10 w-full max-w-full overflow-x-hidden">
            {isActiveRoomLocked && (
              <div className="w-full rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 p-3 flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5 min-w-0">
                  <p className="text-[11px] font-extrabold uppercase tracking-wide">
                    Submitted &amp; Locked (Read-Only)
                  </p>
                  <p className="text-xs font-medium leading-snug break-words">
                    {LOCKED_ATTENDANCE_MESSAGE}
                  </p>
                </div>
              </div>
            )}

            {/* Compact Room Summary Header */}
            <div className="bg-gradient-to-br from-[#151241] via-[#1E2A5E] to-[#1E3A8A] text-white rounded-2xl p-4 space-y-2.5">
              <div className="space-y-0.5">
                <span className="text-[10px] uppercase tracking-wider text-indigo-200/80 font-bold block">
                  Subject(s)
                </span>
                <h2 className="font-headline font-black text-base leading-snug break-words">
                  {activeRoom.subject || 'Examination'}
                </h2>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15 text-center">
                <div className="bg-white/10 rounded-lg px-2 py-1.5 flex flex-col items-center justify-center text-center min-w-0">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Room No.</span>
                  <span className="font-extrabold text-[28px] leading-tight truncate max-w-full">{activeRoom.roomNo}</span>
                </div>
                <div className="bg-white/10 rounded-lg px-2 py-1.5 flex flex-col items-center justify-center text-center min-w-0">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Timing</span>
                  <span className="font-bold text-[10px] leading-tight block">
                    {selectedSession?.formattedTimings || '—'}
                  </span>
                </div>
                <div className="bg-white/10 rounded-lg px-2 py-1.5 flex flex-col items-center justify-center text-center min-w-0">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Strength</span>
                  <span className="font-extrabold text-[28px] leading-tight text-emerald-300">{summary.total}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setActiveRoom(null);
                  setSubmitError(null);
                  setStatusNotice(null);
                }}
                className="inline-flex items-center gap-1.5 py-1.5 px-1 text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 text-sm font-bold whitespace-nowrap transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Back to Dashboard</span>
              </button>
            </div>

            {/* Live Attendance Counts (Top) */}
            <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-1.5">
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                  <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                    <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase">Total</div>
                    <div className="text-sm font-black text-slate-900 dark:text-white">{summary.total}</div>
                  </div>
                </div>
                <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                  <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                    <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Present</div>
                    <div className="text-sm font-black text-emerald-700 dark:text-emerald-300">{summary.present}</div>
                  </div>
                </div>
                <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                  <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                    <div className="text-[9px] font-bold text-rose-600 dark:text-rose-400 uppercase">Absent</div>
                    <div className="text-sm font-black text-rose-700 dark:text-rose-300">{summary.absent}</div>
                  </div>
                </div>
              </div>
              {!isActiveRoomLocked && (
                <p className="text-[10.5px] text-center font-medium text-slate-500 dark:text-slate-400">
                  All students default to <span className="font-bold text-emerald-600 dark:text-emerald-400">Present</span>. Tap <span className="font-bold text-rose-600 dark:text-rose-400">A</span> only for absentees.
                </p>
              )}
            </div>

            {submitError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs">
                {submitError}
              </div>
            )}

            {/* Strict Mobile-Fit Student List (Subject-wise -> Roll No. asc) */}
            <div className="space-y-2 w-full max-w-full overflow-x-hidden">
              {activeRoomStudents.map((student, idx) => {
                const st = attendanceMap[student.registerNumber] || 'Present';
                const isPresent = st === 'Present';
                const isAbsent = st === 'Absent';
                const prevSub = idx > 0 ? activeRoomStudents[idx - 1].subject.trim() : null;
                const curSub = student.subject.trim();
                const showHeader = curSub && (prevSub === null || prevSub.toLowerCase() !== curSub.toLowerCase());

                return (
                  <React.Fragment key={student.registerNumber}>
                    {showHeader && (
                      <div className="w-full text-center px-2.5 py-2 rounded-lg bg-[#1E2A5E] dark:bg-indigo-600 font-headline font-black text-[16.5px] leading-snug text-white break-words shadow-sm">
                        {curSub}
                      </div>
                    )}
                    <div
                      onClick={() => {
                        if (isActiveRoomLocked) {
                          showNotice('locked', LOCKED_ATTENDANCE_MESSAGE, 5000);
                        }
                      }}
                      className={cn(
                        'w-full max-w-full p-2.5 rounded-xl border transition-all overflow-hidden',
                        isPresent
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                          : 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800',
                        isActiveRoomLocked && 'cursor-not-allowed'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-black text-xs bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 shrink-0">
                              {student.registerNumber}
                            </span>
                            {student.benchNumber && (
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                                {student.benchNumber}
                              </span>
                            )}
                          </div>
                          <p className="font-headline font-bold text-[13.5px] text-slate-900 dark:text-slate-100 leading-snug break-words">
                            {student.studentName}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            aria-disabled={isActiveRoomLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetStudentStatus(student.registerNumber, 'Present');
                            }}
                            className={cn(
                              'w-12 h-9 rounded-lg font-black text-sm leading-none flex items-center justify-center',
                              isActiveRoomLocked ? 'cursor-not-allowed opacity-90' : 'cursor-pointer',
                              isPresent
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            )}
                          >
                            P
                          </button>
                          <button
                            type="button"
                            aria-disabled={isActiveRoomLocked}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSetStudentStatus(student.registerNumber, 'Absent');
                            }}
                            className={cn(
                              'w-12 h-9 rounded-lg font-black text-sm leading-none flex items-center justify-center',
                              isActiveRoomLocked ? 'cursor-not-allowed opacity-90' : 'cursor-pointer',
                              isAbsent
                                ? 'bg-rose-600 text-white'
                                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            )}
                          >
                            A
                          </button>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            {!isActiveRoomLocked && (
              <>
                {/* Live Attendance Counts (Bottom — Confirm Before Submission) */}
                <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-1.5">
                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                      <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                        <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase">Total</div>
                        <div className="text-sm font-black text-slate-900 dark:text-white">{summary.total}</div>
                      </div>
                    </div>
                    <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                      <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                        <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Present</div>
                        <div className="text-sm font-black text-emerald-700 dark:text-emerald-300">{summary.present}</div>
                      </div>
                    </div>
                    <div className="p-[1.5px] rounded-lg bg-gradient-to-r from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70 box-border">
                      <div className="w-full h-full p-1.5 rounded-[6.5px] bg-white dark:bg-[#141414] flex flex-col items-center justify-center">
                        <div className="text-[9px] font-bold text-rose-600 dark:text-rose-400 uppercase">Absent</div>
                        <div className="text-sm font-black text-rose-700 dark:text-rose-300">{summary.absent}</div>
                      </div>
                    </div>
                  </div>
                  <p className="text-[10.5px] text-center font-medium text-slate-500 dark:text-slate-400">
                    Please confirm the list of absentees before submission.
                  </p>
                </div>

                {/* Live Absentees Confirmation List */}
                <div className="w-full max-w-full rounded-xl border border-rose-300 dark:border-rose-800/80 bg-white dark:bg-[#141414] overflow-hidden shadow-sm">
                  <div className="px-3 py-2 bg-rose-50 dark:bg-rose-950/50 border-b border-rose-200 dark:border-rose-800/70 flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wide text-rose-800 dark:text-rose-200">
                      Absentees Confirmation List
                    </span>
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-md bg-rose-600 text-white shrink-0">
                      {absentStudents.length}
                    </span>
                  </div>

                  {absentStudents.length === 0 ? (
                    <div className="px-3 py-3 text-center text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50/40 dark:bg-emerald-950/20">
                      No absentees marked — all students are Present.
                    </div>
                  ) : (
                    <div className="w-full max-w-full overflow-x-hidden">
                      <table className="w-full table-fixed border-collapse text-left">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-[10px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                            <th className="w-[38px] px-2 py-1.5 text-center">#</th>
                            <th className="w-[96px] px-2 py-1.5">Reg. No.</th>
                            <th className="px-2 py-1.5">Student Name</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
                          {absentStudents.map((student, idx) => (
                            <tr
                              key={student.registerNumber}
                              className="bg-rose-50/30 dark:bg-rose-950/15"
                            >
                              <td className="px-2 py-2 text-center text-xs font-black text-rose-700 dark:text-rose-300 align-top">
                                {idx + 1}
                              </td>
                              <td className="px-2 py-2 font-mono text-xs font-bold text-slate-900 dark:text-white break-all align-top">
                                {student.registerNumber}
                              </td>
                              <td className="px-2 py-2 text-xs font-semibold text-slate-900 dark:text-slate-100 break-words leading-snug align-top">
                                {student.studentName}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                <div className="flex justify-center w-full">
                  <Button
                    type="button"
                    disabled={!summary.isComplete || isSubmitting}
                    onClick={() => {
                      if (isActiveRoomLocked) {
                        showNotice('locked', LOCKED_ATTENDANCE_MESSAGE, 5000);
                        return;
                      }
                      setSubmitError(null);
                      setIsConfirmSubmitOpen(true);
                    }}
                    className="w-full max-w-full h-12 px-6 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-extrabold text-[17px] leading-tight tracking-wide gap-2 cursor-pointer disabled:opacity-50 shadow-md"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                        <span>Submitting Attendance...</span>
                      </>
                    ) : (
                      <>
                        <FileCheck2 className="w-5 h-5 shrink-0" />
                        <span>Submit Attendance</span>
                      </>
                    )}
                  </Button>
                </div>
              </>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => {
                  setActiveRoom(null);
                  setSubmitError(null);
                  setStatusNotice(null);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-sky-200 hover:bg-sky-300 border border-sky-300 text-black text-xs font-bold transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0 text-black" />
                <span>Back</span>
              </button>
            </div>
          </div>
        ) : (
          /* ================= EXAM, SESSION & ROOM LIST ================= */
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h1 className="font-headline font-black text-base text-slate-900 dark:text-white tracking-tight">
                Admin Attendance
              </h1>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={loadKioskData}
                disabled={isLoadingData}
                className="h-8 px-2.5 rounded-md text-[11px] font-bold gap-1 cursor-pointer"
              >
                <RefreshCw className={cn('w-3 h-3', isLoadingData && 'animate-spin')} />
                <span>Refresh</span>
              </Button>
            </div>

            {/* Distinct Color-Coded Examination & Session Selectors + Lock Selection Toggle */}
            <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="space-y-1">
                <Label
                  htmlFor="kiosk-exam"
                  className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
                >
                  Select Examination
                </Label>
                <select
                  id="kiosk-exam"
                  disabled={isSelectionLocked}
                  value={selectedExamGroup?.examName || ''}
                  onChange={(e) => {
                    const name = e.target.value;
                    setSelectedExamName(name);
                    const g = examGroups.find((x) => x.examName === name);
                    setSelectedSessionId(
                      pickDefaultActiveSession(g?.sessions || [])?.id || ''
                    );
                  }}
                  className={cn(
                    'w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 text-[13px] font-extrabold tracking-wide text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400',
                    isSelectionLocked && 'opacity-70 pointer-events-none cursor-not-allowed'
                  )}
                >
                  {examGroups.length === 0 ? (
                    <option value="">No examinations found</option>
                  ) : (
                    examGroups.map((g) => (
                      <option key={g.examName} value={g.examName}>
                        {g.examName}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div className="space-y-1">
                <Label
                  htmlFor="kiosk-session"
                  className="text-[11px] font-extrabold uppercase tracking-wide text-slate-600 dark:text-slate-300 flex items-center gap-1.5"
                >
                  Select Session
                </Label>
                <select
                  id="kiosk-session"
                  disabled={isSelectionLocked}
                  value={selectedSession?.id || ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className={cn(
                    'w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 text-[13px] font-extrabold tracking-wide text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400',
                    isSelectionLocked && 'opacity-70 pointer-events-none cursor-not-allowed'
                  )}
                >
                  {availableSessions.length === 0 ? (
                    <option value="">No sessions available</option>
                  ) : (
                    availableSessions.map((sess) => (
                      <option key={sess.id} value={sess.id}>
                        {sess.formattedDate || sess.date} • {sess.formattedTimings || 'Session'}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <Button
                type="button"
                variant="outline"
                onClick={handleOpenPinModal}
                className={cn(
                  'w-full h-9 rounded-lg font-bold text-xs gap-1.5 cursor-pointer transition-colors',
                  isSelectionLocked
                    ? 'bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/50 border-amber-400 dark:border-amber-700 text-amber-900 dark:text-amber-200'
                    : 'bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/80 dark:hover:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                )}
              >
                {isSelectionLocked ? (
                  <>
                    <Unlock className="w-3.5 h-3.5 shrink-0" />
                    <span>Unlock Selection</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Lock Selection</span>
                  </>
                )}
              </Button>
            </div>

            {/* Ordered Room List — Multi-Shade Blue Gradient Border Cards */}
            <div className="space-y-3.5">
              {isLoadingData ? (
                <div className="p-8 text-center">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600 dark:text-indigo-400 mx-auto" />
                </div>
              ) : roomRows.length === 0 ? (
                <div className="p-6 text-center bg-white dark:bg-[#141414] rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  No allocated rooms found for the selected session.
                </div>
              ) : (
                roomRows.map((room) => {
                  const sub = findRoomSubmission(room.roomNo);
                  const isSubmitted = Boolean(sub);
                  const replacement = replacedInvigilators[getRoomReplaceKey(room.roomNo)];
                  const effectiveInvigilator = replacement?.name || room.invigilator || 'Unassigned';

                  return (
                    <article
                      key={room.roomNo}
                      className="bg-white dark:bg-[#141414] border-[3px] border-[#1E2A5E] rounded-2xl p-3.5 space-y-2.5 w-full max-w-full overflow-hidden shadow-sm"
                    >
                        {/* Room Header + Status */}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-1.5 font-headline font-black text-[19px] leading-tight text-slate-900 dark:text-white min-w-0">
                            <DoorOpen className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                            <span className="truncate">Room {room.roomNo}</span>
                          </div>
                          {isSubmitted ? (
                            <Badge className="rounded-md bg-emerald-600 text-white border-emerald-600 text-[10px] font-bold px-2 py-0.5 shrink-0">
                              Attendance Submitted
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[10px] font-bold px-2 py-0.5 shrink-0"
                            >
                              Attendance Pending
                            </Badge>
                          )}
                        </div>

                        {/* Session Timing */}
                        {selectedSession?.formattedTimings && (
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-300 min-w-0">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{selectedSession.formattedTimings}</span>
                          </div>
                        )}

                        {/* Total / Present / Absent Grid */}
                        {(() => {
                          const hasPresent = isSubmitted && sub;
                          const presentVal = hasPresent
                            ? typeof sub.presentCount === 'number'
                              ? sub.presentCount
                              : Array.isArray(sub.records)
                                ? sub.records.filter((r: any) => r?.status !== 'Absent').length
                                : 'N/A'
                            : 'N/A';
                          const absentVal = hasPresent
                            ? typeof sub.absentCount === 'number'
                              ? sub.absentCount
                              : Array.isArray(sub.records)
                                ? sub.records.filter((r: any) => r?.status === 'Absent').length
                                : 'N/A'
                            : 'N/A';

                          return (
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70">
                                <div className="rounded-[10.5px] bg-white dark:bg-[#141414] px-1.5 py-1.5 h-full flex flex-col items-center justify-center">
                                  <span className="block text-[10px] font-bold uppercase text-slate-500 dark:text-slate-400">
                                    Total
                                  </span>
                                  <span className="block text-[15px] font-black text-slate-900 dark:text-white">
                                    {room.studentCount}
                                  </span>
                                </div>
                              </div>
                              <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70">
                                <div className="rounded-[10.5px] bg-white dark:bg-[#141414] px-1.5 py-1.5 h-full flex flex-col items-center justify-center">
                                  <span
                                    className={cn(
                                      'block text-[10px] font-bold uppercase',
                                      hasPresent
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-slate-400 dark:text-slate-500'
                                    )}
                                  >
                                    Present
                                  </span>
                                  <span
                                    className={cn(
                                      'block font-black',
                                      hasPresent
                                        ? 'text-[15px] text-emerald-700 dark:text-emerald-300'
                                        : 'text-slate-400 dark:text-slate-500 text-xs pt-0.5'
                                    )}
                                  >
                                    {presentVal}
                                  </span>
                                </div>
                              </div>
                              <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70">
                                <div className="rounded-[10.5px] bg-white dark:bg-[#141414] px-1.5 py-1.5 h-full flex flex-col items-center justify-center">
                                  <span
                                    className={cn(
                                      'block text-[10px] font-bold uppercase',
                                      hasPresent
                                        ? 'text-rose-700 dark:text-rose-400'
                                        : 'text-slate-400 dark:text-slate-500'
                                    )}
                                  >
                                    Absent
                                  </span>
                                  <span
                                    className={cn(
                                      'block font-black',
                                      hasPresent
                                        ? 'text-[15px] text-rose-700 dark:text-rose-300'
                                        : 'text-slate-400 dark:text-slate-500 text-xs pt-0.5'
                                    )}
                                  >
                                    {absentVal}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* Subject Title */}
                        <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70">
                          <div className="rounded-[10.5px] bg-white dark:bg-[#141414] px-2.5 py-2">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                              Subject
                            </span>
                            <p className="text-[13.5px] font-bold text-slate-800 dark:text-slate-100 break-words leading-snug">
                              {room.subject || 'Prescribed Subjects'}
                            </p>
                          </div>
                        </div>

                        {/* Invigilator Name + Replace Invigilator */}
                        <div className="p-[1.5px] rounded-xl bg-gradient-to-br from-sky-300 via-blue-200 to-pink-300 dark:from-sky-400/70 dark:via-blue-300/60 dark:to-pink-400/70">
                          <div className="flex items-center justify-between gap-2 rounded-[10.5px] bg-white dark:bg-[#141414] px-2.5 py-2 min-w-0">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  Invigilator
                                </span>
                                {replacement && (
                                  <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300">
                                    Replaced
                                  </span>
                                )}
                              </div>
                              <p className="text-[16px] font-bold text-slate-900 dark:text-white break-words leading-snug">
                                {effectiveInvigilator}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleOpenReplaceModal(room)}
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1.5 rounded-md bg-slate-50 dark:bg-slate-900 border border-blue-300 dark:border-blue-700 text-blue-700 dark:text-sky-300 text-[10px] font-bold hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                            >
                              <UserCog className="w-3 h-3 shrink-0" />
                              <span className="whitespace-nowrap">Replace</span>
                            </button>
                          </div>
                        </div>

                        {/* Action Button */}
                        <Button
                          type="button"
                          onClick={() => handleOpenRoom(room)}
                          className={cn(
                            'w-full h-11 rounded-md font-bold text-[15px] cursor-pointer gap-1.5',
                            isSubmitted
                              ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700'
                              : 'bg-[#1E2A5E] hover:bg-[#151D42] text-white'
                          )}
                        >
                          {isSubmitted ? (
                            <>
                              <Lock className="w-3.5 h-3.5" />
                              <span>View Attendance</span>
                            </>
                          ) : (
                            <span>Take Attendance</span>
                          )}
                        </Button>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {/* PIN / Password Lock & Unlock Selection Modal */}
      <Dialog
        open={pinModalMode !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPinModalMode(null);
            setPinInput('');
            setPinError(null);
          }
        }}
      >
        <DialogContent className="w-[calc(100vw-32px)] max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl">
          <DialogHeader className="space-y-1">
            <DialogTitle className="font-headline font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
              {pinModalMode === 'unlock' ? (
                <Unlock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              ) : (
                <Lock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              )}
              {pinModalMode === 'unlock' ? 'Unlock Selection' : 'Lock Selection'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-300">
              {pinModalMode === 'unlock'
                ? 'Enter the PIN / password you set to unlock the examination and session dropdowns.'
                : 'Set a PIN / password to prevent accidental changes to the examination and session.'}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleConfirmPinModal} className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <Label
                htmlFor="kiosk-selection-pin"
                className="text-xs font-bold text-slate-700 dark:text-slate-200"
              >
                Enter PIN / Password
              </Label>
              <Input
                id="kiosk-selection-pin"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                autoFocus
                placeholder="e.g. 1234"
                value={pinInput}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '');
                  setPinInput(digitsOnly);
                  if (pinError) setPinError(null);
                }}
                className="h-11 rounded-lg bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-base font-bold tracking-widest"
              />
              {pinError && (
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{pinError}</span>
                </p>
              )}
            </div>

            <DialogFooter className="flex flex-row gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setPinModalMode(null);
                  setPinInput('');
                  setPinError(null);
                }}
                className="flex-1 h-9 rounded-lg text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className={cn(
                  'flex-1 h-9 rounded-lg text-white text-xs font-bold cursor-pointer',
                  pinModalMode === 'unlock'
                    ? 'bg-amber-600 hover:bg-amber-500'
                    : 'bg-indigo-600 hover:bg-indigo-500'
                )}
              >
                {pinModalMode === 'unlock' ? 'Unlock' : 'Lock'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Replace Invigilator Modal */}
      <Dialog
        open={Boolean(replaceModalRoom)}
        onOpenChange={(open) => {
          if (!open) {
            setReplaceModalRoom(null);
            setSelectedReplacementId('');
          }
        }}
      >
        <DialogContent className="w-[calc(100vw-32px)] max-w-[350px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-2xl">
          <DialogHeader className="space-y-1">
            <DialogTitle className="font-headline font-black text-base text-slate-900 dark:text-white flex items-center gap-2">
              <UserCog className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Replace Invigilator
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-300">
              Room {replaceModalRoom?.roomNo} — select a substitute invigilator from your institution.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label
              htmlFor="replace-invigilator-select"
              className="text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              Substitute Invigilator
            </Label>
            <select
              id="replace-invigilator-select"
              value={selectedReplacementId}
              onChange={(e) => setSelectedReplacementId(e.target.value)}
              className="w-full h-11 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-base font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">Select invigilator...</option>
              {invigilatorDirectory.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.name}
                  {inv.designation ? ` (${inv.designation})` : ''}
                </option>
              ))}
            </select>
            {invigilatorDirectory.length === 0 && (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                No invigilators found in the institution directory.
              </p>
            )}
          </div>

          <DialogFooter className="flex flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setReplaceModalRoom(null);
                setSelectedReplacementId('');
              }}
              className="flex-1 h-9 rounded-lg text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={!selectedReplacementId || isSavingReplacement}
              onClick={handleSaveReplacement}
              className="flex-1 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              {isSavingReplacement ? (
                <span className="flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Saving...
                </span>
              ) : (
                'Save Change'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pre-Submission Confirmation Pop-up (Yes / No) */}
      <Dialog
        open={isConfirmSubmitOpen}
        onOpenChange={(open) => {
          if (!isSubmitting) setIsConfirmSubmitOpen(open);
        }}
      >
        <DialogContent className="w-[calc(100vw-32px)] max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <AlertCircle className="w-7 h-7" />
          </div>
          <DialogHeader className="space-y-2 pt-2">
            <DialogTitle className="font-headline font-black text-base text-center text-slate-900 dark:text-white">
              Confirm Attendance Submission
            </DialogTitle>
            <DialogDescription className="text-center text-sm font-medium text-slate-700 dark:text-slate-200 leading-relaxed">
              {summary.absent === 0
                ? '0 students are marked Absent (All Present). Do you want to confirm and submit the attendance?'
                : `You have marked ${summary.absent} ${summary.absent === 1 ? 'student' : 'students'} as Absent. Do you want to confirm and submit the attendance?`}
            </DialogDescription>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 pt-0.5">
              Once submitted, attendance cannot be edited from this device.
            </p>
          </DialogHeader>
          <DialogFooter className="flex flex-row gap-2.5 pt-3">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={() => setIsConfirmSubmitOpen(false)}
              className="flex-1 h-10 rounded-xl font-bold text-sm border-slate-300 dark:border-slate-700 cursor-pointer"
            >
              No
            </Button>
            <Button
              type="button"
              disabled={isSubmitting}
              onClick={handleSubmitAttendance}
              className="flex-1 h-10 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold text-sm cursor-pointer"
            >
              {isSubmitting ? (
                <span className="flex items-center justify-center gap-1.5">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </span>
              ) : (
                'Yes'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Pop-up ("Your attendance is submitted" / "Thank you") */}
      <Dialog
        open={isSubmittedPopupOpen}
        onOpenChange={(open) => {
          setIsSubmittedPopupOpen(open);
          if (!open) setActiveRoom(null);
        }}
      >
        <DialogContent className="w-[calc(100vw-32px)] max-w-[340px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 text-center shadow-2xl">
          <div className="w-12 h-12 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <DialogHeader className="space-y-1.5 pt-2">
            <DialogTitle className="font-headline font-black text-base text-center text-slate-900 dark:text-white">
              Attendance Submitted
            </DialogTitle>
            <DialogDescription className="text-center text-sm font-medium text-slate-700 dark:text-slate-200 space-y-1">
              <span className="block">Your attendance is submitted</span>
              <span className="block">Thank you</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3">
            <Button
              type="button"
              onClick={() => {
                setIsSubmittedPopupOpen(false);
                setActiveRoom(null);
              }}
              className="w-full h-10 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              OK
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
