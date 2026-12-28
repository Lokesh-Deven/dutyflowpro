import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getServerDb(req?: NextRequest) {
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

function normName(v?: string | null): string {
  return String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normEmail(v?: string | null): string {
  return String(v || '').trim().toLowerCase();
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const institutionId = String(body.institutionId || '').trim();
    const invigilatorId = String(body.invigilatorId || '').trim();
    const oldName = String(body.oldName || '').trim();
    const oldEmail = String(body.oldEmail || '').trim();

    const newName = String(body.name || '').trim();
    const rawGender = String(body.gender || '').trim().toUpperCase();
    const newGender: 'M' | 'F' | null =
      rawGender === 'M' || rawGender === 'MALE'
        ? 'M'
        : rawGender === 'F' || rawGender === 'FEMALE'
        ? 'F'
        : null;
    const newDesignation = String(body.designation || '').trim();
    // Leave blank contact fields strictly blank — never invent placeholder values
    const newMobile = String(body.mobile || '').trim();
    const newEmail = String(body.email || '').trim();

    if (!newName) {
      return NextResponse.json(
        { success: false, error: 'Invigilator Name is required.' },
        { status: 400, headers: NO_CACHE_HEADERS }
      );
    }

    if (!institutionId || !UUID_REGEX.test(institutionId)) {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid authenticated Institution ID.' },
        { status: 401, headers: NO_CACHE_HEADERS }
      );
    }

    const db = getServerDb(req);
    const now = new Date().toISOString();
    const targetOldName = normName(oldName);
    const targetOldEmail = normEmail(oldEmail);

    const matchesInv = (rec: any): boolean => {
      if (!rec) return false;
      const recId = String(rec.id || rec.invigilatorId || rec.relieverId || '').trim();
      if (invigilatorId && recId && recId === invigilatorId) return true;
      const recName = normName(rec.name || rec.invigilatorName || rec.relieverName);
      if (targetOldName && recName && recName === targetOldName) return true;
      const recEmail = normEmail(rec.email);
      if (
        targetOldEmail &&
        !targetOldEmail.includes('username@') &&
        recEmail &&
        recEmail === targetOldEmail
      ) {
        return true;
      }
      return false;
    };

    // 1. Update source-of-truth: public.profiles.invigilator_directory
    const { data: profileRow, error: profReadErr } = await db
      .from('profiles')
      .select('id, invigilator_directory')
      .eq('id', institutionId)
      .maybeSingle();

    if (profReadErr) {
      return NextResponse.json(
        { success: false, error: `Failed to read Invigilator Directory: ${profReadErr.message}` },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    const currentDir: any[] = Array.isArray(profileRow?.invigilator_directory)
      ? profileRow.invigilator_directory
      : [];

    let matchedDirEntry = false;
    const updatedDir = currentDir.map((entry, idx) => {
      if (matchesInv(entry)) {
        matchedDirEntry = true;
        return {
          ...entry,
          name: newName,
          gender: newGender,
          designation: newDesignation,
          mobile: newMobile,
          email: newEmail,
          sort_order: typeof entry.sort_order === 'number' ? entry.sort_order : idx + 1,
        };
      }
      return entry;
    });

    if (!matchedDirEntry) {
      updatedDir.push({
        id: invigilatorId || `dir-${Date.now()}`,
        name: newName,
        gender: newGender,
        designation: newDesignation,
        mobile: newMobile,
        email: newEmail,
        sort_order: updatedDir.length + 1,
        createdAt: now,
      });
    }

    const { data: updatedProfRows, error: profWriteErr } = await db
      .from('profiles')
      .update({
        invigilator_directory: updatedDir,
        updated_at: now,
      })
      .eq('id', institutionId)
      .select('id');

    if (profWriteErr) {
      return NextResponse.json(
        { success: false, error: `Failed to update Invigilator Directory: ${profWriteErr.message}` },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }
    if (!updatedProfRows || updatedProfRows.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Could not update Invigilator Directory (0 rows updated). Check RLS or sign in again.',
        },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    // 2. Propagate changes across ALL saved_allotments for this institution
    //    (Master Allotment, Saved Allocations, Room Allocations, Reliever Duties)
    const { data: allotmentsRows, error: allotReadErr } = await db
      .from('saved_allotments')
      .select('*')
      .eq('user_id', institutionId);

    if (allotReadErr) {
      return NextResponse.json(
        { success: false, error: `Directory saved, but failed reading Saved Allocations: ${allotReadErr.message}` },
        { status: 500, headers: NO_CACHE_HEADERS }
      );
    }

    let updatedAllotmentsCount = 0;
    const rowsToSkipPrefix = ['dutyflow_workspace_', 'dutyflow_attendance_', 'dutyflow_student_pins_', 'dutyflow_hallticket_room_sync_', 'dutyflow_duty_reminders_'];

    for (const row of allotmentsRows || []) {
      const rowId = String(row.id || '');
      if (rowsToSkipPrefix.some((p) => rowId.startsWith(p))) continue;
      if (row.assignments?._record_type === 'SeatingAllocation') continue;

      let changed = false;

      // 2a. Update row.invigilators array
      const rowInvs: any[] = Array.isArray(row.invigilators) ? row.invigilators : [];
      const nextInvs = rowInvs.map((inv) => {
        if (matchesInv(inv)) {
          changed = true;
          return {
            ...inv,
            name: newName,
            gender: newGender ?? undefined,
            designation: newDesignation,
            mobile: newMobile,
            email: newEmail,
          };
        }
        return inv;
      });

      // 2b. Update nested assignments.roomAllocations duties & relievers
      let nextAssignments = row.assignments;
      const roomAllocs = row.assignments?.roomAllocations;
      if (roomAllocs && typeof roomAllocs === 'object') {
        const nextRoomAllocs: Record<string, any> = { ...roomAllocs };
        let roomChanged = false;

        for (const [examId, sessionAlloc] of Object.entries<any>(roomAllocs)) {
          if (!sessionAlloc || typeof sessionAlloc !== 'object') continue;
          let sessionChanged = false;

          const nextDuties = Array.isArray(sessionAlloc.invigilatorDuties)
            ? sessionAlloc.invigilatorDuties.map((d: any) => {
                if (matchesInv(d)) {
                  sessionChanged = true;
                  return {
                    ...d,
                    invigilatorName: newName,
                    designation: newDesignation,
                  };
                }
                return d;
              })
            : sessionAlloc.invigilatorDuties;

          const nextRelievers = Array.isArray(sessionAlloc.relieverDuties)
            ? sessionAlloc.relieverDuties.map((r: any) => {
                if (matchesInv(r)) {
                  sessionChanged = true;
                  return {
                    ...r,
                    relieverName: newName,
                    designation: newDesignation,
                  };
                }
                return r;
              })
            : sessionAlloc.relieverDuties;

          if (sessionChanged) {
            roomChanged = true;
            nextRoomAllocs[examId] = {
              ...sessionAlloc,
              invigilatorDuties: nextDuties,
              relieverDuties: nextRelievers,
            };
          }
        }

        if (roomChanged) {
          changed = true;
          nextAssignments = {
            ...row.assignments,
            roomAllocations: nextRoomAllocs,
          };
        }
      }

      if (changed) {
        const { error: updateErr } = await db
          .from('saved_allotments')
          .update({
            invigilators: nextInvs,
            assignments: nextAssignments,
            updated_at: now,
          })
          .eq('id', rowId);

        if (updateErr) {
          console.error(`Failed propagating invigilator update to allotment ${rowId}:`, updateErr.message);
          return NextResponse.json(
            {
              success: false,
              error: `Directory saved, but failed updating allocation "${row.name || rowId}": ${updateErr.message}`,
            },
            { status: 500, headers: NO_CACHE_HEADERS }
          );
        }
        updatedAllotmentsCount++;
      }
    }

    return NextResponse.json(
      {
        success: true,
        updatedInvigilator: {
          id: invigilatorId,
          name: newName,
          gender: newGender ?? undefined,
          designation: newDesignation,
          mobile: newMobile,
          email: newEmail,
        },
        updatedAllotmentsCount,
      },
      { headers: NO_CACHE_HEADERS }
    );
  } catch (err: any) {
    console.error('Error in update-profile API:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Internal server error while updating invigilator details.' },
      { status: 500, headers: NO_CACHE_HEADERS }
    );
  }
}
