import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import {
  getInvigilatorDataServer,
  saveInvigilatorDataServer,
} from '@/lib/server-published-store';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServerSupabase(req?: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (url && serviceKey) {
    return createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const authHeader = req?.headers.get('authorization');
  if (url && anonKey && authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: authHeader } },
    });
  }
  return supabase;
}

async function resolveInstitutionIdFromCode(
  db: ReturnType<typeof getServerSupabase>,
  code: string
): Promise<{ institutionId?: string; institutionCode?: string; institutionName?: string }> {
  const cleanFormatted = (code || '').trim().padStart(3, '0');
  if (!cleanFormatted) return {};
  try {
    const { data: regData } = await db
      .from('institution_code_registry')
      .select('institution_id, institution_code, institution_name')
      .eq('institution_code', cleanFormatted)
      .maybeSingle();

    if (regData?.institution_id) {
      return {
        institutionId: regData.institution_id,
        institutionCode: regData.institution_code,
        institutionName: regData.institution_name || undefined,
      };
    }

    const { data: profData } = await db
      .from('profiles')
      .select('id, institution_code, institution_name')
      .eq('institution_code', cleanFormatted)
      .maybeSingle();

    if (profData?.id) {
      return {
        institutionId: profData.id,
        institutionCode: profData.institution_code || cleanFormatted,
        institutionName: profData.institution_name || undefined,
      };
    }
  } catch (_) {}
  return {};
}

async function upsertAttendanceSyncRow(
  db: ReturnType<typeof getServerSupabase>,
  institutionId: string,
  updater: (current: {
    roomPublishMap: Record<string, boolean>;
    attendanceSubmissions: any[];
  }) => {
    roomPublishMap: Record<string, boolean>;
    attendanceSubmissions: any[];
  }
): Promise<{ roomPublishMap: Record<string, boolean>; attendanceSubmissions: any[]; error?: string }> {
  const rowId = `dutyflow_attendance_${institutionId}`;
  let currentPublishMap: Record<string, boolean> = {};
  let currentSubmissions: any[] = [];

  try {
    const { data: existing } = await db
      .from('saved_allotments')
      .select('assignments')
      .eq('id', rowId)
      .maybeSingle();

    if (existing?.assignments) {
      if (existing.assignments.roomPublishMap && typeof existing.assignments.roomPublishMap === 'object') {
        currentPublishMap = existing.assignments.roomPublishMap;
      }
      if (Array.isArray(existing.assignments.attendanceSubmissions)) {
        currentSubmissions = existing.assignments.attendanceSubmissions;
      }
    }
  } catch (_) {}

  const next = updater({
    roomPublishMap: currentPublishMap,
    attendanceSubmissions: currentSubmissions,
  });

  const now = new Date().toISOString();
  const payload: any = {
    id: rowId,
    user_id: institutionId,
    name: 'Room Attendance & Publishing Sync',
    status: 'Published',
    invigilators: [],
    examinations: [],
    assignments: {
      _record_type: 'RoomAttendanceSync',
      roomPublishMap: next.roomPublishMap,
      attendanceSubmissions: next.attendanceSubmissions,
      updatedAt: now,
    },
    created_at: now,
    updated_at: now,
  };

  try {
    const { data: savedRows, error } = await db
      .from('saved_allotments')
      .upsert(payload, { onConflict: 'id' })
      .select('id');
    if (error) {
      console.warn('[InvigilatorSync] Supabase upsert warning:', error.message);
      return { ...next, error: error.message };
    }
    if (!savedRows || savedRows.length === 0) {
      return { ...next, error: 'Supabase blocked the publish update (0 rows updated). Check RLS or sign in again.' };
    }
  } catch (err: any) {
    return { ...next, error: err?.message || 'Supabase upsert failed' };
  }

  return next;
}

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'CDN-Cache-Control': 'no-store',
  'Vercel-CDN-Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'Expires': '0',
};

function normalizeIdentifier(id: string): string {
  return (id || '').trim().toLowerCase();
}

/**
 * GET /api/invigilator-portal/sync
 *
 * Resolves institution by code, then returns the invigilator directory,
 * saved allotments (with room-invigilator assignments), and published
 * seating allocations from the shared server store + Supabase fallback.
 *
 * Query params:
 *   institutionCode - 3-digit code (e.g. '001')
 *   institutionId   - optional UUID
 *   identifier      - email or mobile of the invigilator
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const institutionCode = (searchParams.get('institutionCode') || '').trim();
    const institutionIdParam = (searchParams.get('institutionId') || '').trim();
    const identifier = (searchParams.get('identifier') || '').trim();

    if (!institutionCode && !institutionIdParam) {
      return NextResponse.json(
        { success: false, error: 'Institution code or id is required.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerSupabase();

    let institutionId: string = institutionIdParam;
    let resolvedCode: string = institutionCode;
    let institutionName: string = 'Institution';
    let invigilatorDirectory: any[] = [];
    let savedAllotments: any[] = [];
    let roomPublishMap: Record<string, boolean> = {};
    let attendanceSubmissions: any[] = [];
    let allocations: any[] = [];
    let instructions: any[] = [];
    let signatory: any = null;

    // Step 1: Load fallback mirror from server store (overridden by fresh Supabase data below)
    const serverData = getInvigilatorDataServer(resolvedCode, institutionId);
    if (serverData) {
      if (serverData.institutionName && institutionName === 'Institution') {
        institutionName = serverData.institutionName;
      }
      if (serverData.institutionId && !institutionId) {
        institutionId = serverData.institutionId;
      }
      invigilatorDirectory = serverData.invigilatorDirectory || [];
      savedAllotments = serverData.savedAllotments || [];
      roomPublishMap = serverData.roomPublishMap || {};
      attendanceSubmissions = serverData.attendanceSubmissions || [];
      allocations = serverData.allocations || [];
    }

    // Step 2: Resolve institution from Supabase if needed
    if (!institutionId && resolvedCode) {
      const resolved = await resolveInstitutionIdFromCode(db, resolvedCode);
      if (resolved.institutionId) {
        institutionId = resolved.institutionId;
        resolvedCode = resolved.institutionCode || resolvedCode;
        institutionName = resolved.institutionName || institutionName;
      }
    }

    // Step 3: Query Supabase directly FIRST for fresh directory, allotments, seating allocations, publishing & attendance
    if (institutionId && UUID_REGEX.test(institutionId)) {
      try {
        const [profRes, allotmentsRes] = await Promise.all([
          db
            .from('profiles')
            .select('invigilator_directory, institution_name')
            .eq('id', institutionId)
            .maybeSingle(),
          db
            .from('saved_allotments')
            .select('*')
            .eq('user_id', institutionId)
            .order('created_at', { ascending: false }),
        ]);

        if (profRes.data?.invigilator_directory && Array.isArray(profRes.data.invigilator_directory) && profRes.data.invigilator_directory.length > 0) {
          invigilatorDirectory = profRes.data.invigilator_directory;
        }
        if (profRes.data?.institution_name) {
          institutionName = profRes.data.institution_name;
        }

        const allotmentsData = allotmentsRes.data;
        if (allotmentsData && Array.isArray(allotmentsData) && allotmentsData.length > 0) {
          const dbAllotments: any[] = [];
          const dbAllocations: any[] = [];

          for (const row of allotmentsData) {
            if (row.id === `dutyflow_attendance_${institutionId}` || row.assignments?._record_type === 'RoomAttendanceSync') {
              if (row.assignments?.roomPublishMap && typeof row.assignments.roomPublishMap === 'object') {
                roomPublishMap = row.assignments.roomPublishMap;
              }
              if (Array.isArray(row.assignments?.attendanceSubmissions)) {
                attendanceSubmissions = row.assignments.attendanceSubmissions;
              }
              continue;
            }

            if (row.assignments?._record_type === 'SeatingAllocation') {
              const alloc = row.assignments?.seatingAllocation;
              if (alloc && (alloc.isPublished === true || alloc.status === 'Published' || row.status === 'Published')) {
                dbAllocations.push(alloc);
              }
              continue;
            }

            const rowId = String(row.id || '');
            const recType = String(row.assignments?._record_type || '');
            if (rowId === `dutyflow_workspace_${institutionId}`) {
              if (Array.isArray(row.assignments?.workspace?.instructions)) {
                instructions = row.assignments.workspace.instructions;
              }
              if (row.assignments?.workspace?.signatory) {
                signatory = row.assignments.workspace.signatory;
              }
              continue;
            }
            if (
              !rowId.startsWith('dutyflow_hallticket_room_sync_') &&
              !rowId.startsWith('dutyflow_student_pins_') &&
              !rowId.startsWith('dutyflow_duty_reminders_') &&
              !rowId.startsWith('alloc-') &&
              !rowId.startsWith('tt-') &&
              recType !== 'HallTicketRoomSync' &&
              recType !== 'StudentPins' &&
              recType !== 'DutyReminderSync' &&
              recType !== 'ExaminationTimetable'
            ) {
              dbAllotments.push({
                id: row.id,
                name: row.name,
                invigilators: row.invigilators || [],
                examinations: row.examinations || [],
                assignments: row.assignments || {},
                createdAt: row.created_at,
                status: row.status || 'Draft',
                roomAllocations:
                  row.assignments?._room_allocations ||
                  row.assignments?.roomAllocations ||
                  row.room_allocations ||
                  undefined,
              });
            }
          }

          if (dbAllotments.length > 0) {
            savedAllotments = dbAllotments;
          }
          if (dbAllocations.length > 0) {
            allocations = dbAllocations;
          }
        }
      } catch (_) {}

      // SECURITY DEFINER RPC fallback when RLS blocks direct saved_allotments reads
      if (savedAllotments.length === 0) {
        try {
          const { data: rpcData } = await db.rpc('get_invigilator_portal_sync_data', {
            p_institution_code: resolvedCode || '',
            p_institution_id: institutionId || null,
          });
          if (rpcData?.success && Array.isArray(rpcData.savedAllotments) && rpcData.savedAllotments.length > 0) {
            savedAllotments = rpcData.savedAllotments;
          }
          if (rpcData?.success && Array.isArray(rpcData.invigilatorDirectory) && invigilatorDirectory.length === 0) {
            invigilatorDirectory = rpcData.invigilatorDirectory;
          }
        } catch (_) {}
      }

      // Mirror fresh Supabase data to server store
      if (
        invigilatorDirectory.length > 0 ||
        savedAllotments.length > 0 ||
        Object.keys(roomPublishMap).length > 0 ||
        attendanceSubmissions.length > 0
      ) {
        saveInvigilatorDataServer({
          institutionCode: resolvedCode,
          institutionId,
          institutionName,
          invigilatorDirectory,
          savedAllotments,
          roomPublishMap,
          attendanceSubmissions,
        });
      }
    }

    // Step 4: Find matching invigilator if identifier provided
    let matchedInvigilator: any = null;
    if (identifier) {
      const cleanId = normalizeIdentifier(identifier);
      const cleanMob = cleanId.replace(/[^0-9]/g, '');
      const cleanMob10 = cleanMob.length >= 10 ? cleanMob.slice(-10) : cleanMob;

      const stripTitles = (v?: string | null) => {
        let s = String(v || '').trim().toLowerCase();
        const titleRegex = /^(prof(?:essor)?|dr|doctor|mrs|mr|ms|miss|shri|smt|sri|er|rev|adv)(?:\.|\s+)\s*/i;
        let prev = '';
        while (s !== prev) {
          prev = s;
          s = s.replace(titleRegex, '').trim();
        }
        return s.replace(/\s+/g, ' ');
      };
      const cleanName = stripTitles(identifier);

      const matchesInv = (inv: any): boolean => {
        if (!inv) return false;
        const id = String(inv.id || '').trim().toLowerCase();
        const em = (inv.email || '').trim().toLowerCase();
        const mob = (inv.mobile || '').trim().replace(/[^0-9]/g, '');
        const mob10 = mob.length >= 10 ? mob.slice(-10) : mob;
        const nm = stripTitles(inv.name);

        if (id && id === cleanId) return true;
        if (em && em === cleanId) return true;
        if (mob10 && cleanMob10 && cleanMob10.length >= 6) {
          if (mob10 === cleanMob10 || mob.endsWith(cleanMob) || cleanMob.endsWith(mob)) return true;
        }
        if (cleanName && nm && cleanName.length >= 3 && nm === cleanName) return true;
        return false;
      };

      for (const inv of invigilatorDirectory) {
        if (matchesInv(inv)) {
          matchedInvigilator = inv;
          break;
        }
      }

      // Also search within saved allotment invigilator lists
      if (!matchedInvigilator) {
        for (const allot of savedAllotments) {
          if (Array.isArray(allot.invigilators)) {
            const found = allot.invigilators.find(matchesInv);
            if (found) {
              matchedInvigilator = found;
              break;
            }
          }
        }
      }
    }

    return NextResponse.json(
      {
        success: true,
        institutionId,
        institutionCode: resolvedCode,
        institutionName,
        invigilatorDirectory,
        savedAllotments,
        roomPublishMap,
        attendanceSubmissions,
        allocations,
        instructions,
        signatory,
        matchedInvigilator,
        allocationsCount: allocations.length,
        timestamp: new Date().toISOString(),
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in invigilator-portal sync API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}

/**
 * POST /api/invigilator-portal/sync
 *
 * Syncs invigilator directory and allotments to the server store
 * so they are accessible from any device.
 */
export async function POST(req: NextRequest) {
  try {
    const db = getServerSupabase();
    const body = await req.json();
    const action = (body.action || '').trim();
    const institutionCode = (body.institutionCode || '').trim() || '001';
    let institutionId = (body.institutionId || '').trim();
    let institutionName = (body.institutionName || '').trim();

    if ((!institutionId || !UUID_REGEX.test(institutionId)) && institutionCode) {
      const resolved = await resolveInstitutionIdFromCode(db, institutionCode);
      if (resolved.institutionId) {
        institutionId = resolved.institutionId;
        if (!institutionName && resolved.institutionName) {
          institutionName = resolved.institutionName;
        }
      }
    }

    if (action === 'sync-invigilators') {
      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
        invigilatorDirectory: body.invigilatorDirectory || [],
        savedAllotments: body.savedAllotments || [],
      });

      return NextResponse.json(
        { success: true, synced: true },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (action === 'sync-publishing') {
      const incomingMap = (body.roomPublishMap && typeof body.roomPublishMap === 'object') ? body.roomPublishMap : {};
      const writeDb = getServerSupabase(req);
      let persistedResult: { roomPublishMap: Record<string, boolean>; attendanceSubmissions: any[]; error?: string } = {
        roomPublishMap: incomingMap,
        attendanceSubmissions: [],
      };

      if (institutionId && UUID_REGEX.test(institutionId)) {
        persistedResult = await upsertAttendanceSyncRow(writeDb, institutionId, (current) => ({
          roomPublishMap: {
            ...current.roomPublishMap,
            ...incomingMap,
          },
          attendanceSubmissions: current.attendanceSubmissions,
        }));
      }

      if (persistedResult.error) {
        console.error('[InvigilatorSync] Publish Supabase error:', persistedResult.error);
        return NextResponse.json(
          {
            success: false,
            synced: false,
            error: persistedResult.error,
          },
          { status: 500, headers: NO_CACHE_HEADERS }
        );
      }

      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
        roomPublishMap: persistedResult.roomPublishMap,
      });

      return NextResponse.json(
        {
          success: true,
          synced: true,
          roomPublishMap: persistedResult.roomPublishMap,
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (action === 'submit-attendance' && body.submission) {
      const incomingSub = body.submission;
      let persistedResult: { roomPublishMap: Record<string, boolean>; attendanceSubmissions: any[]; error?: string } = {
        roomPublishMap: {},
        attendanceSubmissions: [incomingSub],
      };

      if (institutionId && UUID_REGEX.test(institutionId)) {
        persistedResult = await upsertAttendanceSyncRow(db, institutionId, (current) => {
          const nextSubs = [...current.attendanceSubmissions];
          const idx = nextSubs.findIndex(
            (s) => (incomingSub.dutyId && s.dutyId === incomingSub.dutyId) || (incomingSub.id && s.id === incomingSub.id)
          );
          if (idx >= 0) {
            nextSubs[idx] = incomingSub;
          } else {
            nextSubs.unshift(incomingSub);
          }
          return {
            roomPublishMap: current.roomPublishMap,
            attendanceSubmissions: nextSubs,
          };
        });
      }

      saveInvigilatorDataServer({
        institutionCode,
        institutionId,
        institutionName,
        attendanceSubmissions: persistedResult.attendanceSubmissions,
      });

      return NextResponse.json(
        {
          success: true,
          synced: true,
          submission: incomingSub,
          attendanceSubmissions: persistedResult.attendanceSubmissions,
          supabaseError: persistedResult.error,
        },
        { headers: NO_CACHE_HEADERS }
      );
    }

    if (action === 'request-correction' && body.dutyId) {
      const dutyId = String(body.dutyId);
      const reason = String(body.reason || 'Correction requested by invigilator');
      let updatedSub: any = null;
      let persistedSubs: any[] = [];

      if (institutionId && UUID_REGEX.test(institutionId)) {
        const persistedResult = await upsertAttendanceSyncRow(db, institutionId, (current) => {
          const nextSubs = current.attendanceSubmissions.map((s) => {
            if (s.dutyId === dutyId) {
              updatedSub = {
                ...s,
                correctionRequested: true,
                correctionReason: reason,
              };
              return updatedSub;
            }
            return s;
          });
          return {
            roomPublishMap: current.roomPublishMap,
            attendanceSubmissions: nextSubs,
          };
        });
        persistedSubs = persistedResult.attendanceSubmissions;
      }

      if (persistedSubs.length > 0) {
        saveInvigilatorDataServer({
          institutionCode,
          institutionId,
          institutionName,
          attendanceSubmissions: persistedSubs,
        });
      }

      return NextResponse.json(
        { success: Boolean(updatedSub), submission: updatedSub, attendanceSubmissions: persistedSubs },
        { headers: NO_CACHE_HEADERS }
      );
    }

    // Fallback: redirect as GET
    const getUrl = new URL(req.url);
    if (institutionCode) getUrl.searchParams.set('institutionCode', institutionCode);
    if (institutionId) getUrl.searchParams.set('institutionId', institutionId);
    if (body.identifier) getUrl.searchParams.set('identifier', body.identifier);

    return GET(new NextRequest(getUrl.toString(), { headers: req.headers }));
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Invalid request body' },
      { status: 400, headers: NO_CACHE_HEADERS }
    );
  }
}
