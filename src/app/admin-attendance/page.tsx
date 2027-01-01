'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  Check,
  XCircle,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  FileCheck2,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type KioskTheme = 'dark' | 'light';
const KIOSK_THEME_KEY = 'dutyflow_admin_attendance_kiosk_theme';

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
  const [savedAllotments, setSavedAllotments] = useState<any[]>([]);
  const [submissions, setSubmissions] = useState<any[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Selection state
  const [selectedExamName, setSelectedExamName] = useState('');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [activeRoom, setActiveRoom] = useState<AttendanceRoomRow | null>(null);

  // Taking attendance state
  const [attendanceMap, setAttendanceMap] = useState<Record<string, 'Present' | 'Absent' | 'Not Marked'>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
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
        setSavedAllotments(Array.isArray(json.savedAllotments) ? json.savedAllotments : []);
        setSubmissions(Array.isArray(json.attendanceSubmissions) ? json.attendanceSubmissions : []);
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
    setSavedAllotments([]);
    setSubmissions([]);
    setActiveRoom(null);
    setAttendanceMap({});
    setSelectedExamName('');
    setSelectedSessionId('');
    setEmail('');
    setPassword('');
  };

  // Build active-first exam groups using shared pure-IST helper
  const examGroups: AttendanceExamGroup[] = useMemo(
    () => buildAttendanceExamGroups(allocations, null, savedAllotments),
    [allocations, savedAllotments]
  );

  const selectedExamGroup: AttendanceExamGroup | null = useMemo(() => {
    if (examGroups.length === 0) return null;
    if (selectedExamName) {
      const found = examGroups.find((g) => g.examName === selectedExamName);
      if (found) return found;
    }
    return examGroups[0];
  }, [examGroups, selectedExamName]);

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

  // Extract & strictly sort students Subject-wise -> Register / Roll Number-wise (ascending)
  const activeRoomStudents: KioskStudent[] = useMemo(() => {
    if (!activeRoom || !selectedSession?.allocation) return [];
    const targetRoom = String(activeRoom.roomNo).trim().toLowerCase();
    const list: KioskStudent[] = [];

    for (const rp of selectedSession.allocation.roomPlans || []) {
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
            subject: seat.subjectName || activeRoom.subject || '',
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
  }, [activeRoom, selectedSession]);

  const handleOpenRoom = (room: AttendanceRoomRow) => {
    setSubmitError(null);
    setActiveRoom(room);
    const existing = findRoomSubmission(room.roomNo);
    const initial: Record<string, 'Present' | 'Absent' | 'Not Marked'> = {};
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

  const summary = useMemo(() => {
    let present = 0;
    let absent = 0;
    let notMarked = 0;
    for (const s of activeRoomStudents) {
      const st = attendanceMap[s.registerNumber] || 'Not Marked';
      if (st === 'Present') present++;
      else if (st === 'Absent') absent++;
      else notMarked++;
    }
    return {
      total: activeRoomStudents.length,
      present,
      absent,
      notMarked,
      isComplete: activeRoomStudents.length > 0 && notMarked === 0,
    };
  }, [activeRoomStudents, attendanceMap]);

  const handleMarkRestPresent = () => {
    setAttendanceMap((prev) => {
      const next = { ...prev };
      for (const s of activeRoomStudents) {
        if (!next[s.registerNumber] || next[s.registerNumber] === 'Not Marked') {
          next[s.registerNumber] = 'Present';
        }
      }
      return next;
    });
  };

  const handleSubmitAttendance = async () => {
    if (!activeRoom || !selectedSession || !session || !summary.isComplete) return;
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

      const records = activeRoomStudents.map((s) => ({
        registerNumber: s.registerNumber,
        studentName: s.studentName,
        section: s.section,
        subject: s.subject,
        benchNumber: s.benchNumber,
        position: s.position,
        status: attendanceMap[s.registerNumber] || 'Absent',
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
        invigilatorId: session.institutionId,
        invigilatorName: activeRoom.invigilator || 'Admin Attendance',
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
        setSubmitError(json?.error || 'Could not save attendance. Please try again.');
        return;
      }

      if (Array.isArray(json.attendanceSubmissions)) {
        setSubmissions(json.attendanceSubmissions);
      } else {
        setSubmissions((prev) => [submission, ...prev.filter((s) => s.dutyId !== dutyId)]);
      }
      setIsSubmittedPopupOpen(true);
    } catch (err: any) {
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
      <main className="flex-1 w-full bg-slate-50 dark:bg-[#0B0F19] flex flex-col px-4 py-5 overflow-x-hidden">
        <header className="w-full flex items-center justify-between gap-3 pb-4 shrink-0">
          <div className="flex flex-col items-start text-left">
            <div className="font-headline font-black text-2xl tracking-tight text-slate-900 dark:text-white leading-none">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 mt-1 leading-none">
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
                className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm"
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
                  className="rounded-xl h-11 bg-slate-50/80 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-sm pr-10"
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
    <div className="flex-1 w-full flex flex-col bg-[#F8FAFC] dark:bg-[#0B0F19] overflow-x-hidden">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-white dark:bg-[#0A0A0A] border-b border-slate-200 dark:border-slate-800 px-3.5 pt-3 pb-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col items-start min-w-0">
            <span className="font-headline font-black text-xl tracking-tight text-slate-900 dark:text-white leading-none">
              Duty<span className="text-indigo-600 dark:text-indigo-400">Flow</span>
            </span>
            <span className="text-[10.5px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 mt-0.5 leading-none">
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

      <main className="flex-1 w-full max-w-full overflow-x-hidden px-3 py-3 space-y-3">
        {activeRoom ? (
          /* ================= TAKE ATTENDANCE VIEW ================= */
          <div className="space-y-3 pb-10 w-full max-w-full overflow-x-hidden">
            <button
              type="button"
              onClick={() => {
                setActiveRoom(null);
                setSubmitError(null);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-400 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Room List</span>
            </button>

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
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/15">
                <div className="bg-white/10 rounded-lg px-2 py-1.5">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Room No.</span>
                  <span className="font-black text-sm">{activeRoom.roomNo}</span>
                </div>
                <div className="bg-white/10 rounded-lg px-2 py-1.5">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Timing</span>
                  <span className="font-bold text-[10px] leading-tight block">
                    {selectedSession?.formattedTimings || '—'}
                  </span>
                </div>
                <div className="bg-white/10 rounded-lg px-2 py-1.5">
                  <span className="text-[9px] text-indigo-200/80 uppercase font-bold block">Strength</span>
                  <span className="font-black text-sm text-emerald-300">{summary.total}</span>
                </div>
              </div>
            </div>

            {/* Live Attendance Counts */}
            <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 rounded-xl p-2.5 space-y-2">
              <div className="grid grid-cols-4 gap-1.5 text-center">
                <div className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800">
                  <div className="text-[9px] font-bold text-slate-500 dark:text-slate-400 uppercase">Total</div>
                  <div className="text-sm font-black">{summary.total}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40">
                  <div className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 uppercase">Present</div>
                  <div className="text-sm font-black text-emerald-700 dark:text-emerald-300">{summary.present}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40">
                  <div className="text-[9px] font-bold text-rose-600 dark:text-rose-400 uppercase">Absent</div>
                  <div className="text-sm font-black text-rose-700 dark:text-rose-300">{summary.absent}</div>
                </div>
                <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40">
                  <div className="text-[9px] font-bold text-amber-600 dark:text-amber-400 uppercase">Left</div>
                  <div className="text-sm font-black text-amber-700 dark:text-amber-300">{summary.notMarked}</div>
                </div>
              </div>
              {summary.notMarked > 0 && (
                <button
                  type="button"
                  onClick={handleMarkRestPresent}
                  className="w-full py-1.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-[11px] font-bold border border-indigo-200 dark:border-indigo-800 cursor-pointer"
                >
                  Mark All Remaining Present
                </button>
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
                const st = attendanceMap[student.registerNumber] || 'Not Marked';
                const isPresent = st === 'Present';
                const isAbsent = st === 'Absent';
                const prevSub = idx > 0 ? activeRoomStudents[idx - 1].subject.trim() : null;
                const curSub = student.subject.trim();
                const showHeader = curSub && (prevSub === null || prevSub.toLowerCase() !== curSub.toLowerCase());

                return (
                  <React.Fragment key={student.registerNumber}>
                    {showHeader && (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] font-extrabold uppercase tracking-wide text-indigo-700 dark:text-indigo-300 break-words">
                        {curSub}
                      </div>
                    )}
                    <div
                      className={cn(
                        'w-full max-w-full p-2.5 rounded-xl border transition-all overflow-hidden',
                        isPresent
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800'
                          : isAbsent
                            ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800'
                            : 'bg-white dark:bg-[#141414] border-slate-200 dark:border-slate-800'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 w-full min-w-0">
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-black text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 shrink-0">
                              {student.registerNumber}
                            </span>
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

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setAttendanceMap((prev) => ({
                                ...prev,
                                [student.registerNumber]: 'Present',
                              }))
                            }
                            className={cn(
                              'h-9 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center gap-1 cursor-pointer',
                              isPresent
                                ? 'bg-emerald-600 text-white'
                                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            )}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>P</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAttendanceMap((prev) => ({
                                ...prev,
                                [student.registerNumber]: 'Absent',
                              }))
                            }
                            className={cn(
                              'h-9 px-2.5 rounded-lg font-extrabold text-[11px] flex items-center gap-1 cursor-pointer',
                              isAbsent
                                ? 'bg-rose-600 text-white'
                                : 'bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                            )}
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>A</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
            </div>

            <Button
              type="button"
              disabled={!summary.isComplete || isSubmitting}
              onClick={handleSubmitAttendance}
              className="w-full h-11 rounded-xl bg-[#1E2A5E] hover:bg-[#17214B] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-extrabold text-xs tracking-wide gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Submitting Attendance...</span>
                </>
              ) : (
                <>
                  <FileCheck2 className="w-4 h-4" />
                  <span>
                    {summary.isComplete
                      ? 'Submit Attendance'
                      : `Mark All Candidates (${summary.notMarked} Left)`}
                  </span>
                </>
              )}
            </Button>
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

            {/* Examination & Session Selectors */}
            <div className="bg-white dark:bg-[#141414] border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="space-y-1">
                <Label htmlFor="kiosk-exam" className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  Select Examination
                </Label>
                <select
                  id="kiosk-exam"
                  value={selectedExamGroup?.examName || ''}
                  onChange={(e) => {
                    const name = e.target.value;
                    setSelectedExamName(name);
                    const g = examGroups.find((x) => x.examName === name);
                    setSelectedSessionId(
                      pickDefaultActiveSession(g?.sessions || [])?.id || ''
                    );
                  }}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-bold text-slate-900 dark:text-white"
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
                <Label htmlFor="kiosk-session" className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                  Select Session
                </Label>
                <select
                  id="kiosk-session"
                  value={selectedSession?.id || ''}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="w-full h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-bold text-slate-900 dark:text-white"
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
            </div>

            {/* Ordered Room List */}
            <div className="space-y-2.5">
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

                  return (
                    <article
                      key={room.roomNo}
                      className="bg-white dark:bg-[#141414] border-[1.5px] border-slate-200 dark:border-slate-700 rounded-xl p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-headline font-black text-base text-slate-900 dark:text-white">
                          <DoorOpen className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                          <span>Room {room.roomNo}</span>
                        </div>
                        {isSubmitted ? (
                          <Badge className="bg-emerald-600 text-white border-emerald-600 text-[10px] font-bold px-2 py-0.5">
                            Attendance Submitted
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800 text-[10px] font-bold px-2 py-0.5"
                          >
                            Attendance Pending
                          </Badge>
                        )}
                      </div>

                      <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                        <p className="font-semibold break-words">
                          {room.subject || 'Prescribed Subjects'}
                        </p>
                        <div className="flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
                          <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>{room.studentCount} Students</span>
                        </div>
                      </div>

                      <Button
                        type="button"
                        onClick={() => handleOpenRoom(room)}
                        className={cn(
                          'w-full h-9 rounded-md font-bold text-xs cursor-pointer',
                          isSubmitted
                            ? 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-300 dark:border-slate-700'
                            : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                        )}
                      >
                        {isSubmitted ? 'View / Update Attendance' : 'Take Attendance'}
                      </Button>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>

      {/* Confirmation Pop-up ("Your attendance is submitted. Thank you.") */}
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
            <DialogDescription className="text-center text-sm font-medium text-slate-700 dark:text-slate-200">
              Your attendance is submitted. Thank you.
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
