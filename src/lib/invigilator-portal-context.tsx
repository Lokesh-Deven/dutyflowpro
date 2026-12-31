"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from 'react';
import {
  InvigilatorSession,
  InvigilatorDuty,
  InvigilatorAuthResult,
} from './invigilator-portal-types';
import {
  getInvigilatorSession,
  setInvigilatorSession,
  clearInvigilatorSession,
  clearInvigilatorPortalMemoryCache,
  authenticateInvigilator,
  changeInvigilatorPin,
  getInvigilatorDuties,
  syncInvigilatorPortalFromCloud,
} from './invigilator-portal-service';
import { supabase } from './supabase';

export type InvigilatorPortalTheme = 'dark' | 'light';

const INV_PORTAL_THEME_KEY = 'dutyflow_invigilator_portal_theme';

interface InvigilatorPortalContextType {
  session: InvigilatorSession | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  isSyncing: boolean;
  portalTheme: InvigilatorPortalTheme;
  togglePortalTheme: () => void;
  duties: InvigilatorDuty[];
  todayDuties: InvigilatorDuty[];
  historyDuties: InvigilatorDuty[];
  activeDuty: InvigilatorDuty | null;
  setActiveDuty: (duty: InvigilatorDuty | null) => void;
  isOnline: boolean;
  refreshDuties: () => Promise<void>;
  login: (institutionCode: string, identifier: string, pin: string) => Promise<InvigilatorAuthResult>;
  logout: () => void;
  changePin: (currentPin: string, newPin: string) => Promise<{ success: boolean; error?: string }>;
}

const InvigilatorPortalContext = createContext<InvigilatorPortalContextType | undefined>(undefined);

export function InvigilatorPortalProvider({ children }: { children: ReactNode }) {
  const [session, setSessionState] = useState<InvigilatorSession | null>(null);
  const [duties, setDuties] = useState<InvigilatorDuty[]>([]);
  const [activeDuty, setActiveDuty] = useState<InvigilatorDuty | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [portalTheme, setPortalTheme] = useState<InvigilatorPortalTheme>('dark');

  // Load persisted Invigilator Portal theme preference
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = localStorage.getItem(INV_PORTAL_THEME_KEY);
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
      const next: InvigilatorPortalTheme = prev === 'dark' ? 'light' : 'dark';
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(INV_PORTAL_THEME_KEY, next);
          document.documentElement.classList.toggle('dark', next === 'dark');
        } catch (_) {}
      }
      return next;
    });
  }, []);

  const sessionRef = useRef<InvigilatorSession | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // Monitor network connectivity for examination hall robustness
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Strict per-invigilator cloud sync guarded by AbortController + monotonic requestId
  const syncDutiesFromCloud = useCallback(async (activeSession: InvigilatorSession | null) => {
    if (!activeSession?.invigilatorId || !activeSession?.institutionId) return;

    const expectedInstId = activeSession.institutionId;
    const expectedInvId = activeSession.invigilatorId;

    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;
    const reqId = ++requestIdRef.current;

    setIsSyncing(true);
    try {
      const res = await syncInvigilatorPortalFromCloud(
        activeSession.institutionCode || '001',
        expectedInstId,
        activeSession.email || activeSession.mobile || activeSession.name,
        controller.signal
      );

      const cur = sessionRef.current;
      if (
        controller.signal.aborted ||
        reqId !== requestIdRef.current ||
        !cur ||
        cur.institutionId !== expectedInstId ||
        cur.invigilatorId !== expectedInvId
      ) {
        return;
      }

      if (res.success) {
        // Reconcile fresh gender / name / designation from live Supabase directory
        if (res.invigilator) {
          const nextGender = res.invigilator.gender ?? cur.gender ?? null;
          const nextName = res.invigilator.name || cur.name;
          const nextDesignation = res.invigilator.designation || cur.designation;
          const nextInstName = res.institutionName || cur.institutionName;
          if (
            nextGender !== (cur.gender ?? null) ||
            nextName !== cur.name ||
            nextDesignation !== cur.designation ||
            nextInstName !== cur.institutionName
          ) {
            const updatedSession: InvigilatorSession = {
              ...cur,
              name: nextName,
              gender: nextGender,
              designation: nextDesignation,
              institutionName: nextInstName,
            };
            sessionRef.current = updatedSession;
            setSessionState(updatedSession);
            setInvigilatorSession(updatedSession, true);
          }
        }

        const freshDuties = getInvigilatorDuties(
          cur.invigilatorId,
          res.invigilator?.name || cur.name,
          cur.institutionId
        );
        setDuties(freshDuties);
        setActiveDuty((prev) => {
          if (prev) {
            const updated = freshDuties.find((d) => d.dutyId === prev.dutyId);
            return updated || freshDuties[0] || null;
          }
          const todayPending = freshDuties.find((d) => d.isToday && !d.attendanceSubmitted);
          return todayPending || freshDuties[0] || null;
        });
      }
    } catch (_) {
    } finally {
      if (reqId === requestIdRef.current) {
        setIsSyncing(false);
      }
    }
  }, []);

  // Sync session and duty records strictly within institution scope
  const syncSessionAndData = useCallback(() => {
    const cur = getInvigilatorSession();
    setSessionState(cur);
    sessionRef.current = cur;

    if (cur?.invigilatorId && cur?.institutionId) {
      const initialDuties = getInvigilatorDuties(cur.invigilatorId, cur.name, cur.institutionId);
      setDuties(initialDuties);
      setActiveDuty((prev) => {
        if (prev) {
          const updated = initialDuties.find((d) => d.dutyId === prev.dutyId);
          return updated || prev;
        }
        const todayPending = initialDuties.find((d) => d.isToday && !d.attendanceSubmitted);
        return todayPending || initialDuties[0] || null;
      });
      syncDutiesFromCloud(cur);
    } else {
      setDuties([]);
      setActiveDuty(null);
    }
    setIsLoading(false);
  }, [syncDutiesFromCloud]);

  useEffect(() => {
    syncSessionAndData();

    const handleAuthChange = () => syncSessionAndData();
    const handleAttendanceChange = () => {
      const cur = sessionRef.current;
      if (cur?.invigilatorId && cur?.institutionId) {
        const updated = getInvigilatorDuties(cur.invigilatorId, cur.name, cur.institutionId);
        setDuties(updated);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && sessionRef.current) {
        syncDutiesFromCloud(sessionRef.current);
      }
    };

    window.addEventListener('dutyflow:invigilator-auth-change', handleAuthChange);
    window.addEventListener('dutyflow:attendance-updated', handleAttendanceChange);
    window.addEventListener('dutyflow:room-publishing-changed', handleAuthChange);
    // Do NOT listen to cross-tab `storage` events — prevents session bleed between tabs!
    window.addEventListener('focus', handleVisibility);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('dutyflow:invigilator-auth-change', handleAuthChange);
      window.removeEventListener('dutyflow:attendance-updated', handleAttendanceChange);
      window.removeEventListener('dutyflow:room-publishing-changed', handleAuthChange);
      window.removeEventListener('focus', handleVisibility);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncSessionAndData, syncDutiesFromCloud]);

  // Supabase Realtime subscription for immediate DutyFlow updates on Invigilator Portal
  useEffect(() => {
    if (!session?.institutionId) return;
    const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(session.institutionId);
    const channel = supabase
      .channel(`invigilator_sync_${session.institutionId}`)
      .on(
        'postgres_changes',
        isUUID
          ? { event: '*', schema: 'public', table: 'saved_allotments', filter: `user_id=eq.${session.institutionId}` }
          : { event: '*', schema: 'public', table: 'saved_allotments' },
        () => {
          if (sessionRef.current) {
            syncDutiesFromCloud(sessionRef.current);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.institutionId, syncDutiesFromCloud]);

  const login = useCallback(async (institutionCode: string, identifier: string, pin: string) => {
    // Wipe previous invigilator state before starting new login (zero session bleed)
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    requestIdRef.current++;
    clearInvigilatorPortalMemoryCache();
    setDuties([]);
    setActiveDuty(null);

    const res = await authenticateInvigilator(institutionCode, identifier, pin);
    if (res.success && res.session) {
      sessionRef.current = res.session;
      setSessionState(res.session);
      // authenticateInvigilator already synced live Supabase data into memory
      const allDuties = getInvigilatorDuties(
        res.session.invigilatorId,
        res.session.name,
        res.session.institutionId
      );
      setDuties(allDuties);
      const todayPending = allDuties.find((d) => d.isToday && !d.attendanceSubmitted);
      setActiveDuty(todayPending || allDuties[0] || null);
    }
    return res;
  }, []);

  const logout = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    requestIdRef.current++;
    clearInvigilatorSession();
    sessionRef.current = null;
    setSessionState(null);
    setDuties([]);
    setActiveDuty(null);
  }, []);

  const changePin = useCallback(async (currentPin: string, newPin: string) => {
    if (!session?.invigilatorId) {
      return { success: false, error: 'Invigilator not logged in.' };
    }
    return changeInvigilatorPin(session.invigilatorId, currentPin, newPin, session.institutionId);
  }, [session?.invigilatorId, session?.institutionId]);

  const refreshDuties = useCallback(async () => {
    const cur = sessionRef.current;
    if (!cur?.invigilatorId || !cur?.institutionId) return;
    await syncDutiesFromCloud(cur);
  }, [syncDutiesFromCloud]);

  const todayDuties = duties.filter((d) => d.isToday);
  const historyDuties = duties;

  return (
    <InvigilatorPortalContext.Provider
      value={{
        session,
        isAuthenticated: Boolean(session),
        isLoading,
        isSyncing,
        portalTheme,
        togglePortalTheme,
        duties,
        todayDuties,
        historyDuties,
        activeDuty,
        setActiveDuty,
        isOnline,
        refreshDuties,
        login,
        logout,
        changePin,
      }}
    >
      {children}
    </InvigilatorPortalContext.Provider>
  );
}

export function useInvigilatorPortal() {
  const context = useContext(InvigilatorPortalContext);
  if (!context) {
    throw new Error('useInvigilatorPortal must be used within an InvigilatorPortalProvider');
  }
  return context;
}
