import { supabase } from '@/lib/supabase';

/**
 * Room Attendance Publishing Service
 * Manages publishing state of examination rooms for Invigilator Attendance.
 * Persists directly to Supabase (`saved_allotments` row `dutyflow_attendance_<institutionId>`)
 * and mirrors via `/api/invigilator-portal/sync` so all devices stay synchronized in real time.
 */

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const memoryPublishMapByScope: Record<string, Record<string, boolean>> = {};

function getScopeKey(institutionId?: string): string {
  return (institutionId || '').trim() || 'default';
}

export function setRoomPublishMapFromCloud(
  map: Record<string, boolean>,
  institutionId?: string
): void {
  if (!map || typeof map !== 'object') return;
  const scope = getScopeKey(institutionId);
  memoryPublishMapByScope[scope] = {
    ...(memoryPublishMapByScope[scope] || {}),
    ...map,
  };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('dutyflow:room-publishing-changed', {
        detail: { source: 'cloud', institutionId },
      })
    );
  }
}

export async function fetchRoomPublishMapFromCloud(
  institutionId?: string
): Promise<Record<string, boolean>> {
  const cleanId = (institutionId || '').trim();
  if (!cleanId) return {};

  // 1. Direct Supabase query when institutionId is a valid UUID
  if (UUID_REGEX.test(cleanId)) {
    try {
      const { data } = await supabase
        .from('saved_allotments')
        .select('assignments')
        .eq('id', `dutyflow_attendance_${cleanId}`)
        .maybeSingle();

      if (data?.assignments?.roomPublishMap && typeof data.assignments.roomPublishMap === 'object') {
        memoryPublishMapByScope[getScopeKey(cleanId)] = data.assignments.roomPublishMap;
        return data.assignments.roomPublishMap;
      }
    } catch (_) {}
  }

  // 2. Fallback to API sync endpoint (which queries Supabase with server credentials)
  try {
    const res = await fetch(`/api/invigilator-portal/sync?institutionId=${encodeURIComponent(cleanId)}&_t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.roomPublishMap && typeof json.roomPublishMap === 'object') {
        memoryPublishMapByScope[getScopeKey(cleanId)] = json.roomPublishMap;
        return json.roomPublishMap;
      }
    }
  } catch (_) {}

  return memoryPublishMapByScope[getScopeKey(cleanId)] || {};
}

export function getRoomPublishMap(institutionId?: string): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  const scope = getScopeKey(institutionId);
  return { ...(memoryPublishMapByScope[scope] || {}) };
}

export function isRoomPublished(
  roomNo: string,
  examId?: string,
  institutionId?: string
): boolean {
  if (!roomNo) return false;
  const map = getRoomPublishMap(institutionId);
  const cleanRoom = String(roomNo).trim();

  // Check composite key first (examId + roomNo)
  if (examId) {
    const compositeKey = `${examId}_${cleanRoom}`;
    if (map[compositeKey] !== undefined) {
      return Boolean(map[compositeKey]);
    }
  }

  // Fallback to roomNo key
  if (map[cleanRoom] !== undefined) {
    return Boolean(map[cleanRoom]);
  }

  // Default: Unpublished (false)
  return false;
}

async function syncPublishMapToSupabaseDirect(
  map: Record<string, boolean>,
  institutionId?: string
): Promise<void> {
  const cleanId = (institutionId || '').trim();
  if (!cleanId || !UUID_REGEX.test(cleanId)) return;

  try {
    const rowId = `dutyflow_attendance_${cleanId}`;
    const { data: existing } = await supabase
      .from('saved_allotments')
      .select('assignments')
      .eq('id', rowId)
      .maybeSingle();

    const currentSubmissions = Array.isArray(existing?.assignments?.attendanceSubmissions)
      ? existing.assignments.attendanceSubmissions
      : [];
    const now = new Date().toISOString();

    await supabase.from('saved_allotments').upsert({
      id: rowId,
      user_id: cleanId,
      name: 'Room Attendance & Publishing Sync',
      status: 'Published',
      invigilators: [],
      examinations: [],
      assignments: {
        _record_type: 'RoomAttendanceSync',
        roomPublishMap: map,
        attendanceSubmissions: currentSubmissions,
        updatedAt: now,
      },
      created_at: now,
      updated_at: now,
    });
  } catch (_) {}
}

function persistAndBroadcastPublishMap(
  map: Record<string, boolean>,
  institutionId: string | undefined,
  eventDetail: Record<string, any>
): void {
  const scope = getScopeKey(institutionId);
  memoryPublishMapByScope[scope] = { ...map };

  window.dispatchEvent(
    new CustomEvent('dutyflow:room-publishing-changed', {
      detail: eventDetail,
    })
  );

  // Persist directly to Supabase (triggers Supabase Realtime across all mobile devices)
  syncPublishMapToSupabaseDirect(map, institutionId).catch(() => {});

  // Also sync via server API endpoint so server store & Supabase stay aligned
  if (institutionId) {
    try {
      fetch('/api/invigilator-portal/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync-publishing',
          institutionId,
          roomPublishMap: map,
        }),
      }).catch(() => {});
    } catch (_) {}
  }
}

export function setRoomPublishStatus(
  roomNo: string,
  isPublished: boolean,
  examId?: string,
  institutionId?: string
): void {
  if (typeof window === 'undefined' || !roomNo) return;
  try {
    const cleanRoom = String(roomNo).trim();
    const map = getRoomPublishMap(institutionId);

    if (examId) {
      map[`${examId}_${cleanRoom}`] = isPublished;
    }
    map[cleanRoom] = isPublished;

    persistAndBroadcastPublishMap(map, institutionId, {
      roomNo: cleanRoom,
      examId,
      isPublished,
    });
  } catch (_) {}
}

export function publishAllRooms(
  roomNos: string[],
  examId?: string,
  institutionId?: string
): void {
  if (typeof window === 'undefined' || !roomNos?.length) return;
  try {
    const map = getRoomPublishMap(institutionId);
    roomNos.forEach((roomNo) => {
      const cleanRoom = String(roomNo).trim();
      if (examId) {
        map[`${examId}_${cleanRoom}`] = true;
      }
      map[cleanRoom] = true;
    });

    persistAndBroadcastPublishMap(map, institutionId, {
      roomNos,
      examId,
      isPublished: true,
    });
  } catch (_) {}
}

export function unpublishAllRooms(
  roomNos: string[],
  examId?: string,
  institutionId?: string
): void {
  if (typeof window === 'undefined' || !roomNos?.length) return;
  try {
    const map = getRoomPublishMap(institutionId);
    roomNos.forEach((roomNo) => {
      const cleanRoom = String(roomNo).trim();
      if (examId) {
        map[`${examId}_${cleanRoom}`] = false;
      }
      map[cleanRoom] = false;
    });

    persistAndBroadcastPublishMap(map, institutionId, {
      roomNos,
      examId,
      isPublished: false,
    });
  } catch (_) {}
}
