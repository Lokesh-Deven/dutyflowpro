import { supabase } from './supabase';
import { SeatingAllocationRecord } from './student-seating-types';
import { HallTicketScheduleItem } from './hall-ticket-pdf-service';
import { parseTimeToMinutes } from './date-utils';

export interface SyncedHallTicketStudentSeat {
  roomNo: string;
  seatLabel: string; // e.g. "L6-Center"
  benchNumber: string; // e.g. "L6"
  benchSide?: 'LEFT' | 'MIDDLE' | 'RIGHT';
  position: string; // e.g. "Center" | "Side A" | "Side B"
  subjectName?: string;
}

export interface SyncedHallTicketSessionRecord {
  key: string;
  examName: string;
  dateDDMMYYYY: string;
  dateISO: string;
  sessionLabel: string;
  startTime?: string;
  endTime?: string;
  syncedAt: string;
  syncedStudentCount: number;
  allocationId?: string;
  studentSeats: Record<string, SyncedHallTicketStudentSeat>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// In-memory store keyed by institutionId (synced directly from Supabase)
const memorySyncedSessionsByInst: Record<string, Record<string, SyncedHallTicketSessionRecord>> = {};

function getScopeKey(institutionId?: string): string {
  return (institutionId || '').trim() || 'default';
}

export function parseFlexibleDate(val: any): Date | null {
  if (!val) return null;
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val;
  const s = String(val).trim();
  if (!s) return null;

  // DD.MM.YYYY or DD/MM/YYYY or DD-MM-YYYY
  const ddmmyyyy = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (ddmmyyyy) {
    const d = new Date(Number(ddmmyyyy[3]), Number(ddmmyyyy[2]) - 1, Number(ddmmyyyy[1]));
    return isNaN(d.getTime()) ? null : d;
  }

  // YYYY-MM-DD
  const yyyymmdd = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (yyyymmdd) {
    const d = new Date(Number(yyyymmdd[1]), Number(yyyymmdd[2]) - 1, Number(yyyymmdd[3]));
    return isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateDDMMYYYY(val: any): string {
  const d = parseFlexibleDate(val);
  if (!d) return String(val || '').trim();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function formatDateISO(val: any): string {
  const d = parseFlexibleDate(val);
  if (!d) return String(val || '').trim();
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

function normalizeToken(val?: string): string {
  return (val || '')
    .trim()
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ');
}

export function normalizeRollKey(val?: string): string {
  return (val || '').trim().replace(/[\s\-_.]/g, '').toLowerCase();
}

export function normalizeSessionTiming(startTime?: string, endTime?: string, fallback?: string): string {
  if (startTime && endTime) {
    return `${startTime.trim()} - ${endTime.trim()}`;
  }
  if (startTime) return startTime.trim();
  return (fallback || '').trim();
}

function extractTimingStartMins(timingStr?: string): number | null {
  if (!timingStr) return null;
  const part = timingStr.split(/[–—-]/)[0]?.trim();
  if (!part) return null;
  const mins = parseTimeToMinutes(part);
  return mins > 0 || part.includes('12:') || part.includes('00:') ? mins : null;
}

export function doSessionTimingsMatch(a?: string, b?: string): boolean {
  const normA = normalizeToken(a).replace(/\s*-\s*/g, '-');
  const normB = normalizeToken(b).replace(/\s*-\s*/g, '-');
  if (!normA || !normB) return true;
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) return true;

  // Compare parsed start minutes (handles "09:00" vs "09:00 AM" vs "9:00 AM - 10:30 AM")
  const minsA = extractTimingStartMins(a);
  const minsB = extractTimingStartMins(b);
  if (minsA !== null && minsB !== null && minsA === minsB) return true;

  // Handle Morning / Afternoon / Evening aliases
  const isMorningA = normA.includes('morning') || normA.includes('fn') || (minsA !== null && minsA < 12 * 60);
  const isMorningB = normB.includes('morning') || normB.includes('fn') || (minsB !== null && minsB < 12 * 60);
  if (isMorningA && isMorningB && (normA.includes('morning') || normB.includes('morning'))) return true;

  const isAfternoonA = normA.includes('afternoon') || normA.includes('an') || (minsA !== null && minsA >= 12 * 60);
  const isAfternoonB = normB.includes('afternoon') || normB.includes('an') || (minsB !== null && minsB >= 12 * 60);
  if (isAfternoonA && isAfternoonB && (normA.includes('afternoon') || normB.includes('afternoon'))) return true;

  return false;
}

export function buildSessionSyncKey(examName: string, dateVal: any, sessionLabel: string): string {
  const normExam = normalizeToken(examName) || 'examination';
  const normDate = formatDateDDMMYYYY(dateVal) || 'undated';
  const normSession = normalizeToken(sessionLabel).replace(/\s*-\s*/g, '-') || 'default';
  return `${normExam}__${normDate}__${normSession}`;
}

export function setHallTicketRoomSyncFromCloud(
  sessions: Record<string, SyncedHallTicketSessionRecord> | undefined | null,
  institutionId?: string
): void {
  if (!sessions || typeof sessions !== 'object') return;
  const scope = getScopeKey(institutionId);
  memorySyncedSessionsByInst[scope] = { ...sessions };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dutyflow:hallticket-room-sync-changed', {
        detail: { institutionId, source: 'cloud' },
      })
    );
  }
}

export function getSyncedHallTicketSessions(
  institutionId?: string
): Record<string, SyncedHallTicketSessionRecord> {
  if (institutionId && memorySyncedSessionsByInst[getScopeKey(institutionId)]) {
    return { ...memorySyncedSessionsByInst[getScopeKey(institutionId)] };
  }
  const merged: Record<string, SyncedHallTicketSessionRecord> = {};
  for (const scopeMap of Object.values(memorySyncedSessionsByInst)) {
    Object.assign(merged, scopeMap);
  }
  return merged;
}

export async function fetchHallTicketRoomSyncFromCloud(
  institutionId?: string
): Promise<Record<string, SyncedHallTicketSessionRecord>> {
  const cleanId = (institutionId || '').trim();
  if (!cleanId) return {};

  // 1. Direct Supabase query
  if (UUID_REGEX.test(cleanId)) {
    try {
      const { data, error } = await supabase
        .from('saved_allotments')
        .select('assignments')
        .eq('id', `dutyflow_hallticket_room_sync_${cleanId}`)
        .maybeSingle();

      if (!error && data?.assignments?.sessions && typeof data.assignments.sessions === 'object') {
        memorySyncedSessionsByInst[getScopeKey(cleanId)] = data.assignments.sessions;
        return { ...data.assignments.sessions };
      }
    } catch (_) {}
  }

  // 2. Fallback via server API (handles cases where RLS blocks anon reads)
  try {
    const res = await fetch(
      `/api/student-portal/sync?institutionId=${encodeURIComponent(cleanId)}&_t=${Date.now()}`,
      { cache: 'no-store' }
    );
    if (res.ok) {
      const json = await res.json();
      if (json?.hallTicketRoomSync && typeof json.hallTicketRoomSync === 'object') {
        memorySyncedSessionsByInst[getScopeKey(cleanId)] = json.hallTicketRoomSync;
        return { ...json.hallTicketRoomSync };
      }
    }
  } catch (_) {}

  return { ...(memorySyncedSessionsByInst[getScopeKey(cleanId)] || {}) };
}

async function persistHallTicketSyncMapToSupabase(
  institutionId: string,
  sessions: Record<string, SyncedHallTicketSessionRecord>
): Promise<{ success: boolean; error?: string }> {
  const cleanId = (institutionId || '').trim();
  if (!cleanId || !UUID_REGEX.test(cleanId)) {
    return { success: false, error: 'Valid institution ID is required to sync with Supabase.' };
  }

  const rowId = `dutyflow_hallticket_room_sync_${cleanId}`;
  const now = new Date().toISOString();
  let directOk = false;
  let lastErr: string | undefined;

  // 1. Direct Supabase upsert (authenticated admin browser)
  try {
    const { error } = await supabase.from('saved_allotments').upsert({
      id: rowId,
      user_id: cleanId,
      name: 'Hall Ticket Room Sync',
      status: 'Published',
      invigilators: [],
      examinations: [],
      assignments: {
        _record_type: 'HallTicketRoomSync',
        sessions,
        updatedAt: now,
      },
      created_at: now,
      updated_at: now,
    });

    if (!error) {
      directOk = true;
    } else {
      lastErr = error.message;
    }
  } catch (err: any) {
    lastErr = err?.message || 'Supabase upsert failed.';
  }

  // 2. Also persist via server API route (forwarding Supabase JWT so authenticated admins bypass anon RLS)
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    };
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      if (accessToken) {
        headers['Authorization'] = `Bearer ${accessToken}`;
      }
    } catch (_) {}

    const res = await fetch('/api/student-portal/sync', {
      method: 'POST',
      cache: 'no-store',
      headers,
      body: JSON.stringify({
        action: 'sync-hallticket-rooms',
        institutionId: cleanId,
        sessions,
      }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success) {
        if (json.sessions && typeof json.sessions === 'object') {
          memorySyncedSessionsByInst[getScopeKey(cleanId)] = { ...json.sessions };
        }
        return { success: true };
      }
      if (!directOk) lastErr = json?.error || lastErr;
    } else if (!directOk) {
      const json = await res.json().catch(() => null);
      lastErr = json?.error || `HTTP ${res.status}`;
    }
  } catch (err: any) {
    if (!directOk) lastErr = err?.message || lastErr;
  }

  return directOk ? { success: true } : { success: false, error: lastErr || 'Could not persist to Supabase.' };
}

/**
 * Selectively syncs Room No. & seat labels for ONE exact Exam + Date + Session
 * from a saved SeatingAllocationRecord into Supabase, leaving all other sessions untouched.
 */
export async function syncSessionRoomNumbersToCloud(params: {
  institutionId: string;
  examName: string;
  dateDDMMYYYY: string;
  dateISO: string;
  sessionLabel: string;
  startTime?: string;
  endTime?: string;
  allocation: SeatingAllocationRecord;
}): Promise<{
  success: boolean;
  record?: SyncedHallTicketSessionRecord;
  error?: string;
}> {
  const { institutionId, examName, dateDDMMYYYY, dateISO, sessionLabel, startTime, endTime, allocation } = params;
  if (!allocation || !Array.isArray(allocation.roomPlans) || allocation.roomPlans.length === 0) {
    return { success: false, error: 'No room plans found in the selected seating allocation.' };
  }

  const studentSeats: Record<string, SyncedHallTicketStudentSeat> = {};

  for (const roomPlan of allocation.roomPlans) {
    const roomNo = String(roomPlan.roomNo || '').trim();
    if (!roomNo) continue;

    for (const bench of roomPlan.benches || []) {
      const sidePrefix = bench.side === 'LEFT' ? 'L' : bench.side === 'MIDDLE' ? 'M' : 'R';
      const benchLabel = `${sidePrefix}${bench.benchNumber}`;

      for (const seat of bench.seats || []) {
        if (!seat?.student) continue;
        const roll =
          seat.student.rollNo ||
          (seat.student as any).registerNumber ||
          (seat.student as any).rollNumber ||
          (seat.student as any).regNo ||
          '';
        const normRoll = normalizeRollKey(roll);
        if (!normRoll) continue;

        const posLabel =
          seat.position === 'SIDE_A'
            ? 'Side A'
            : seat.position === 'SIDE_B'
              ? 'Side B'
              : 'Center';

        studentSeats[normRoll] = {
          roomNo,
          seatLabel: `${benchLabel}-${posLabel}`,
          benchNumber: benchLabel,
          benchSide: bench.side,
          position: posLabel,
          subjectName: seat.subjectName || '',
        };
      }
    }
  }

  const syncedStudentCount = Object.keys(studentSeats).length;
  if (syncedStudentCount === 0) {
    return { success: false, error: 'Selected seating allocation has 0 seated students.' };
  }

  const key = buildSessionSyncKey(examName, dateDDMMYYYY, sessionLabel);
  const record: SyncedHallTicketSessionRecord = {
    key,
    examName: examName.trim(),
    dateDDMMYYYY,
    dateISO,
    sessionLabel: sessionLabel.trim(),
    startTime,
    endTime,
    syncedAt: new Date().toISOString(),
    syncedStudentCount,
    allocationId: allocation.id,
    studentSeats,
  };

  // Load latest from cloud first so we never clobber other synced sessions
  const currentSessions = await fetchHallTicketRoomSyncFromCloud(institutionId);
  const nextSessions: Record<string, SyncedHallTicketSessionRecord> = {
    ...currentSessions,
    [key]: record,
  };

  const persistRes = await persistHallTicketSyncMapToSupabase(institutionId, nextSessions);
  if (!persistRes.success) {
    return { success: false, error: persistRes.error || 'Could not save sync state to Supabase.' };
  }

  memorySyncedSessionsByInst[getScopeKey(institutionId)] = nextSessions;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dutyflow:hallticket-room-sync-changed', {
        detail: { institutionId, key, action: 'sync' },
      })
    );
  }

  return { success: true, record };
}

/**
 * Unsyncs / clears Room No. sync for a single Exam + Date + Session without affecting other sessions.
 */
export async function unsyncSessionRoomNumbersFromCloud(params: {
  institutionId: string;
  key: string;
}): Promise<{ success: boolean; error?: string }> {
  const { institutionId, key } = params;
  const currentSessions = await fetchHallTicketRoomSyncFromCloud(institutionId);
  if (!currentSessions[key]) {
    return { success: true };
  }

  const nextSessions = { ...currentSessions };
  delete nextSessions[key];

  const persistRes = await persistHallTicketSyncMapToSupabase(institutionId, nextSessions);
  if (!persistRes.success) {
    return { success: false, error: persistRes.error || 'Could not clear session sync in Supabase.' };
  }

  memorySyncedSessionsByInst[getScopeKey(institutionId)] = nextSessions;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dutyflow:hallticket-room-sync-changed', {
        detail: { institutionId, key, action: 'unsync' },
      })
    );
  }

  return { success: true };
}

/**
 * Resolves a student's synced Room No. & Seat Label ONLY if that exact Exam + Date + Session
 * has been explicitly synced from Student Seating -> Automation.
 * Returns null if unsynced (so Hall Tickets display "—").
 */
export function resolveSyncedStudentRoomAllocationParts(
  registerNumber: string,
  scheduleItem: Pick<HallTicketScheduleItem, 'date' | 'timing' | 'subjectName'>,
  examName?: string,
  institutionId?: string
): { roomNo: string; seatLabel: string } | null {
  const normRoll = normalizeRollKey(registerNumber);
  if (!normRoll) return null;

  const syncedMap = getSyncedHallTicketSessions(institutionId);
  const entries = Object.values(syncedMap);
  if (entries.length === 0) return null;

  const schedISO = formatDateISO(scheduleItem.date);
  const normExam = normalizeToken(examName);

  // Filter candidates matching normalized YYYY-MM-DD Date + Session Timing
  const dateAndTimingMatches = entries.filter((session) => {
    const sessISO = formatDateISO(session.dateISO || session.dateDDMMYYYY);
    if (schedISO && sessISO && schedISO !== sessISO) {
      return false;
    }
    return doSessionTimingsMatch(scheduleItem.timing, session.sessionLabel);
  });

  if (dateAndTimingMatches.length === 0) return null;

  // Prefer exact/partial examName match if multiple sessions share the same date+timing
  const prioritized = [...dateAndTimingMatches].sort((a, b) => {
    const aEx = normalizeToken(a.examName);
    const bEx = normalizeToken(b.examName);
    const aMatch = normExam && (aEx === normExam || aEx.includes(normExam) || normExam.includes(aEx)) ? 1 : 0;
    const bMatch = normExam && (bEx === normExam || bEx.includes(normExam) || normExam.includes(bEx)) ? 1 : 0;
    return bMatch - aMatch;
  });

  for (const session of prioritized) {
    const seat = session.studentSeats?.[normRoll];
    if (seat && seat.roomNo) {
      return {
        roomNo: seat.roomNo,
        seatLabel: seat.seatLabel,
      };
    }
  }

  return null;
}

/**
 * Checks if a specific Exam + Date + Session has been synced.
 */
export function findSyncedSessionForExamDate(
  examName: string,
  dateVal: any,
  sessionTiming?: string,
  institutionId?: string
): SyncedHallTicketSessionRecord | null {
  const syncedMap = getSyncedHallTicketSessions(institutionId);
  const targetISO = formatDateISO(dateVal);
  const targetExam = normalizeToken(examName);

  const candidates = Object.values(syncedMap).filter((session) => {
    const sessISO = formatDateISO(session.dateISO || session.dateDDMMYYYY);
    if (targetISO && sessISO && sessISO !== targetISO) return false;
    if (sessionTiming && !doSessionTimingsMatch(sessionTiming, session.sessionLabel)) return false;
    return true;
  });

  if (candidates.length === 0) return null;

  if (targetExam) {
    const exact = candidates.find((s) => {
      const sExam = normalizeToken(s.examName);
      return sExam === targetExam || sExam.includes(targetExam) || targetExam.includes(sExam);
    });
    if (exact) return exact;
  }

  return candidates[0] || null;
}
