"use client";

import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import {
  StudentSession,
  StudentExaminationDetail,
  StudentAuthResult,
} from './student-portal-types';
import {
  getStudentSession,
  setStudentSession,
  clearStudentSession,
  authenticateStudent,
  changeStudentPin,
  getStudentExaminations,
  syncStudentPortalFromCloud,
} from './student-portal-service';
import { supabase } from './supabase';
import { normalizeStudentPhotoUrl } from './student-master-service';

export interface PortalSeatingRoomConfig {
  roomNo: string;
  leftBenches: number;
  middleBenches: number;
  rightBenches: number;
  totalBenches?: number;
}

export type StudentPortalTheme = 'dark' | 'light';

const PORTAL_THEME_KEY = 'dutyflow_student_portal_theme';

interface StudentPortalContextType {
  session: StudentSession | null;
  isAuthenticated: boolean;
  examinations: StudentExaminationDetail[];
  publishedHallTicket: any | null;
  seatingRooms: PortalSeatingRoomConfig[];
  portalTheme: StudentPortalTheme;
  togglePortalTheme: () => void;
  isLoading: boolean;
  isSyncing: boolean;
  lastSyncedAt: string | null;
  isPinModalOpen: boolean;
  setIsPinModalOpen: (open: boolean) => void;
  refreshExaminations: () => Promise<void>;
  loadFullHallTicketData: () => Promise<any | null>;
  login: (institutionCode: string, registerNumber: string, pin: string) => Promise<StudentAuthResult>;
  logout: () => void;
  changePin: (currentPin: string, newPin: string) => Promise<{ success: boolean; error?: string }>;
}

const StudentPortalContext = createContext<StudentPortalContextType | undefined>(undefined);

export function StudentPortalProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<StudentSession | null>(null);
  const [examinations, setExaminations] = useState<StudentExaminationDetail[]>([]);
  const [publishedHallTicket, setPublishedHallTicket] = useState<any | null>(null);
  const [seatingRooms, setSeatingRooms] = useState<PortalSeatingRoomConfig[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [portalTheme, setPortalTheme] = useState<StudentPortalTheme>('dark');
  const sessionRef = useRef<StudentSession | null>(null);
  const examinationsRef = useRef<StudentExaminationDetail[]>([]);
  const activeSyncAbortRef = useRef<AbortController | null>(null);
  const syncRequestIdRef = useRef<number>(0);

  // Load persisted Student Portal theme preference on mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(PORTAL_THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        setPortalTheme(saved);
        document.documentElement.classList.toggle('dark', saved === 'dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch (_) {}
  }, []);

  const togglePortalTheme = useCallback(() => {
    setPortalTheme((prev) => {
      const next: StudentPortalTheme = prev === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(PORTAL_THEME_KEY, next);
          document.documentElement.classList.toggle('dark', next === 'dark');
        } catch (_) {}
      }
      return next;
    });
  }, []);

  // Keep sessionRef and examinationsRef in sync for event listeners and async calls
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    examinationsRef.current = examinations;
  }, [examinations]);

  // Synchronizes student data with cloud server (strictly guarded by AbortController + request ID + exact student match)
  const syncWithCloud = useCallback(async (activeSession: StudentSession | null) => {
    if (!activeSession?.registerNumber || !activeSession?.institutionCode) return;

    const expectedInstId = activeSession.institutionId;
    const expectedRegNo = activeSession.registerNumber.trim().toUpperCase();

    // Cancel any previous in-flight request so stale responses can never overwrite current student state
    if (activeSyncAbortRef.current) {
      activeSyncAbortRef.current.abort();
    }
    const controller = new AbortController();
    activeSyncAbortRef.current = controller;
    const requestId = ++syncRequestIdRef.current;

    setIsSyncing(true);

    try {
      const res = await syncStudentPortalFromCloud(
        activeSession.institutionCode,
        activeSession.institutionId,
        expectedRegNo,
        controller.signal
      );

      // Strictly discard response if aborted, superseded, logged out, or student changed
      const cur = sessionRef.current;
      if (
        controller.signal.aborted ||
        requestId !== syncRequestIdRef.current ||
        !cur ||
        cur.institutionId !== expectedInstId ||
        cur.registerNumber.trim().toUpperCase() !== expectedRegNo
      ) {
        return;
      }

      if (res.success) {
        // Double-check returned payload belongs strictly to expectedRegNo (if server returned a student/masterProfile)
        const returnedReg = String(
          res.masterProfile?.registerNumber || res.student?.rollNo || ''
        ).trim().toUpperCase();
        if (returnedReg && returnedReg !== expectedRegNo) {
          console.warn(`[StudentPortal] Discarded mismatched payload: expected ${expectedRegNo}, got ${returnedReg}`);
          return;
        }

        setPublishedHallTicket(res.publishedHallTicket || null);
        if (Array.isArray(res.seatingRooms)) {
          setSeatingRooms(res.seatingRooms);
        }
        if (Array.isArray(res.examinations) && res.examinations.length > 0) {
          setExaminations(res.examinations);
          setLastSyncedAt(new Date().toISOString());
        } else {
          // Clear stale cached exams if cloud confirms 0 published examinations
          if (typeof window !== 'undefined') {
            localStorage.removeItem(`dutyflow_${activeSession.institutionId}_student_exams_${expectedRegNo}`);
            if (activeSession.institutionCode) {
              localStorage.removeItem(`dutyflow_${activeSession.institutionCode}_student_exams_${expectedRegNo}`);
            }
            localStorage.removeItem(`dutyflow_001_student_exams_${expectedRegNo}`);
          }
          setExaminations([]);
          setLastSyncedAt(new Date().toISOString());
        }

        // Reconcile student profile & Supabase Storage photo updates if changed in admin roster
        const rawPhotoUrl =
          res.masterProfile?.photoUrl ||
          res.publishedHallTicket?.profile?.photoUrl ||
          res.publishedHallTicket?.profile?.photo_url ||
          (res.student as any)?.photoUrl ||
          (res.student as any)?.photo_url ||
          '';
        const normalizedPhoto = rawPhotoUrl ? normalizeStudentPhotoUrl(rawPhotoUrl) : cur.photoUrl;
        const photoUpdatedAt =
          res.masterProfile?.photoUpdatedAt ||
          res.publishedHallTicket?.profile?.updatedAt ||
          cur.photoUpdatedAt;
        const nextName = res.masterProfile?.name || res.student?.name || cur.studentName;
        const nextSection = res.masterProfile?.className || res.student?.section || cur.section;
        const nextCourseStream =
          res.masterProfile?.stream ||
          res.subject?.code ||
          res.subject?.name ||
          cur.courseStream;
        const nextCombination = res.masterProfile?.combination || cur.combination;
        const nextLanguage = res.masterProfile?.language || cur.language;
        const nextInstName = res.institutionName || cur.institutionName;

        if (
          nextName !== cur.studentName ||
          nextSection !== cur.section ||
          nextCourseStream !== cur.courseStream ||
          normalizedPhoto !== cur.photoUrl ||
          photoUpdatedAt !== cur.photoUpdatedAt ||
          nextCombination !== cur.combination ||
          nextLanguage !== cur.language ||
          nextInstName !== cur.institutionName
        ) {
          const updatedSession: StudentSession = {
            ...cur,
            studentName: nextName,
            section: nextSection,
            courseStream: nextCourseStream,
            combination: nextCombination,
            language: nextLanguage,
            photoUrl: normalizedPhoto,
            photoUpdatedAt,
            institutionName: nextInstName,
          };
          sessionRef.current = updatedSession;
          setSessionState(updatedSession);
          // silent=true prevents re-dispatching 'dutyflow:student-auth-change' in an infinite loop!
          setStudentSession(updatedSession, true);
        }
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        console.warn('Background sync warning:', err);
      }
    } finally {
      if (requestId === syncRequestIdRef.current) {
        setIsSyncing(false);
      }
    }
  }, []);

  // Initial load: fast render from storage, then immediate cloud background sync
  const syncSessionAndData = useCallback(() => {
    const cur = getStudentSession();
    setSessionState(cur);

    if (cur?.registerNumber && cur?.institutionId) {
      // 1. Instant local render
      const localExams = getStudentExaminations(cur.registerNumber, cur.institutionId);
      if (localExams && localExams.length > 0) {
        setExaminations(localExams);
      }
      setIsLoading(false);

      // 2. Realtime cloud sync (will not wipe out localExams if cloud is empty)
      syncWithCloud(cur);
    } else {
      setExaminations([]);
      setIsLoading(false);
    }
  }, [syncWithCloud]);

  useEffect(() => {
    syncSessionAndData();

    // Re-sync on focus, tab visibility return, online reconnect
    const handleAuthChange = () => syncSessionAndData();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && sessionRef.current) {
        syncWithCloud(sessionRef.current);
      }
    };
    const handleFocus = () => {
      if (sessionRef.current) {
        syncWithCloud(sessionRef.current);
      }
    };
    const handleOnline = () => {
      if (sessionRef.current) {
        syncWithCloud(sessionRef.current);
      }
    };

    window.addEventListener('dutyflow:student-auth-change', handleAuthChange);
    // Do NOT listen to cross-tab `storage` events — otherwise logging in as another student
    // in a second tab will overwrite and alternate this tab's logged-in student!
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('dutyflow:student-auth-change', handleAuthChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, [syncSessionAndData, syncWithCloud]);

  // Supabase Realtime synchronization listener
  useEffect(() => {
    if (!session?.institutionId) return;

    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.institutionId);
    const channel = supabase
      .channel(`student_sync_${session.institutionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'examination_calendar',
        },
        () => {
          if (sessionRef.current) syncWithCloud(sessionRef.current);
        }
      )
      .on(
        'postgres_changes',
        isUUID
          ? {
              event: '*',
              schema: 'public',
              table: 'saved_allotments',
              filter: `user_id=eq.${session.institutionId}`,
            }
          : {
              event: '*',
              schema: 'public',
              table: 'saved_allotments',
            },
        () => {
          if (sessionRef.current) syncWithCloud(sessionRef.current);
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'published_timetables',
        },
        () => {
          if (sessionRef.current) syncWithCloud(sessionRef.current);
        }
      )
      .subscribe();

    const handleSeatingPublishedChange = () => {
      if (sessionRef.current) {
        if (typeof window !== 'undefined') {
          const cleanRoll = sessionRef.current.registerNumber.trim().toUpperCase();
          localStorage.removeItem(`dutyflow_${sessionRef.current.institutionId}_student_exams_${cleanRoll}`);
        }
        const updated = getStudentExaminations(sessionRef.current.registerNumber, sessionRef.current.institutionId);
        setExaminations(updated);
        syncWithCloud(sessionRef.current);
      }
    };
    window.addEventListener('dutyflow:seating-published-change', handleSeatingPublishedChange);
    window.addEventListener('dutyflow:active-timetable-changed', handleSeatingPublishedChange);
    window.addEventListener('dutyflow:published-timetables-change', handleSeatingPublishedChange);
    window.addEventListener('dutyflow:student-directory-updated', handleSeatingPublishedChange);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('dutyflow:seating-published-change', handleSeatingPublishedChange);
      window.removeEventListener('dutyflow:active-timetable-changed', handleSeatingPublishedChange);
      window.removeEventListener('dutyflow:published-timetables-change', handleSeatingPublishedChange);
      window.removeEventListener('dutyflow:student-directory-updated', handleSeatingPublishedChange);
    };
  }, [session?.institutionId, syncWithCloud]);

  const login = useCallback(async (institutionCode: string, registerNumber: string, pin: string): Promise<StudentAuthResult> => {
    // Cancel any in-flight sync & wipe all prior student state before starting a new login
    if (activeSyncAbortRef.current) {
      activeSyncAbortRef.current.abort();
      activeSyncAbortRef.current = null;
    }
    syncRequestIdRef.current++;
    clearStudentSession();
    sessionRef.current = null;
    setSessionState(null);
    setExaminations([]);
    setPublishedHallTicket(null);
    setSeatingRooms([]);

    setIsLoading(true);
    try {
      const res = await authenticateStudent(institutionCode, registerNumber, pin);
      if (res.success && res.session) {
        sessionRef.current = res.session;
        setSessionState(res.session);

        // Immediately hydrate dashboard state from the login response (zero extra fetch waterfall!)
        if (res.syncData?.success) {
          setPublishedHallTicket(res.syncData.publishedHallTicket || null);
          if (Array.isArray(res.syncData.seatingRooms)) {
            setSeatingRooms(res.syncData.seatingRooms);
          }
          if (Array.isArray(res.syncData.examinations)) {
            setExaminations(res.syncData.examinations);
          }
          setLastSyncedAt(new Date().toISOString());
        } else {
          syncWithCloud(res.session);
        }
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, [syncWithCloud]);

  const logout = useCallback(() => {
    if (activeSyncAbortRef.current) {
      activeSyncAbortRef.current.abort();
      activeSyncAbortRef.current = null;
    }
    syncRequestIdRef.current++;
    clearStudentSession();
    sessionRef.current = null;
    setSessionState(null);
    setExaminations([]);
    setPublishedHallTicket(null);
    setSeatingRooms([]);
    setLastSyncedAt(null);
  }, []);

  const changePin = useCallback(async (currentPin: string, newPin: string) => {
    if (!session?.registerNumber) {
      return { success: false, error: 'Student not authenticated.' };
    }
    return changeStudentPin(session.registerNumber, currentPin, newPin, session.institutionCode);
  }, [session?.registerNumber, session?.institutionCode]);

  const refreshExaminations = useCallback(async () => {
    if (session) {
      const localExams = getStudentExaminations(session.registerNumber, session.institutionId);
      if (localExams && localExams.length > 0) {
        setExaminations(localExams);
      }
      await syncWithCloud(session);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('dutyflow:student-portal-refreshed'));
      }
    }
  }, [session, syncWithCloud]);

  const loadFullHallTicketData = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur?.registerNumber || !cur?.institutionCode) return null;
    if (publishedHallTicket?.hasFullData === true && Array.isArray(publishedHallTicket?.allocations)) {
      return publishedHallTicket;
    }
    const res = await syncStudentPortalFromCloud(
      cur.institutionCode,
      cur.institutionId,
      cur.registerNumber.trim().toUpperCase(),
      undefined,
      'full'
    );
    if (res.success && res.publishedHallTicket) {
      setPublishedHallTicket(res.publishedHallTicket);
      if (Array.isArray(res.seatingRooms)) setSeatingRooms(res.seatingRooms);
      return res.publishedHallTicket;
    }
    return publishedHallTicket || null;
  }, [publishedHallTicket]);

  return (
    <StudentPortalContext.Provider
      value={{
        session,
        isAuthenticated: Boolean(session),
        examinations,
        publishedHallTicket,
        seatingRooms,
        portalTheme,
        togglePortalTheme,
        isLoading,
        isSyncing,
        lastSyncedAt,
        isPinModalOpen,
        setIsPinModalOpen,
        refreshExaminations,
        loadFullHallTicketData,
        login,
        logout,
        changePin,
      }}
    >
      {children}
    </StudentPortalContext.Provider>
  );
}

export function useStudentPortal() {
  const context = useContext(StudentPortalContext);
  if (!context) {
    throw new Error('useStudentPortal must be used within a StudentPortalProvider');
  }
  return context;
}
