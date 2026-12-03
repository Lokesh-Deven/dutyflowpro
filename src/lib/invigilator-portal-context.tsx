"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  ReactNode,
} from 'react';
import {
  InvigilatorSession,
  InvigilatorDuty,
  InvigilatorAuthResult,
} from './invigilator-portal-types';
import {
  getInvigilatorSession,
  clearInvigilatorSession,
  authenticateInvigilator,
  changeInvigilatorPin,
  getInvigilatorDuties,
  syncInvigilatorPortalFromCloud,
} from './invigilator-portal-service';
import { supabase } from './supabase';

interface InvigilatorPortalContextType {
  session: InvigilatorSession | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  duties: InvigilatorDuty[];
  todayDuties: InvigilatorDuty[];
  historyDuties: InvigilatorDuty[];
  activeDuty: InvigilatorDuty | null;
  setActiveDuty: (duty: InvigilatorDuty | null) => void;
  isOnline: boolean;
  refreshDuties: () => void;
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
  const [isOnline, setIsOnline] = useState(true);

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

  // Sync session and duty records strictly within institution scope
  const syncSessionAndData = useCallback(() => {
    const cur = getInvigilatorSession();
    setSessionState(cur);

    if (cur?.invigilatorId) {
      const allDuties = getInvigilatorDuties(cur.invigilatorId, cur.name, cur.institutionId);
      setDuties(allDuties);
      // Auto-set active duty if none chosen and today's duties exist
      setActiveDuty((prev) => {
        if (prev) {
          const updated = allDuties.find((d) => d.dutyId === prev.dutyId);
          return updated || prev;
        }
        const todayPending = allDuties.find((d) => d.isToday && !d.attendanceSubmitted);
        return todayPending || allDuties[0] || null;
      });

      // Always run fresh Supabase/cloud sync in background so published updates appear immediately
      syncInvigilatorPortalFromCloud(
        cur.institutionCode || '001',
        cur.institutionId,
        cur.email || cur.mobile
      ).then((res) => {
        if (res.success) {
          const freshDuties = getInvigilatorDuties(cur.invigilatorId, cur.name, cur.institutionId);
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
      }).catch(() => {});
    } else {
      setDuties([]);
      setActiveDuty(null);
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    syncSessionAndData();

    const handleAuthChange = () => syncSessionAndData();
    const handleAttendanceChange = () => {
      if (session?.invigilatorId) {
        const updated = getInvigilatorDuties(session.invigilatorId, session.name, session.institutionId);
        setDuties(updated);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncSessionAndData();
      }
    };

    window.addEventListener('dutyflow:invigilator-auth-change', handleAuthChange);
    window.addEventListener('dutyflow:attendance-updated', handleAttendanceChange);
    window.addEventListener('dutyflow:room-publishing-changed', handleAuthChange);
    window.addEventListener('storage', handleAuthChange);
    window.addEventListener('focus', handleAuthChange);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('dutyflow:invigilator-auth-change', handleAuthChange);
      window.removeEventListener('dutyflow:attendance-updated', handleAttendanceChange);
      window.removeEventListener('dutyflow:room-publishing-changed', handleAuthChange);
      window.removeEventListener('storage', handleAuthChange);
      window.removeEventListener('focus', handleAuthChange);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncSessionAndData, session?.invigilatorId, session?.name, session?.institutionId]);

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
          syncSessionAndData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [session?.institutionId, syncSessionAndData]);

  const login = useCallback(async (institutionCode: string, identifier: string, pin: string) => {
    const res = await authenticateInvigilator(institutionCode, identifier, pin);
    if (res.success && res.session) {
      setSessionState(res.session);
      let allDuties = getInvigilatorDuties(res.session.invigilatorId, res.session.name, res.session.institutionId);

      // If no duties found locally after auth, cloud sync should have already populated localStorage
      // but retry once more just in case
      if (allDuties.length === 0) {
        try {
          await syncInvigilatorPortalFromCloud(
            res.session.institutionCode || '001',
            res.session.institutionId,
            identifier
          );
          allDuties = getInvigilatorDuties(res.session.invigilatorId, res.session.name, res.session.institutionId);
        } catch (_) {}
      }

      setDuties(allDuties);
      const todayPending = allDuties.find((d) => d.isToday && !d.attendanceSubmitted);
      setActiveDuty(todayPending || allDuties[0] || null);
    }
    return res;
  }, []);

  const logout = useCallback(() => {
    clearInvigilatorSession();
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

  const refreshDuties = useCallback(() => {
    if (!session?.invigilatorId) return;
    const allDuties = getInvigilatorDuties(session.invigilatorId, session.name, session.institutionId);
    setDuties(allDuties);

    // Always trigger background cloud sync to pick up any new or updated assignments
    syncInvigilatorPortalFromCloud(
      session.institutionCode || '001',
      session.institutionId,
      session.email || session.mobile
    ).then((res) => {
      if (res.success) {
        const retryDuties = getInvigilatorDuties(session.invigilatorId, session.name, session.institutionId);
        setDuties(retryDuties);
      }
    }).catch(() => {});
  }, [session?.invigilatorId, session?.name, session?.institutionId, session?.institutionCode, session?.email, session?.mobile]);

  const todayDuties = duties.filter((d) => d.isToday);
  const historyDuties = duties;

  return (
    <InvigilatorPortalContext.Provider
      value={{
        session,
        isAuthenticated: Boolean(session),
        isLoading,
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
