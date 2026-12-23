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

  // Synchronizes student data with cloud server
  const syncWithCloud = useCallback(async (activeSession: StudentSession | null) => {
    if (!activeSession?.registerNumber || !activeSession?.institutionCode) return;
    setIsSyncing(true);

    try {
      const res = await syncStudentPortalFromCloud(
        activeSession.institutionCode,
        activeSession.institutionId,
        activeSession.registerNumber
      );

      if (res.success) {
        setPublishedHallTicket(res.publishedHallTicket || null);
        if (Array.isArray(res.seatingRooms)) {
          setSeatingRooms(res.seatingRooms);
        }
        if (Array.isArray(res.examinations) && res.examinations.length > 0) {
          setExaminations(res.examinations);
          setLastSyncedAt(new Date().toISOString());
        } else {
          // Clear stale cached exams if cloud confirms 0 published examinations, then check local published records
          if (typeof window !== 'undefined') {
            const cleanRoll = activeSession.registerNumber.trim().toUpperCase();
            localStorage.removeItem(`dutyflow_${activeSession.institutionId}_student_exams_${cleanRoll}`);
            if (activeSession.institutionCode) {
              localStorage.removeItem(`dutyflow_${activeSession.institutionCode}_student_exams_${cleanRoll}`);
            }
            localStorage.removeItem(`dutyflow_001_student_exams_${cleanRoll}`);
          }
          const localExams = getStudentExaminations(
            activeSession.registerNumber,
            activeSession.institutionId
          );
          setExaminations(localExams);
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
        const normalizedPhoto = rawPhotoUrl ? normalizeStudentPhotoUrl(rawPhotoUrl) : activeSession.photoUrl;
        const photoUpdatedAt =
          res.masterProfile?.photoUpdatedAt ||
          res.publishedHallTicket?.profile?.updatedAt ||
          activeSession.photoUpdatedAt;
        const nextName = res.masterProfile?.name || res.student?.name || activeSession.studentName;
        const nextSection = res.masterProfile?.className || res.student?.section || activeSession.section;
        const nextCourseStream =
          res.masterProfile?.stream ||
          res.subject?.code ||
          res.subject?.name ||
          activeSession.courseStream;
        const nextCombination = res.masterProfile?.combination || activeSession.combination;
        const nextLanguage = res.masterProfile?.language || activeSession.language;
        const nextInstName = res.institutionName || activeSession.institutionName;

        if (
          nextName !== activeSession.studentName ||
          nextSection !== activeSession.section ||
          nextCourseStream !== activeSession.courseStream ||
          normalizedPhoto !== activeSession.photoUrl ||
          photoUpdatedAt !== activeSession.photoUpdatedAt ||
          nextCombination !== activeSession.combination ||
          nextLanguage !== activeSession.language ||
          nextInstName !== activeSession.institutionName
        ) {
          const updatedSession: StudentSession = {
            ...activeSession,
            studentName: nextName,
            section: nextSection,
            courseStream: nextCourseStream,
            combination: nextCombination,
            language: nextLanguage,
            photoUrl: normalizedPhoto,
            photoUpdatedAt,
            institutionName: nextInstName,
          };
          setSessionState(updatedSession);
          setStudentSession(updatedSession);
        }
      }
    } catch (err) {
      console.warn('Background sync warning:', err);
    } finally {
      setIsSyncing(false);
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
    window.addEventListener('storage', handleAuthChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('dutyflow:student-auth-change', handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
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
    setIsLoading(true);
    try {
      const res = await authenticateStudent(institutionCode, registerNumber, pin);
      if (res.success && res.session) {
        setSessionState(res.session);
        // Load initial examinations immediately from local storage if available
        const exams = getStudentExaminations(res.session.registerNumber, res.session.institutionId);
        if (exams && exams.length > 0) {
          setExaminations(exams);
        }
        // Launch live sync
        syncWithCloud(res.session);
      }
      return res;
    } finally {
      setIsLoading(false);
    }
  }, [syncWithCloud]);

  const logout = useCallback(() => {
    clearStudentSession();
    setSessionState(null);
    setExaminations([]);
    setPublishedHallTicket(null);
    setSeatingRooms([]);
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
